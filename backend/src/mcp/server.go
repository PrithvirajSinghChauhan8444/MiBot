package mcp

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"assistant/src/tools"
)

const maxScanBufferSize = 10 * 1024 * 1024 // 10MB max line buffer for large tool outputs
const maxStartupAttempts = 10
const maxStartupStderrBytes = 4096

// Server abstracts an MCP server instance for testing and lifecycle control.
type Server interface {
	Name() string
	Start(ctx context.Context) error
	Close() error
	ListTools(ctx context.Context) ([]ToolInfo, error)
	CallTool(ctx context.Context, toolName string, args map[string]any) (*tools.ToolResult, error)
}

// StdioServer runs an MCP server as a sub-process over standard I/O pipes.
type StdioServer struct {
	name            string
	cfg             ServerConfig
	mu              sync.Mutex
	cmd             *exec.Cmd
	stdin           io.WriteCloser
	scanner         *bufio.Scanner
	reqCounter      uint64
	started         bool
	maxAttempts     int
	retryDelay      func(int) time.Duration
	malformedFrames atomic.Int64
	protocolErrors  atomic.Int64
	rejectedCalls   atomic.Int64
}

// ProtocolMetrics reports malformed/hostile frame and protocol error counters.
type ProtocolMetrics struct {
	MalformedFrames int64
	ProtocolErrors  int64
	RejectedCalls   int64
}

// ProtocolMetrics returns a snapshot of protocol safety counters.
func (s *StdioServer) ProtocolMetrics() ProtocolMetrics {
	return ProtocolMetrics{
		MalformedFrames: s.malformedFrames.Load(),
		ProtocolErrors:  s.protocolErrors.Load(),
		RejectedCalls:   s.rejectedCalls.Load(),
	}
}

// NewStdioServer creates a new StdioServer instance for the given server name and config.
func NewStdioServer(name string, cfg ServerConfig) *StdioServer {
	return &StdioServer{
		name:        name,
		cfg:         cfg,
		maxAttempts: maxStartupAttempts,
		retryDelay:  startupRetryDelay,
	}
}

// Name returns the identifier of this server.
func (s *StdioServer) Name() string {
	return s.name
}

// Start launches the process and completes the MCP initialization handshake.
func (s *StdioServer) Start(ctx context.Context) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.started {
		return nil
	}

	failures := make([]string, 0, s.maxAttempts)
	for attempt := 1; attempt <= s.maxAttempts; attempt++ {
		stderr, err := s.startOnceLocked(ctx)
		if err == nil {
			return nil
		}
		failures = append(failures, formatStartupFailure(attempt, err, stderr))
		if ctx.Err() != nil {
			return fmt.Errorf("MCP server %q startup canceled: %w", s.name, ctx.Err())
		}
		if attempt < s.maxAttempts {
			if err := waitForStartupRetry(ctx, s.retryDelay(attempt)); err != nil {
				return fmt.Errorf("MCP server %q startup canceled after attempt %d: %w", s.name, attempt, err)
			}
		}
	}

	return fmt.Errorf("MCP server %q failed after %d startup attempts: %s", s.name, s.maxAttempts, strings.Join(failures, " | "))
}

func (s *StdioServer) startOnceLocked(ctx context.Context) (string, error) {
	rootDir := s.resolveRootDir()
	resolvedCmd := resolveServerPath(s.cfg.Command, rootDir)
	resolvedArgs := make([]string, len(s.cfg.Args))
	for i, arg := range s.cfg.Args {
		resolvedArgs[i] = resolveServerPath(arg, rootDir)
	}

	cmd := exec.CommandContext(ctx, resolvedCmd, resolvedArgs...)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	if rootDir != "" {
		cmd.Dir = rootDir
	}
	cmd.Env = s.buildEnvironment(rootDir)
	stderr := &boundedStderr{limit: maxStartupStderrBytes}
	cmd.Stderr = stderr

	stdin, err := cmd.StdinPipe()
	if err != nil {
		return stderr.String(), fmt.Errorf("failed to create stdin pipe: %w", err)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		return stderr.String(), fmt.Errorf("failed to create stdout pipe: %w", err)
	}
	if err := cmd.Start(); err != nil {
		_ = stdin.Close()
		return stderr.String(), fmt.Errorf("failed to start process: %w", err)
	}

	scanner := bufio.NewScanner(stdout)
	scanner.Buffer(make([]byte, 64*1024), maxScanBufferSize)
	s.cmd = cmd
	s.stdin = stdin
	s.scanner = scanner
	s.started = true

	if err := s.performHandshakeLocked(ctx); err != nil {
		s.stopLocked()
		return stderr.String(), fmt.Errorf("handshake failed: %w", err)
	}
	return stderr.String(), nil
}

func startupRetryDelay(attempt int) time.Duration {
	return time.Duration(attempt) * time.Second
}

func waitForStartupRetry(ctx context.Context, delay time.Duration) error {
	timer := time.NewTimer(delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

func formatStartupFailure(attempt int, err error, stderr string) string {
	failure := fmt.Sprintf("attempt %d: %v", attempt, err)
	if stderr = strings.TrimSpace(stderr); stderr != "" {
		failure += fmt.Sprintf(" (stderr: %s)", stderr)
	}
	return failure
}

// ListTools queries the server for its available tools via tools/list.
func (s *StdioServer) ListTools(ctx context.Context) ([]ToolInfo, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if !s.started {
		return nil, fmt.Errorf("server %q is not running", s.name)
	}

	reqCtx, cancel := s.requestContext(ctx)
	defer cancel()
	resp, err := s.sendRequestLocked(reqCtx, "tools/list", map[string]any{})
	if err != nil {
		s.rejectedCalls.Add(1)
		return nil, err
	}

	if resp.Error != nil {
		return nil, fmt.Errorf("tools/list error (%d): %s", resp.Error.Code, resp.Error.Message)
	}

	var result ListToolsResult
	if err := json.Unmarshal(resp.Result, &result); err != nil {
		return nil, fmt.Errorf("failed to parse tools/list result: %w", err)
	}

	return result.Tools, nil
}

// CallTool invokes a tool on this server and returns a normalized ToolResult.
func (s *StdioServer) CallTool(ctx context.Context, toolName string, args map[string]any) (*tools.ToolResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	startTime := time.Now()

	if !s.started {
		s.rejectedCalls.Add(1)
		return &tools.ToolResult{
			IsError:    true,
			ExitCode:   1,
			Stderr:     fmt.Sprintf("server %q is not running", s.name),
			DurationMs: 0,
		}, nil
	}

	params := CallToolParams{
		Name:      toolName,
		Arguments: args,
	}

	reqCtx, cancel := s.requestContext(ctx)
	defer cancel()
	resp, err := s.sendRequestLocked(reqCtx, "tools/call", params)
	durationMs := time.Since(startTime).Milliseconds()

	if err != nil {
		return &tools.ToolResult{
			IsError:    true,
			ExitCode:   1,
			Stderr:     fmt.Sprintf("call to %s failed: %v", toolName, err),
			DurationMs: durationMs,
		}, nil
	}

	if resp.Error != nil {
		s.rejectedCalls.Add(1)
		return &tools.ToolResult{
			IsError:    true,
			ExitCode:   1,
			Stderr:     fmt.Sprintf("tool error (%d): %s", resp.Error.Code, resp.Error.Message),
			DurationMs: durationMs,
		}, nil
	}

	var callResult CallToolResult
	if err := json.Unmarshal(resp.Result, &callResult); err != nil {
		s.rejectedCalls.Add(1)
		s.protocolErrors.Add(1)
		return &tools.ToolResult{
			IsError:    true,
			ExitCode:   1,
			Stderr:     fmt.Sprintf("failed to parse tool output: %v", err),
			DurationMs: durationMs,
		}, nil
	}

	var outputBuilder strings.Builder
	for _, item := range callResult.Content {
		if item.Text != "" {
			outputBuilder.WriteString(item.Text)
		}
	}

	attachments, mediaWarnings := decodeMCPMediaAttachments(callResult.Content)
	if len(mediaWarnings) > 0 {
		if outputBuilder.Len() > 0 {
			outputBuilder.WriteString("\n")
		}
		outputBuilder.WriteString(strings.Join(mediaWarnings, "\n"))
	}

	return &tools.ToolResult{
		Stdout:      outputBuilder.String(),
		IsError:     callResult.IsError,
		ExitCode:    btoi(callResult.IsError),
		DurationMs:  durationMs,
		Attachments: attachments,
	}, nil
}

// Close gracefully terminates the server process.
func (s *StdioServer) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.stopLocked()
	return nil
}

func (s *StdioServer) performHandshakeLocked(ctx context.Context) error {
	params := InitializeParams{
		ProtocolVersion: DefaultProtocolVersion,
		Capabilities:    ClientCapabilities{},
		ClientInfo: ImplementationInfo{
			Name:    ClientName,
			Version: ClientVersion,
		},
	}

	resp, err := s.sendRequestLocked(ctx, "initialize", params)
	if err != nil {
		return err
	}
	if resp.Error != nil {
		return fmt.Errorf("initialize rejected: %s", resp.Error.Message)
	}

	// Send initialized notification (no id needed for notification in JSON-RPC)
	notif := map[string]any{
		"jsonrpc": "2.0",
		"method":  "notifications/initialized",
	}
	notifBytes, _ := json.Marshal(notif)
	_, _ = s.stdin.Write(append(notifBytes, '\n'))

	return nil
}

func (s *StdioServer) requestContext(ctx context.Context) (context.Context, context.CancelFunc) {
	if s.cfg.TimeoutSeconds > 0 {
		return context.WithTimeout(ctx, time.Duration(s.cfg.TimeoutSeconds)*time.Second)
	}
	return ctx, func() {}
}

func (s *StdioServer) sendRequestLocked(ctx context.Context, method string, params any) (*JSONRPCResponse, error) {
	reqID := atomic.AddUint64(&s.reqCounter, 1)
	req := JSONRPCRequest{
		JSONRPC: "2.0",
		ID:      reqID,
		Method:  method,
		Params:  params,
	}

	reqBytes, err := json.Marshal(req)
	if err != nil {
		return nil, fmt.Errorf("marshal request error: %w", err)
	}

	if _, err := s.stdin.Write(append(reqBytes, '\n')); err != nil {
		return nil, fmt.Errorf("write error: %w", err)
	}
	proc := s.cmd
	if proc != nil && proc.Process != nil {
		stopWatch := context.AfterFunc(ctx, func() {
			if err := syscall.Kill(-proc.Process.Pid, syscall.SIGKILL); err != nil {
				_ = proc.Process.Kill()
			}
		})
		defer stopWatch()
	}

	for s.scanner.Scan() {
		if ctx.Err() != nil {
			s.protocolErrors.Add(1)
			return nil, fmt.Errorf("mcp request %s canceled: %w", method, ctx.Err())
		}
		line := strings.TrimSpace(s.scanner.Text())
		if line == "" {
			continue
		}

		var resp JSONRPCResponse
		if err := json.Unmarshal([]byte(line), &resp); err != nil {
			s.malformedFrames.Add(1)
			// Ignore non-JSON output (like server banner / stdout logs)
			continue
		}

		if resp.ID == reqID {
			return &resp, nil
		}
	}

	if ctx.Err() != nil {
		s.protocolErrors.Add(1)
		return nil, fmt.Errorf("mcp request %s canceled: %w", method, ctx.Err())
	}
	if err := s.scanner.Err(); err != nil {
		s.protocolErrors.Add(1)
		return nil, fmt.Errorf("scanner error: %w", err)
	}
	s.protocolErrors.Add(1)
	return nil, io.ErrUnexpectedEOF
}

func (s *StdioServer) stopLocked() {
	if s.stdin != nil {
		_ = s.stdin.Close()
		s.stdin = nil
	}
	if s.cmd != nil && s.cmd.Process != nil {
		_ = syscall.Kill(-s.cmd.Process.Pid, syscall.SIGKILL)
		_ = s.cmd.Process.Kill()
		_ = s.cmd.Wait()
		s.cmd = nil
	}
	s.started = false
	s.scanner = nil
}

type boundedStderr struct {
	mu      sync.Mutex
	builder strings.Builder
	limit   int
}

func (b *boundedStderr) Write(data []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	originalLength := len(data)
	remaining := b.limit - b.builder.Len()
	if remaining > 0 {
		if len(data) > remaining {
			data = data[:remaining]
		}
		_, _ = b.builder.Write(data)
	}
	return originalLength, nil
}

func (b *boundedStderr) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	text := b.builder.String()
	if b.builder.Len() == b.limit {
		text += " [stderr truncated]"
	}
	return text
}

func (s *StdioServer) buildEnvironment(rootDir string) []string {
	env := os.Environ()
	for k, v := range s.cfg.Env {
		val := v
		if k == "PYTHONPATH" {
			parts := strings.Split(v, string(os.PathListSeparator))
			for i, part := range parts {
				parts[i] = resolveServerPath(part, rootDir)
			}
			val = strings.Join(parts, string(os.PathListSeparator))
		}
		env = append(env, fmt.Sprintf("%s=%s", k, val))
	}
	return env
}

func btoi(b bool) int {
	if b {
		return 1
	}
	return 0
}
