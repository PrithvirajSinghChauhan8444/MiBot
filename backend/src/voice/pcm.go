// Package voice provides shared local audio capture, voice-activity detection,
// playback, and follow-up classification helpers for interactive adapters.
package voice

import (
	"encoding/binary"
	"math"
	"time"
)

const (
	// DefaultSampleRate is the mono 16-bit PCM rate expected by faster-whisper.
	DefaultSampleRate = 16000
	// DefaultChannels is the mono channel count used for voice capture.
	DefaultChannels = 1
)

// EncodeWAVPCM16 wraps mono 16-bit little-endian PCM bytes in a RIFF/WAVE container.
func EncodeWAVPCM16(pcm []byte, sampleRate int) []byte {
	if sampleRate <= 0 {
		sampleRate = DefaultSampleRate
	}
	// WAV sample frames must be whole 16-bit samples.
	usable := len(pcm) - (len(pcm) % 2)
	dataSize := uint32(usable)
	buf := make([]byte, 44+usable)
	copy(buf[0:4], "RIFF")
	binary.LittleEndian.PutUint32(buf[4:8], 36+dataSize)
	copy(buf[8:12], "WAVE")
	copy(buf[12:16], "fmt ")
	binary.LittleEndian.PutUint32(buf[16:20], 16)
	binary.LittleEndian.PutUint16(buf[20:22], 1) // PCM
	binary.LittleEndian.PutUint16(buf[22:24], DefaultChannels)
	binary.LittleEndian.PutUint32(buf[24:28], uint32(sampleRate))
	binary.LittleEndian.PutUint32(buf[28:32], uint32(sampleRate*DefaultChannels*2))
	binary.LittleEndian.PutUint16(buf[32:34], uint16(DefaultChannels*2))
	binary.LittleEndian.PutUint16(buf[34:36], 16)
	copy(buf[36:40], "data")
	binary.LittleEndian.PutUint32(buf[40:44], dataSize)
	copy(buf[44:], pcm[:usable])
	return buf
}

// PCM16RMS returns normalized root-mean-square amplitude in [0, 1] for 16-bit LE PCM.
func PCM16RMS(pcm []byte) float64 {
	sampleBytes := len(pcm) - (len(pcm) % 2)
	samples := sampleBytes / 2
	if samples == 0 {
		return 0
	}
	var sumSquares float64
	for i := 0; i < sampleBytes; i += 2 {
		sample := int16(binary.LittleEndian.Uint16(pcm[i : i+2]))
		normalized := float64(sample) / 32768.0
		sumSquares += normalized * normalized
	}
	return math.Sqrt(sumSquares / float64(samples))
}

// VADConfig controls energy-based end-of-utterance detection.
type VADConfig struct {
	SampleRate       int
	StartThreshold   float64
	SilenceThreshold float64
	SilenceDuration  time.Duration
	MaxUtterance     time.Duration
	MinSpeech        time.Duration
	PreRoll          time.Duration
}

// DefaultVADConfig returns conservative microphone defaults tuned for 16 kHz PCM.
func DefaultVADConfig() VADConfig {
	return VADConfig{
		SampleRate:       DefaultSampleRate,
		StartThreshold:   0.02,
		SilenceThreshold: 0.012,
		SilenceDuration:  900 * time.Millisecond,
		MaxUtterance:     20 * time.Second,
		MinSpeech:        300 * time.Millisecond,
		PreRoll:          300 * time.Millisecond,
	}
}

func (c VADConfig) normalized() VADConfig {
	if c.SampleRate <= 0 {
		c.SampleRate = DefaultSampleRate
	}
	if c.StartThreshold <= 0 {
		c.StartThreshold = 0.02
	}
	if c.SilenceThreshold <= 0 || c.SilenceThreshold >= c.StartThreshold {
		c.SilenceThreshold = c.StartThreshold / 2
	}
	if c.SilenceDuration <= 0 {
		c.SilenceDuration = 900 * time.Millisecond
	}
	if c.MaxUtterance <= 0 {
		c.MaxUtterance = 20 * time.Second
	}
	if c.MinSpeech <= 0 {
		c.MinSpeech = 300 * time.Millisecond
	}
	if c.PreRoll < 0 {
		c.PreRoll = 0
	}
	return c
}

// Segmenter accumulates 16-bit PCM chunks and emits one utterance once trailing silence
// or the maximum utterance duration is reached.
type Segmenter struct {
	cfg VADConfig

	pending      []byte
	active       bool
	utterance    []byte
	preRoll      []byte
	preRollLimit int
	speechDur    time.Duration
	silenceDur   time.Duration
	totalDur     time.Duration
}

// NewSegmenter builds an energy-based utterance segmenter.
func NewSegmenter(cfg VADConfig) *Segmenter {
	cfg = cfg.normalized()
	bytesPerSecond := cfg.SampleRate * 2
	preRollLimit := int(cfg.PreRoll.Seconds() * float64(bytesPerSecond))
	return &Segmenter{
		cfg:          cfg,
		preRollLimit: preRollLimit,
	}
}

// Reset clears any in-progress utterance state.
func (s *Segmenter) Reset() {
	s.pending = nil
	s.active = false
	s.utterance = nil
	s.preRoll = nil
	s.speechDur = 0
	s.silenceDur = 0
	s.totalDur = 0
}

// Feed processes the next raw PCM chunk. It returns a complete utterance when one ends.
func (s *Segmenter) Feed(chunk []byte) ([]byte, bool) {
	if len(chunk) == 0 {
		return nil, false
	}
	if len(s.pending) > 0 {
		chunk = append(s.pending, chunk...)
		s.pending = nil
	}
	if len(chunk)%2 != 0 {
		s.pending = append([]byte(nil), chunk[len(chunk)-1])
		chunk = chunk[:len(chunk)-1]
	}
	if len(chunk) == 0 {
		return nil, false
	}

	chunkDur := time.Duration(float64(len(chunk)/2) / float64(s.cfg.SampleRate) * float64(time.Second))
	rms := PCM16RMS(chunk)

	if !s.active {
		if rms < s.cfg.StartThreshold {
			s.pushPreRoll(chunk)
			return nil, false
		}
		s.active = true
		s.utterance = append(s.utterance, s.preRoll...)
		s.totalDur += s.durationOfBytes(len(s.preRoll))
		s.preRoll = nil
	}

	s.utterance = append(s.utterance, chunk...)
	s.totalDur += chunkDur
	if rms >= s.cfg.SilenceThreshold {
		s.silenceDur = 0
		s.speechDur += chunkDur
	} else {
		s.silenceDur += chunkDur
	}

	shouldComplete := s.silenceDur >= s.cfg.SilenceDuration || s.totalDur >= s.cfg.MaxUtterance
	if !shouldComplete {
		return nil, false
	}

	utterance := s.utterance
	hasEnoughSpeech := s.speechDur >= s.cfg.MinSpeech
	s.Reset()
	if !hasEnoughSpeech {
		return nil, false
	}
	return utterance, true
}

func (s *Segmenter) pushPreRoll(chunk []byte) {
	if s.preRollLimit <= 0 {
		return
	}
	s.preRoll = append(s.preRoll, chunk...)
	if len(s.preRoll) > s.preRollLimit {
		excess := len(s.preRoll) - s.preRollLimit
		excess -= excess % 2
		s.preRoll = append([]byte(nil), s.preRoll[excess:]...)
	}
}

func (s *Segmenter) durationOfBytes(n int) time.Duration {
	if n <= 0 {
		return 0
	}
	return time.Duration(float64(n/2) / float64(s.cfg.SampleRate) * float64(time.Second))
}
