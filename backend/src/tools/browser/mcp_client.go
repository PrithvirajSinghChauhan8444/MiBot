package browser

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"sync/atomic"
	"time"

	"assistant/src/tools"
)

func (c *PlaywrightMCPClient) ensureStartedLocked(ctx context.Context) error {
	if c.started && c.cmd != nil && c.cmd.Process != nil {
		return nil
	}
	return c.startLocked(ctx)
}

func (c *PlaywrightMCPClient) startLocked(ctx context.Context) error {
	if !c.attachCDP || !isCDPOpen(c.cdpURL) {
		if c.executablePath == "" {
			return fmt.Errorf("no browser executable found; install brave/chrome/chromium or set BROWSER_EXECUTABLE_PATH")
		}
		if info, err := os.Stat(c.executablePath); err != nil || info.IsDir() {
			return fmt.Errorf("browser executable is not valid: %s (set BROWSER_EXECUTABLE_PATH)", c.executablePath)
		}
	}

	cmd := exec.Command("npx", c.buildArgs()...)
	stderr := newBoundedBuffer(8192)
	cmd.Stderr = stderr

	stdin, err := cmd.StdinPipe()
	if err != nil {
		return fmt.Errorf("failed to open playwright mcp stdin: %w", err)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		return fmt.Errorf("failed to open playwright mcp stdout: %w", err)
	}
	if err := cmd.Start(); err != nil {
		_ = stdin.Close()
		_ = stdout.Close()
		return fmt.Errorf("failed to start playwright mcp: %w", err)
	}

	lines := make(chan []byte, 64)
	scanner := bufio.NewScanner(stdout)
	scanner.Buffer(make([]byte, 64*1024), maxMCPLineBytes)
	go readLines(scanner, lines)

	c.cmd = cmd
	c.stdin = stdin
	c.lines = lines
	c.stderr = stderr
	c.started = true
	c.timeoutStreak = 0

	initReq := map[string]any{
		"protocolVersion": "2024-11-05",
		"capabilities":    map[string]any{},
		"clientInfo":      map[string]any{"name": "hermes-go-bridge", "version": "2.0.0"},
	}
	resp, err := c.sendRequestLocked(ctx, "initialize", initReq, startupTimeout)
	if err != nil {
		stderrTail := c.stderrTailLocked()
		c.stopLocked()
		return fmt.Errorf("playwright mcp initialization failed: %w%s", err, formatStderrSuffix(stderrTail))
	}
	if resp.Error != nil {
		stderrTail := c.stderrTailLocked()
		c.stopLocked()
		return fmt.Errorf("playwright mcp initialization rejected: %s%s", resp.Error.Message, formatStderrSuffix(stderrTail))
	}
	if err := c.writeLineLocked(map[string]any{"jsonrpc": "2.0", "method": "notifications/initialized", "params": map[string]any{}}); err != nil {
		c.stopLocked()
		return fmt.Errorf("failed to notify playwright mcp initialized: %w", err)
	}
	return nil
}

func readLines(scanner *bufio.Scanner, out chan<- []byte) {
	defer close(out)
	for scanner.Scan() {
		line := append([]byte(nil), bytes.TrimSpace(scanner.Bytes())...)
		if len(line) > 0 {
			out <- line
		}
	}
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      *uint64         `json:"id"`
	Result  json.RawMessage `json:"result"`
	Error   *rpcError       `json:"error"`
}

func (c *PlaywrightMCPClient) writeLineLocked(msg map[string]any) error {
	if c.stdin == nil {
		return fmt.Errorf("playwright mcp stdin is not open")
	}
	data, err := json.Marshal(msg)
	if err != nil {
		return fmt.Errorf("failed to marshal request: %w", err)
	}
	if _, err := c.stdin.Write(append(data, '\n')); err != nil {
		return err
	}
	return nil
}

func (c *PlaywrightMCPClient) sendRequestLocked(ctx context.Context, method string, params any, defaultTimeout time.Duration) (*rpcResponse, error) {
	reqID := atomic.AddUint64(&c.reqCounter, 1)
	req := map[string]any{"jsonrpc": "2.0", "id": reqID, "method": method, "params": params}
	if err := c.writeLineLocked(req); err != nil {
		c.stopLocked()
		return nil, fmt.Errorf("failed to write %s request: %w", method, err)
	}

	timeout := defaultTimeout
	if timeout <= 0 {
		timeout = defaultCommandTimeout
	}
	callCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	for {
		select {
		case <-callCtx.Done():
			c.notifyCancelLocked(reqID, callCtx.Err().Error())
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
			c.timeoutStreak++
			if c.timeoutStreak >= 2 {
				c.stopLocked()
			}
			return nil, fmt.Errorf("timed out after %s waiting for %s response", timeout, method)
		case line, ok := <-c.lines:
			if !ok {
				stderrTail := c.stderrTailLocked()
				c.stopLocked()
				return nil, fmt.Errorf("playwright mcp process exited%s", formatStderrSuffix(stderrTail))
			}
			var resp rpcResponse
			if err := json.Unmarshal(line, &resp); err != nil {
				continue // ignore non-JSON stdout/log lines
			}
			if resp.ID == nil || *resp.ID != reqID {
				continue // server notification or stale response
			}
			c.timeoutStreak = 0
			return &resp, nil
		}
	}
}

func (c *PlaywrightMCPClient) notifyCancelLocked(reqID uint64, reason string) {
	if c.stdin == nil {
		return
	}
	msg := map[string]any{
		"jsonrpc": "2.0",
		"method":  "notifications/cancelled",
		"params":  map[string]any{"requestId": reqID, "reason": reason},
	}
	_ = c.writeLineLocked(msg)
}

// Close gracefully terminates the Playwright MCP child process.
func (c *PlaywrightMCPClient) Close() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.stopLocked()
}

func (c *PlaywrightMCPClient) stopLocked() {
	stdin := c.stdin
	cmd := c.cmd
	c.stdin = nil
	c.cmd = nil
	c.lines = nil
	c.started = false
	if stdin != nil {
		_ = stdin.Close()
	}
	if cmd != nil && cmd.Process != nil {
		done := make(chan struct{})
		go func() {
			_ = cmd.Wait()
			close(done)
		}()
		select {
		case <-done:
		case <-time.After(gracefulStopTimeout):
			_ = cmd.Process.Kill()
			<-done
		}
	}
}

func (c *PlaywrightMCPClient) stderrTailLocked() string {
	if c.stderr == nil {
		return ""
	}
	return strings.TrimSpace(c.stderr.String())
}

func formatStderrSuffix(stderr string) string {
	if stderr == "" {
		return ""
	}
	return fmt.Sprintf(" (stderr: %s)", stderr)
}

// CallTool invokes a tool on Playwright MCP and returns the standardized ToolResult.
func (c *PlaywrightMCPClient) CallTool(ctx context.Context, toolName string, arguments map[string]any) (*tools.ToolResult, error) {
	c.mu.Lock()
	defer c.mu.Unlock()

	startTime := time.Now()
	if err := c.ensureStartedLocked(ctx); err != nil {
		return toolError(startTime, fmt.Sprintf("playwright mcp unavailable: %v", err)), nil
	}

	resp, err := c.sendRequestLocked(ctx, "tools/call", map[string]any{"name": toolName, "arguments": arguments}, toolCallTimeout(toolName))
	if err != nil {
		return toolError(startTime, fmt.Sprintf("playwright mcp call %s failed: %v", toolName, err)), nil
	}
	if resp.Error != nil {
		return toolError(startTime, fmt.Sprintf("playwright mcp error (%d): %s", resp.Error.Code, resp.Error.Message)), nil
	}

	var callRes mcpToolCallResult
	if len(resp.Result) > 0 {
		if err := json.Unmarshal(resp.Result, &callRes); err != nil {
			return toolError(startTime, fmt.Sprintf("failed to decode %s result: %v", toolName, err)), nil
		}
	}

	var textParts []string
	for _, block := range callRes.Content {
		if block.Type == "text" && strings.TrimSpace(block.Text) != "" {
			textParts = append(textParts, block.Text)
		}
	}
	output := stripPlaywrightBoilerplate(strings.Join(textParts, "\n"))
	attachments, warnings := c.collectImageAttachments(output, callRes.Content)
	if len(warnings) > 0 {
		if output != "" {
			output += "\n"
		}
		output += strings.Join(warnings, "\n")
	}
	if strings.TrimSpace(output) == "" && !callRes.IsError {
		output = fmt.Sprintf("Tool %s completed successfully.", toolName)
	}

	artifactPath := ""
	if len(attachments) > 0 {
		artifactPath = attachments[0].Path
	}
	return &tools.ToolResult{
		Stdout:       output,
		Stderr:       "",
		ExitCode:     boolToExitCode(callRes.IsError),
		IsError:      callRes.IsError,
		DurationMs:   time.Since(startTime).Milliseconds(),
		ArtifactPath: artifactPath,
		Attachments:  attachments,
	}, nil
}
