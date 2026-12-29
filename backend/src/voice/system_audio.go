package voice

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"strings"
)

// SystemRecorder captures mono 16-bit PCM from the default microphone using an
// available platform recorder (parecord, pw-record, or arecord).
type SystemRecorder struct {
	bin        string
	args       []string
	sampleRate int
}

// NewSystemRecorder detects an installed command-line audio recorder.
func NewSystemRecorder(sampleRate int) (*SystemRecorder, error) {
	if sampleRate <= 0 {
		sampleRate = DefaultSampleRate
	}
	rate := fmt.Sprintf("%d", sampleRate)
	candidates := []struct {
		bin  string
		args []string
	}{
		{"parecord", []string{"--channels=1", "--rate=" + rate, "--format=s16le", "--raw", "--latency-msec=100"}},
		{"pw-record", []string{"--rate", rate, "--channels", "1", "--format", "s16", "--raw", "--latency", "100ms", "-"}},
		{"arecord", []string{"-q", "-t", "raw", "-f", "S16_LE", "-r", rate, "-c", "1", "-"}},
	}
	for _, candidate := range candidates {
		if bin, err := exec.LookPath(candidate.bin); err == nil {
			return &SystemRecorder{bin: bin, args: candidate.args, sampleRate: sampleRate}, nil
		}
	}
	return nil, errors.New("no microphone recorder found (install parecord, pw-record, or arecord)")
}

// SampleRate reports the PCM capture rate used by this recorder.
func (r *SystemRecorder) SampleRate() int {
	if r == nil || r.sampleRate <= 0 {
		return DefaultSampleRate
	}
	return r.sampleRate
}

// Stream starts capturing raw PCM to a pipe and returns the reader plus a wait function.
func (r *SystemRecorder) Stream(ctx context.Context) (io.ReadCloser, func() error, error) {
	cmd := exec.CommandContext(ctx, r.bin, r.args...)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, nil, fmt.Errorf("failed to open recorder stdout pipe: %w", err)
	}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Start(); err != nil {
		return nil, nil, fmt.Errorf("failed to start %s: %w", r.bin, err)
	}
	wait := func() error {
		err := cmd.Wait()
		if ctx.Err() != nil {
			return nil
		}
		if err != nil {
			detail := strings.TrimSpace(stderr.String())
			if detail != "" {
				return fmt.Errorf("%s failed: %w: %s", r.bin, err, detail)
			}
			return fmt.Errorf("%s failed: %w", r.bin, err)
		}
		return nil
	}
	return stdout, wait, nil
}

// RecordRaw records PCM until ctx is cancelled and returns all captured bytes.
func (r *SystemRecorder) RecordRaw(ctx context.Context) ([]byte, error) {
	reader, wait, err := r.Stream(ctx)
	if err != nil {
		return nil, err
	}
	data, readErr := io.ReadAll(reader)
	waitErr := wait()
	if ctx.Err() != nil {
		return data, nil
	}
	if readErr != nil {
		return nil, fmt.Errorf("failed reading recorder stream: %w", readErr)
	}
	if waitErr != nil {
		return nil, waitErr
	}
	return data, nil
}

// RecordUtterance captures until energy-based VAD detects end of speech or ctx is cancelled.
func (r *SystemRecorder) RecordUtterance(ctx context.Context, cfg VADConfig) ([]byte, error) {
	if cfg.SampleRate <= 0 {
		cfg.SampleRate = r.SampleRate()
	}
	childCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	reader, wait, err := r.Stream(childCtx)
	if err != nil {
		return nil, err
	}
	segmenter := NewSegmenter(cfg)
	buf := make([]byte, 1280) // 40ms at 16 kHz mono s16le
	for {
		n, readErr := reader.Read(buf)
		if n > 0 {
			if utterance, completed := segmenter.Feed(buf[:n]); completed {
				cancel()
				_ = wait()
				if ctx.Err() != nil {
					return nil, ctx.Err()
				}
				return utterance, nil
			}
		}
		if readErr != nil {
			waitErr := wait()
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
			if waitErr != nil {
				return nil, waitErr
			}
			if readErr != io.EOF {
				return nil, fmt.Errorf("recorder stream ended: %w", readErr)
			}
			return nil, io.EOF
		}
	}
}

// SystemPlayer plays WAV files through an available local audio player.
type SystemPlayer struct {
	candidates []string
}

// NewSystemPlayer detects installed command-line WAV players.
func NewSystemPlayer() (*SystemPlayer, error) {
	var candidates []string
	for _, name := range []string{"paplay", "aplay"} {
		if bin, err := exec.LookPath(name); err == nil {
			candidates = append(candidates, bin)
		}
	}
	if len(candidates) == 0 {
		return nil, errors.New("no audio player found (install paplay or aplay)")
	}
	return &SystemPlayer{candidates: candidates}, nil
}

// PlayFile plays a WAV file until completion or ctx cancellation.
func (p *SystemPlayer) PlayFile(ctx context.Context, path string) error {
	if p == nil || len(p.candidates) == 0 {
		return errors.New("no audio player available")
	}
	var lastErr error
	for _, bin := range p.candidates {
		cmd := exec.CommandContext(ctx, bin, path)
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		err := cmd.Run()
		if err == nil {
			return nil
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		detail := strings.TrimSpace(stderr.String())
		if detail != "" {
			lastErr = fmt.Errorf("%s failed: %w: %s", bin, err, detail)
		} else {
			lastErr = fmt.Errorf("%s failed: %w", bin, err)
		}
	}
	return lastErr
}
