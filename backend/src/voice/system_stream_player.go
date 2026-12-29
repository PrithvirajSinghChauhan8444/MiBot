package voice

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"strings"
	"sync"
)

// SystemStreamPlayer plays streaming raw 16-bit mono PCM via paplay or aplay.
type SystemStreamPlayer struct {
	candidates []streamPlayerCandidate
	sampleRate int

	mu     sync.Mutex
	active *streamPlayerProcess
}

type streamPlayerCandidate struct {
	bin  string
	args []string
}

type streamPlayerProcess struct {
	cmd   *exec.Cmd
	stdin io.WriteCloser
}

// NewSystemStreamPlayer detects an installed raw PCM player for the given sample rate.
func NewSystemStreamPlayer(sampleRate int) (*SystemStreamPlayer, error) {
	if sampleRate <= 0 {
		sampleRate = 24000
	}
	rate := fmt.Sprintf("%d", sampleRate)
	candidates := []struct {
		bin  string
		args func() []string
	}{
		{"paplay", func() []string {
			return []string{"--raw", "--format=s16le", "--rate=" + rate, "--channels=1"}
		}},
		{"aplay", func() []string {
			return []string{"-q", "-t", "raw", "-f", "S16_LE", "-r", rate, "-c", "1", "-"}
		}},
	}
	player := &SystemStreamPlayer{sampleRate: sampleRate}
	for _, candidate := range candidates {
		if bin, err := exec.LookPath(candidate.bin); err == nil {
			player.candidates = append(player.candidates, streamPlayerCandidate{
				bin:  bin,
				args: candidate.args(),
			})
		}
	}
	if len(player.candidates) == 0 {
		return nil, errors.New("no raw audio player found (install paplay or aplay)")
	}
	return player, nil
}

// WritePCM streams a raw PCM chunk to the local player, starting it lazily.
func (p *SystemStreamPlayer) WritePCM(pcm []byte) error {
	if p == nil {
		return errors.New("stream player is nil")
	}
	if len(pcm) == 0 {
		return nil
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.active == nil {
		process, err := p.startLocked()
		if err != nil {
			return err
		}
		p.active = process
	}
	if _, err := p.active.stdin.Write(pcm); err != nil {
		p.stopLocked()
		return fmt.Errorf("failed writing PCM to player: %w", err)
	}
	return nil
}

// Stop stops any active playback process immediately (used for barge-in/interruption).
func (p *SystemStreamPlayer) Stop() {
	if p == nil {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.stopLocked()
}

// Close stops playback and releases resources.
func (p *SystemStreamPlayer) Close() {
	p.Stop()
}

func (p *SystemStreamPlayer) startLocked() (*streamPlayerProcess, error) {
	var lastErr error
	for _, candidate := range p.candidates {
		cmd := exec.Command(candidate.bin, candidate.args...)
		stdin, err := cmd.StdinPipe()
		if err != nil {
			lastErr = fmt.Errorf("%s stdin pipe failed: %w", candidate.bin, err)
			continue
		}
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		if err := cmd.Start(); err != nil {
			_ = stdin.Close()
			lastErr = fmt.Errorf("%s failed to start: %w", candidate.bin, err)
			continue
		}
		return &streamPlayerProcess{cmd: cmd, stdin: stdin}, nil
	}
	if lastErr == nil {
		lastErr = errors.New("no audio player available")
	}
	return nil, lastErr
}

func (p *SystemStreamPlayer) stopLocked() {
	process := p.active
	p.active = nil
	if process == nil {
		return
	}
	_ = process.stdin.Close()
	if process.cmd.Process != nil {
		_ = process.cmd.Process.Kill()
	}
	_ = process.cmd.Wait()
}

// DescribeStreamCommand returns a human-readable playback command for diagnostics/tests.
func (p *SystemStreamPlayer) DescribeStreamCommand() string {
	if p == nil || len(p.candidates) == 0 {
		return ""
	}
	candidate := p.candidates[0]
	return strings.TrimSpace(candidate.bin + " " + strings.Join(candidate.args, " "))
}
