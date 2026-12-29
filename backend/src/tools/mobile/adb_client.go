package mobile

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"time"
)

const (
	defaultADBCommandTimeout = 10 * time.Second
	mdnsDiscoveryTimeout     = 4 * time.Second
	pairCommandTimeout       = 20 * time.Second
	connectCommandTimeout    = 10 * time.Second
	connectVerifyTimeout     = 6 * time.Second
)

// ADBClient runs Android Debug Bridge commands with bounded timeouts.
type ADBClient struct {
	Binary string
}

// NewADBClient resolves the adb executable from ADB_BINARY or PATH.
func NewADBClient() *ADBClient {
	binary := strings.TrimSpace(os.Getenv("ADB_BINARY"))
	if binary == "" {
		binary = "adb"
	}
	return &ADBClient{Binary: binary}
}

func (c *ADBClient) run(ctx context.Context, timeout time.Duration, args ...string) (string, error) {
	return runCommand(ctx, timeout, c.Binary, args...)
}

func runExternal(ctx context.Context, timeout time.Duration, binary string, args ...string) (string, error) {
	return runCommand(ctx, timeout, binary, args...)
}

func runCommand(ctx context.Context, timeout time.Duration, binary string, args ...string) (string, error) {
	if timeout <= 0 {
		timeout = defaultADBCommandTimeout
	}
	cmdCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	cmd := exec.CommandContext(cmdCtx, binary, args...)
	output, err := cmd.CombinedOutput()
	text := strings.TrimSpace(string(output))
	if err == nil {
		return text, nil
	}
	if errors.Is(cmdCtx.Err(), context.DeadlineExceeded) {
		return text, fmt.Errorf("%s timed out after %s", binary, timeout)
	}
	if errors.Is(err, exec.ErrNotFound) {
		return text, fmt.Errorf("%s executable %q not found; install Android Platform Tools and ensure adb is on PATH or set ADB_BINARY", binary, binary)
	}
	if text != "" {
		return text, fmt.Errorf("%s", text)
	}
	return text, fmt.Errorf("%s command failed: %w", binary, err)
}
