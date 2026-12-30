package planner

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	appctx "assistant/src/context"
	"assistant/src/orchestrator/session"
	"assistant/src/telemetry"
)

const managerTelemetryEnv = "AI_ASSISTANT_MANAGER_TELEMETRY_FILE"

// ResidentManagerRunner executes manager turns over the already-running Python bridge daemon.
type ResidentManagerRunner interface {
	RunManagerStream(
		ctx context.Context,
		sessionID, turnID, goal string,
		contextData map[string]interface{},
		history []session.ChatMessage,
		onText func(string),
	) (*ManagerResponse, error)
}

// PythonManagerBridge delegates planning and reasoning to the Layer 2 Python Manager Agent.
type PythonManagerBridge struct {
	pythonBinary     string
	managerScript    string
	ctxCfg           appctx.Config
	telemetryEnabled bool
	resident         ResidentManagerRunner
}

// NewPythonManagerBridge discovers python runtime and creates the bridge.
// A malformed context config falls back to spec defaults (planning must
// not fail at construction time); valid configs drive the planner window.
func NewPythonManagerBridge(pythonBinary, managerScript string) *PythonManagerBridge {
	if pythonBinary == "" {
		pythonBinary = findPythonBinary()
	}
	if managerScript == "" {
		managerScript = findManagerScript()
	}
	ctxCfg, _ := appctx.LoadConfig("")
	return &PythonManagerBridge{
		pythonBinary:     pythonBinary,
		managerScript:    managerScript,
		ctxCfg:           ctxCfg,
		telemetryEnabled: true,
	}
}

// SetTelemetryEnabled controls whether the manager subprocess writes telemetry sidecars.
func (p *PythonManagerBridge) SetTelemetryEnabled(enabled bool) {
	if p != nil {
		p.telemetryEnabled = enabled
	}
}

// SetResidentRunner injects the resident bridge-backed manager runner.
func (p *PythonManagerBridge) SetResidentRunner(runner ResidentManagerRunner) {
	if p != nil {
		p.resident = runner
	}
}

// Generate implements the LLMCaller interface by invoking the Python Manager in raw LLM mode.
func (p *PythonManagerBridge) Generate(ctx context.Context, systemPrompt, userPrompt string) (string, error) {
	if p.pythonBinary == "" {
		return "", errors.New("python runtime binary not found on system")
	}

	root := findProjectRoot()
	cmd := exec.CommandContext(ctx, p.pythonBinary, p.managerScript, "--raw-llm")
	cmd.Dir = root
	env := os.Environ()
	env = append(env, "PYTHONPATH="+root)
	cmd.Env = env

	payload := map[string]string{
		"system": systemPrompt,
		"user":   userPrompt,
	}
	payloadBytes, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("failed to marshal request: %w", err)
	}

	cmd.Stdin = bytes.NewReader(payloadBytes)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		return "", managerProcessError("python manager process error", err, ctx.Err(), stderr.String())
	}

	return stdout.String(), nil
}

func managerProcessError(action string, runErr, ctxErr error, stderr string) error {
	if ctxErr != nil {
		return fmt.Errorf("%s: %w (process error: %v, stderr: %s)", action, ctxErr, runErr, strings.TrimSpace(stderr))
	}
	return fmt.Errorf("%s: %w (stderr: %s)", action, runErr, strings.TrimSpace(stderr))
}

// Plan invokes the Python Manager directly to decompose the goal into an actionable TaskPlan DAG.
func (p *PythonManagerBridge) Plan(ctx context.Context, goal string, contextData map[string]interface{}, history ...[]session.ChatMessage) (*TaskPlan, error) {
	if p.pythonBinary == "" {
		return nil, errors.New("python runtime binary not found on system")
	}

	root := findProjectRoot()
	cmd := exec.CommandContext(ctx, p.pythonBinary, p.managerScript)
	cmd.Dir = root
	env := os.Environ()
	env = append(env, "PYTHONPATH="+root)

	telemetryPath := ""
	if p.telemetryEnabled {
		telemetryFile, tempErr := os.CreateTemp("", "ai-assistant-manager-telemetry-*.json")
		if tempErr == nil {
			telemetryPath = telemetryFile.Name()
			_ = telemetryFile.Close()
			_ = os.Remove(telemetryPath)
			defer os.Remove(telemetryPath)
			env = append(env, managerTelemetryEnv+"="+telemetryPath)
		} else {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: could not allocate manager telemetry sidecar: %v\n", tempErr)
		}
	}
	cmd.Env = env

	var historyMaps []map[string]interface{}
	if len(history) > 0 && len(history[0]) > 0 {
		chatHistory := dropTrailingGoalDuplicate(history[0], goal)
		windowSize := p.ctxCfg.Planner.WindowSize
		if windowSize <= 0 {
			windowSize = appctx.PlannerWindowSize
		}
		startIdx := 0
		if len(chatHistory) > windowSize {
			startIdx = len(chatHistory) - windowSize
		}
		for _, msg := range chatHistory[startIdx:] {
			historyMaps = append(historyMaps, map[string]interface{}{
				"role":    msg.Role,
				"content": msg.Content,
				"agent":   msg.AgentName,
			})
		}
	}

	payload := map[string]interface{}{
		"goal":    goal,
		"context": contextData,
		"history": historyMaps,
	}
	payloadBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal plan input: %w", err)
	}

	cmd.Stdin = bytes.NewReader(payloadBytes)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	if err := cmd.Run(); err != nil {
		return nil, managerProcessError("python manager execution failed", err, ctx.Err(), stderr.String())
	}

	cleanJSON := extractJSON(stdout.String())
	var plan TaskPlan
	if err := json.Unmarshal([]byte(cleanJSON), &plan); err != nil {
		return nil, fmt.Errorf("failed to parse task plan json: %w (raw: %s)", err, stdout.String())
	}
	if telemetryPath != "" {
		plan.Telemetry = readManagerTelemetry(telemetryPath)
	}

	return &plan, nil
}

type managerStreamEnvelope struct {
	Type    string          `json:"type"`
	Delta   string          `json:"delta,omitempty"`
	Kind    string          `json:"kind,omitempty"`
	Plan    json.RawMessage `json:"plan,omitempty"`
	Reply   string          `json:"reply,omitempty"`
	Message string          `json:"message,omitempty"`
}

// StreamResponse runs one streaming manager call, forwarding text deltas to onText
// and returning either a validated task plan or a direct conversational reply.
func (p *PythonManagerBridge) StreamResponse(
	ctx context.Context,
	sessionID, turnID, goal string,
	contextData map[string]interface{},
	history []session.ChatMessage,
	onText func(string),
) (*ManagerResponse, error) {
	if p.resident != nil {
		return p.resident.RunManagerStream(ctx, sessionID, turnID, goal, contextData, history, onText)
	}
	if p.pythonBinary == "" {
		return nil, errors.New("python runtime binary not found on system")
	}

	root := findProjectRoot()
	cmd := exec.CommandContext(ctx, p.pythonBinary, p.managerScript, "--stream-response")
	cmd.Dir = root
	env := append(os.Environ(), "PYTHONPATH="+root)

	telemetryPath := ""
	if p.telemetryEnabled {
		telemetryFile, tempErr := os.CreateTemp("", "ai-assistant-manager-telemetry-*.json")
		if tempErr == nil {
			telemetryPath = telemetryFile.Name()
			_ = telemetryFile.Close()
			_ = os.Remove(telemetryPath)
			defer os.Remove(telemetryPath)
			env = append(env, managerTelemetryEnv+"="+telemetryPath)
		} else {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: could not allocate manager telemetry sidecar: %v\n", tempErr)
		}
	}
	cmd.Env = env

	historyMaps := buildManagerHistoryPayload(history, goal, p.ctxCfg.Planner.WindowSize)
	payload := map[string]interface{}{
		"goal":    goal,
		"context": contextData,
		"history": historyMaps,
	}
	payloadBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("failed to marshal stream plan input: %w", err)
	}
	cmd.Stdin = bytes.NewReader(payloadBytes)

	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, fmt.Errorf("open manager stream stdout: %w", err)
	}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Start(); err != nil {
		return nil, fmt.Errorf("start manager stream process: %w", err)
	}

	result, streamErr := readManagerStream(stdout, onText)
	waitErr := cmd.Wait()

	if streamErr != nil {
		return nil, streamErr
	}
	if ctxErr := ctx.Err(); ctxErr != nil {
		return nil, fmt.Errorf("manager stream cancelled: %w", ctxErr)
	}
	if waitErr != nil {
		return nil, managerProcessError("python manager stream failed", waitErr, nil, stderr.String())
	}
	if result == nil {
		return nil, errors.New("manager stream ended without a reply or plan")
	}
	if telemetryPath != "" {
		result.Telemetry = readManagerTelemetry(telemetryPath)
	}
	return result, nil
}

func readManagerStream(stdout io.Reader, onText func(string)) (*ManagerResponse, error) {
	scanner := bufio.NewScanner(stdout)
	scanner.Buffer(make([]byte, 64*1024), 2*1024*1024)
	var result *ManagerResponse
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var envelope managerStreamEnvelope
		if err := json.Unmarshal([]byte(line), &envelope); err != nil {
			continue
		}
		switch envelope.Type {
		case "text":
			if envelope.Delta != "" && onText != nil {
				onText(envelope.Delta)
			}
		case "result":
			switch envelope.Kind {
			case "reply":
				result = &ManagerResponse{Reply: envelope.Reply}
			case "plan":
				var plan TaskPlan
				if len(envelope.Plan) == 0 {
					return nil, errors.New("manager stream plan result is empty")
				}
				if err := json.Unmarshal(envelope.Plan, &plan); err != nil {
					return nil, fmt.Errorf("failed to parse streamed task plan: %w", err)
				}
				result = &ManagerResponse{Plan: &plan}
			}
		case "error":
			return nil, errors.New(envelope.Message)
		}
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("read manager stream: %w", err)
	}
	return result, nil
}

func buildManagerHistoryPayload(history []session.ChatMessage, goal string, windowSize int) []map[string]interface{} {
	chatHistory := dropTrailingGoalDuplicate(history, goal)
	if windowSize <= 0 {
		windowSize = appctx.PlannerWindowSize
	}
	startIdx := 0
	if len(chatHistory) > windowSize {
		startIdx = len(chatHistory) - windowSize
	}
	historyMaps := make([]map[string]interface{}, 0, len(chatHistory)-startIdx)
	for _, msg := range chatHistory[startIdx:] {
		historyMaps = append(historyMaps, map[string]interface{}{
			"role":    msg.Role,
			"content": msg.Content,
			"agent":   msg.AgentName,
		})
	}
	return historyMaps
}

type managerTelemetryFile struct {
	ModelCalls []managerModelCallRecord `json:"model_calls"`
}

type managerModelCallRecord struct {
	Provider         string `json:"provider"`
	RequestedModel   string `json:"requested_model"`
	ActualModel      string `json:"actual_model"`
	FallbackCount    int    `json:"fallback_count"`
	PromptTokens     *int64 `json:"prompt_tokens"`
	CompletionTokens *int64 `json:"completion_tokens"`
	ThinkingTokens   *int64 `json:"thinking_tokens"`
	CachedTokens     *int64 `json:"cached_tokens"`
	TTFTMs           *int64 `json:"ttft_ms"`
	TotalMs          int64  `json:"total_ms"`
	DurationMs       int64  `json:"duration_ms"`
	UsageSource      string `json:"usage_source"`
	Status           string `json:"status"`
	Error            string `json:"error"`
	Agent            string `json:"agent"`
	Component        string `json:"component"`
	Operation        string `json:"operation"`
	StartedAtMs      int64  `json:"started_at_ms"`
}

func readManagerTelemetry(path string) []telemetry.ModelCallRecord {
	raw, err := os.ReadFile(path)
	if err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to read manager telemetry: %v\n", err)
		}
		return nil
	}
	var payload managerTelemetryFile
	if err := json.Unmarshal(raw, &payload); err != nil {
		_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to parse manager telemetry: %v\n", err)
		return nil
	}
	records := make([]telemetry.ModelCallRecord, 0, len(payload.ModelCalls))
	for _, item := range payload.ModelCalls {
		totalMs := item.TotalMs
		if totalMs == 0 {
			totalMs = item.DurationMs
		}
		status := telemetry.SpanStatus(item.Status)
		if status == "" {
			status = telemetry.SpanStatusOK
		}
		var startedAt time.Time
		if item.StartedAtMs > 0 {
			startedAt = time.UnixMilli(item.StartedAtMs).UTC()
		}
		records = append(records, telemetry.ModelCallRecord{
			StartedAt:        startedAt,
			Provider:         item.Provider,
			RequestedModel:   item.RequestedModel,
			ActualModel:      item.ActualModel,
			FallbackCount:    item.FallbackCount,
			PromptTokens:     item.PromptTokens,
			CompletionTokens: item.CompletionTokens,
			ThinkingTokens:   item.ThinkingTokens,
			CachedTokens:     item.CachedTokens,
			TTFTMs:           item.TTFTMs,
			TotalMs:          totalMs,
			Status:           status,
			Error:            item.Error,
			Agent:            item.Agent,
			Component:        item.Component,
			Operation:        item.Operation,
			UsageSource:      item.UsageSource,
		})
	}
	return records
}

// findProjectRoot locates the backend root containing go.mod.
func findProjectRoot() string {
	dir, err := os.Getwd()
	if err != nil {
		return "."
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir
		}
		if _, err := os.Stat(filepath.Join(dir, "backend", "go.mod")); err == nil {
			return filepath.Join(dir, "backend")
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return "."
}

// findPythonBinary searches for the virtual environment python first, then PATH binaries.
func findPythonBinary() string {
	root := findProjectRoot()
	candidates := []string{
		filepath.Join(root, ".venv", "bin", "python"),
		filepath.Join(root, ".venv", "bin", "python3"),
		filepath.Join(root, "..", ".venv", "bin", "python"),
		filepath.Join(root, "..", ".venv", "bin", "python3"),
		filepath.Join(".venv", "bin", "python"),
		filepath.Join(".venv", "bin", "python3"),
		filepath.Join("..", ".venv", "bin", "python"),
	}

	for _, c := range candidates {
		if fi, err := os.Stat(c); err == nil && !fi.IsDir() {
			return c
		}
	}

	for _, name := range []string{"python3", "python"} {
		if path, err := exec.LookPath(name); err == nil {
			return path
		}
	}

	return ""
}

// findManagerScript locates the Layer 2 Manager package or entry point.
func findManagerScript() string {
	root := findProjectRoot()
	candidates := []string{
		filepath.Join(root, "src", "orchestrator", "manager", "manager.py"),
		filepath.Join(root, "src", "orchestrator", "manager", "__main__.py"),
		filepath.Join(root, "src", "orchestrator", "manager"),
		filepath.Join("src", "orchestrator", "manager", "manager.py"),
		filepath.Join("src", "orchestrator", "manager", "__main__.py"),
		filepath.Join("src", "orchestrator", "manager"),
	}

	for _, c := range candidates {
		if fi, err := os.Stat(c); err == nil {
			if !fi.IsDir() || c == filepath.Join(root, "src", "orchestrator", "manager") || c == filepath.Join("src", "orchestrator", "manager") {
				return c
			}
		}
	}

	return filepath.Join(root, "src", "orchestrator", "manager", "__main__.py")
}
