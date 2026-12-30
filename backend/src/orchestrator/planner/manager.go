package planner

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	appctx "assistant/src/context"
	"assistant/src/orchestrator/manifest"
	"assistant/src/orchestrator/session"
	"assistant/src/telemetry"

	"github.com/google/uuid"
)

const legacyPlanJSONInstruction = "Respond ONLY with a raw, valid JSON object matching the Task Plan Schema above (no markdown fences, no preamble, no postscript; start with `{` and end with `}`)."

// LLMCaller defines the interface required by the Manager Agent to perform cognitive reasoning.
type LLMCaller interface {
	Generate(ctx context.Context, systemPrompt, userPrompt string) (string, error)
}

// ManagerResponse is the outcome of one manager turn: either a plan or a direct chat reply.
type ManagerResponse struct {
	Plan      *TaskPlan
	Reply     string
	Telemetry []telemetry.ModelCallRecord
}

// ManagerAgent is the SOLE agent residing in Layer 2, responsible strictly for planning and task decomposition.
type ManagerAgent struct {
	workers        []WorkerCapability
	llm            LLMCaller
	promptFilePath string
}

// NewManagerAgent constructs the Layer 2 Manager Agent.
func NewManagerAgent(llm LLMCaller, workers []WorkerCapability, promptFilePath string) *ManagerAgent {
	if workers == nil {
		workers = DiscoverAndLoadActiveWorkers("", "")
	}
	if llm == nil {
		bridge := NewPythonManagerBridge("", "")
		if bridge.pythonBinary != "" {
			llm = bridge
		}
	}
	return &ManagerAgent{
		workers:        workers,
		llm:            llm,
		promptFilePath: promptFilePath,
	}
}

// SetTelemetryEnabled toggles manager subprocess telemetry emission.
func (m *ManagerAgent) SetTelemetryEnabled(enabled bool) {
	if m == nil {
		return
	}
	if bridge, ok := m.llm.(*PythonManagerBridge); ok {
		bridge.SetTelemetryEnabled(enabled)
	}
}

// SetResidentRunner injects the resident bridge-backed streaming manager runner.
func (m *ManagerAgent) SetResidentRunner(runner ResidentManagerRunner) {
	if m == nil {
		return
	}
	if bridge, ok := m.llm.(*PythonManagerBridge); ok {
		bridge.SetResidentRunner(runner)
	}
}

// Respond runs one manager turn, streaming visible text via onText and returning
// either a direct conversational reply or a validated task plan.
func (m *ManagerAgent) Respond(
	ctx context.Context,
	sessionID, turnID, goal string,
	contextData map[string]interface{},
	history []session.ChatMessage,
	onText func(string),
) (*ManagerResponse, error) {
	goal = strings.TrimSpace(goal)
	if goal == "" {
		return nil, errors.New("cannot respond with an empty goal")
	}
	if len(m.workers) == 0 {
		return nil, errors.New("cannot plan tasks: no specialist worker agents are currently enabled in config/agents.json. Please enable the required workers in config/agents.json to proceed")
	}
	if m.llm == nil {
		return nil, errors.New("manager planner has no LLM caller or bridge attached")
	}
	if bridge, ok := m.llm.(*PythonManagerBridge); ok {
		response, err := bridge.StreamResponse(ctx, sessionID, turnID, goal, contextData, history, onText)
		if err != nil {
			return nil, fmt.Errorf("manager planning failed: %w", err)
		}
		if response.Plan != nil {
			if normErr := m.validateAndNormalizePlan(response.Plan, goal); normErr != nil {
				return nil, normErr
			}
		}
		return response, nil
	}
	plan, err := m.Plan(ctx, goal, contextData, history)
	if err != nil {
		return nil, err
	}
	return &ManagerResponse{Plan: plan}, nil
}

// Plan decomposes a primary user goal into an actionable TaskPlan DAG.
func (m *ManagerAgent) Plan(ctx context.Context, goal string, contextData map[string]interface{}, history ...[]session.ChatMessage) (*TaskPlan, error) {
	goal = strings.TrimSpace(goal)
	if goal == "" {
		return nil, errors.New("cannot plan with an empty goal")
	}

	if len(m.workers) == 0 {
		return nil, errors.New("cannot plan tasks: no specialist worker agents are currently enabled in config/agents.json. Please enable the required workers in config/agents.json to proceed")
	}

	if m.llm == nil {
		return nil, errors.New("manager planner has no LLM caller or bridge attached")
	}

	var chatHistory []session.ChatMessage
	if len(history) > 0 {
		chatHistory = history[0]
	}

	// Direct delegation if attached caller is the Python Manager Bridge
	if bridge, ok := m.llm.(*PythonManagerBridge); ok {
		plan, err := bridge.Plan(ctx, goal, contextData, chatHistory)
		if err != nil {
			return nil, fmt.Errorf("manager planning failed: %w", err)
		}
		if normErr := m.validateAndNormalizePlan(plan, goal); normErr != nil {
			return nil, normErr
		}
		return plan, nil
	}

	ctxCfg, cfgErr := appctx.LoadConfig("")
	if cfgErr != nil {
		return nil, fmt.Errorf("load context config: %w", cfgErr)
	}

	sysPrompt := BuildPlannerSystemPrompt(m.workers, m.promptFilePath)
	userPrompt := fmt.Sprintf("User Request: %s", goal)
	chatHistory = dropTrailingGoalDuplicate(chatHistory, goal)
	if len(chatHistory) > 0 {
		var histBuilder strings.Builder
		histBuilder.WriteString("Conversation History:\n")
		startIdx := 0
		if ctxCfg.Planner.WindowSize > 0 && len(chatHistory) > ctxCfg.Planner.WindowSize {
			startIdx = len(chatHistory) - ctxCfg.Planner.WindowSize
		}
		for _, msg := range chatHistory[startIdx:] {
			histBuilder.WriteString(fmt.Sprintf("%s: %s\n", msg.Role, msg.Content))
		}
		userPrompt = fmt.Sprintf("%s\n\n%s", histBuilder.String(), userPrompt)
	}
	if len(contextData) > 0 {
		ctxBytes, _ := json.Marshal(contextData)
		userPrompt = fmt.Sprintf("Context: %s\n\n%s", string(ctxBytes), userPrompt)
	}

	coreProfile := appctx.LoadCoreProfile(ctxCfg, workspaceDirFromSystemConfig())
	if coreProfile != "" {
		userPrompt = fmt.Sprintf("User Core Profile & Requirements:\n%s\n\n%s", coreProfile, userPrompt)
	}

	rawOutput, err := m.llm.Generate(ctx, sysPrompt+"\n\n"+legacyPlanJSONInstruction, userPrompt)
	if err != nil {
		return nil, fmt.Errorf("manager planning failed: %w", err)
	}

	cleanJSON := extractJSON(rawOutput)
	var plan TaskPlan
	if err := json.Unmarshal([]byte(cleanJSON), &plan); err != nil {
		return nil, fmt.Errorf("failed to parse manager plan JSON: %w (raw output: %s)", err, rawOutput)
	}

	if normErr := m.validateAndNormalizePlan(&plan, goal); normErr != nil {
		return nil, normErr
	}
	return &plan, nil
}

// GenerateSessionTitle creates a concise title from the opening prompt.
func (m *ManagerAgent) GenerateSessionTitle(ctx context.Context, prompt string) (string, error) {
	if m.llm == nil {
		return "", errors.New("manager planner has no LLM caller or bridge attached")
	}
	title, err := m.llm.Generate(ctx,
		"Create a concise chat title of at most 8 words. Return only the title, without quotes or punctuation at the end.",
		prompt,
	)
	if err != nil {
		return "", fmt.Errorf("generate session title: %w", err)
	}
	return strings.Trim(strings.TrimSpace(title), "\"'`"), nil
}

// dropTrailingGoalDuplicate removes a trailing history message that exactly
// repeats the current goal, so it is not presented twice (history + request).
func dropTrailingGoalDuplicate(history []session.ChatMessage, goal string) []session.ChatMessage {
	if len(history) == 0 {
		return history
	}
	last := history[len(history)-1]
	if last.Role == "user" && strings.TrimSpace(last.Content) == strings.TrimSpace(goal) {
		return history[:len(history)-1]
	}
	return history
}

func (m *ManagerAgent) validateAndNormalizePlan(plan *TaskPlan, originalGoal string) error {
	if plan.PlanID == "" {
		plan.PlanID = fmt.Sprintf("plan_%s", uuid.New().String()[:12])
	}
	if plan.PrimaryGoal == "" {
		plan.PrimaryGoal = originalGoal
	}

	knownWorkers := m.workerLookup()

	if len(plan.SubTasks) == 0 {
		lowerGoal := strings.ToLower(strings.TrimSpace(originalGoal))
		isGreeting := lowerGoal == "hi" || lowerGoal == "hello" || lowerGoal == "hey" || lowerGoal == "ho" || lowerGoal == "." || len(lowerGoal) <= 3 || strings.Contains(strings.ToLower(plan.PrimaryGoal), "greet")
		systemWorker, hasSystem := m.findWorkerByType("system")
		if isGreeting && hasSystem {
			plan.SubTasks = []SubTask{
				{
					ID:               "task_1",
					Description:      fmt.Sprintf("Respond to user message: %s", originalGoal),
					AssignedWorker:   systemWorker.ID,
					AssignedAgent:    systemWorker.ID,
					Status:           StatusPending,
					DependsOn:        []string{},
					ConfidenceScore:  1.0,
					ConfidenceReason: "Conversational greeting fallback",
				},
			}
		} else {
			return errors.New("no subtasks could be scheduled: required capabilities are disabled or missing from enabled workers in config/agents.json")
		}
	}

	for i := range plan.SubTasks {
		st := &plan.SubTasks[i]
		if st.ID == "" {
			st.ID = fmt.Sprintf("task_%d", i+1)
		}

		requested := strings.TrimSpace(st.GetWorker())
		target, exists := m.resolveWorker(requested, knownWorkers)
		if requested == "" || !exists {
			return fmt.Errorf("task %q cannot be scheduled: worker %q is disabled or does not exist in config/agents.json", st.ID, requested)
		}
		canonical := target.ID
		if canonical == "" {
			canonical, _ = manifest.NormalizeAgentName(target.Name)
		}
		st.AssignedWorker = canonical
		st.AssignedAgent = canonical
		st.Status = StatusPending
		if st.DependsOn == nil {
			st.DependsOn = []string{}
		}
		if st.ConfidenceScore == 0 {
			st.ConfidenceScore = 1.0
		}
	}
	return nil
}

// workerLookup maps every normalized id, name, alias, and unambiguous type to a worker.
func (m *ManagerAgent) workerLookup() map[string]WorkerCapability {
	lookup := make(map[string]WorkerCapability)
	typeOwners := make(map[string][]WorkerCapability)
	for _, worker := range m.workers {
		for _, raw := range append([]string{worker.ID, worker.Name}, worker.Aliases...) {
			if key, err := manifest.NormalizeAgentName(raw); err == nil {
				lookup[key] = worker
			}
		}
		if typeKey, err := manifest.NormalizeAgentName(worker.Type); err == nil {
			typeOwners[typeKey] = append(typeOwners[typeKey], worker)
		}
	}
	for typeKey, owners := range typeOwners {
		if len(owners) == 1 {
			if _, exists := lookup[typeKey]; !exists {
				lookup[typeKey] = owners[0]
			}
		}
	}
	return lookup
}

// resolveWorker resolves a manager-reported worker reference against the lookup.
func (m *ManagerAgent) resolveWorker(raw string, lookup map[string]WorkerCapability) (WorkerCapability, bool) {
	key, err := manifest.NormalizeAgentName(raw)
	if err != nil {
		return WorkerCapability{}, false
	}
	worker, exists := lookup[key]
	return worker, exists
}

// findWorkerByType returns the first worker matching a specialist type.
func (m *ManagerAgent) findWorkerByType(agentType string) (WorkerCapability, bool) {
	for _, worker := range m.workers {
		if strings.EqualFold(worker.Type, agentType) || strings.EqualFold(worker.Name, agentType) {
			return worker, true
		}
	}
	return WorkerCapability{}, false
}

// extractJSON extracts the pure JSON payload between the first '{' and the last '}'.
func extractJSON(s string) string {
	s = strings.TrimSpace(s)
	// Remove markdown backticks if the model added them despite instructions
	if strings.HasPrefix(s, "```") {
		lines := strings.Split(s, "\n")
		if len(lines) >= 2 {
			lines = lines[1:]
			if len(lines) > 0 && strings.HasPrefix(lines[len(lines)-1], "```") {
				lines = lines[:len(lines)-1]
			}
			s = strings.Join(lines, "\n")
		}
	}
	s = strings.TrimSpace(s)

	start := strings.Index(s, "{")
	end := strings.LastIndex(s, "}")
	if start != -1 && end != -1 && end > start {
		return s[start : end+1]
	}
	return s
}
