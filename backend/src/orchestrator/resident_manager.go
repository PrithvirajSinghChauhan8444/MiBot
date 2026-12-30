package orchestrator

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"

	"assistant/src/bridge/protocol"
	"assistant/src/bridge/supervisor"
	"assistant/src/orchestrator/planner"
	"assistant/src/orchestrator/session"
	"assistant/src/telemetry"
)

// ResidentManagerBridge runs manager streaming turns inside the resident Python bridge daemon.
type ResidentManagerBridge struct {
	bridge turnBridge
}

// NewResidentManagerBridge constructs a resident manager runner backed by the shared bridge supervisor.
func NewResidentManagerBridge(s *supervisor.Supervisor) *ResidentManagerBridge {
	return &ResidentManagerBridge{bridge: s}
}

func newResidentManagerBridgeWithTurnBridge(b turnBridge) *ResidentManagerBridge {
	return &ResidentManagerBridge{bridge: b}
}

// RunManagerStream executes one manager_stream turn over the resident daemon.
func (r *ResidentManagerBridge) RunManagerStream(
	ctx context.Context,
	sessionID, turnID, goal string,
	contextData map[string]interface{},
	history []session.ChatMessage,
	onText func(string),
) (*planner.ManagerResponse, error) {
	if r == nil || r.bridge == nil {
		return nil, errors.New("resident manager bridge is not configured")
	}
	if strings.TrimSpace(goal) == "" {
		return nil, errors.New("cannot respond with an empty goal")
	}

	contextPayload := make(map[string]any, len(contextData)+1)
	for key, value := range contextData {
		contextPayload[key] = value
	}
	if trace := telemetry.TurnTraceFromContext(ctx); trace != nil {
		contextPayload["trace_id"] = trace.TraceID()
	}

	payload := &protocol.StartTurnPayload{
		TargetAgent: "manager_stream",
		Prompt:      goal,
		Messages:    managerHistoryMessages(history),
		Context:     contextPayload,
	}

	var telemetryMu sync.Mutex
	var telemetryRecords []telemetry.ModelCallRecord
	opts := supervisor.TurnOptions{
		TelemetryHandler: func(item *protocol.TelemetryPayload) {
			if item == nil || item.Kind != "model_call" {
				return
			}
			record := modelCallRecordFromTelemetryPayload(item)
			telemetryMu.Lock()
			telemetryRecords = append(telemetryRecords, record)
			telemetryMu.Unlock()
		},
	}

	managerTurnID := turnID + "_manager_plan"
	handle, err := r.bridge.StartTurnWithOptions(ctx, sessionID, managerTurnID, payload, opts)
	if err != nil {
		return nil, fmt.Errorf("start resident manager turn: %w", err)
	}

	var tokenWg sync.WaitGroup
	tokenWg.Add(1)
	go func() {
		defer tokenWg.Done()
		for token := range handle.Tokens() {
			if token != "" && onText != nil {
				onText(token)
			}
		}
	}()

	complete, execErr := awaitTurnCompletion(ctx, handle)
	tokenWg.Wait()
	if execErr != nil {
		return nil, fmt.Errorf("resident manager stream failed: %w", execErr)
	}
	if complete == nil {
		return nil, errors.New("resident manager stream returned no completion payload")
	}

	var envelope struct {
		Kind  string          `json:"kind"`
		Plan  json.RawMessage `json:"plan"`
		Reply string          `json:"reply"`
	}
	if err := json.Unmarshal([]byte(complete.FinalResponse), &envelope); err != nil {
		return nil, fmt.Errorf("decode resident manager response: %w (raw: %s)", err, complete.FinalResponse)
	}

	response := &planner.ManagerResponse{Reply: strings.TrimSpace(envelope.Reply)}
	switch envelope.Kind {
	case "plan":
		var plan planner.TaskPlan
		if len(envelope.Plan) == 0 {
			return nil, errors.New("resident manager plan payload is empty")
		}
		if err := json.Unmarshal(envelope.Plan, &plan); err != nil {
			return nil, fmt.Errorf("decode resident manager plan: %w", err)
		}
		response.Plan = &plan
	case "reply":
	default:
		return nil, fmt.Errorf("resident manager returned unexpected response kind %q", envelope.Kind)
	}

	telemetryMu.Lock()
	response.Telemetry = append(response.Telemetry, telemetryRecords...)
	telemetryMu.Unlock()
	return response, nil
}

func managerHistoryMessages(history []session.ChatMessage) []protocol.ChatMessage {
	if len(history) == 0 {
		return nil
	}
	messages := make([]protocol.ChatMessage, 0, len(history))
	for _, item := range history {
		messages = append(messages, protocol.ChatMessage{
			Role:    item.Role,
			Content: item.Content,
		})
	}
	return messages
}

func modelCallRecordFromTelemetryPayload(payload *protocol.TelemetryPayload) telemetry.ModelCallRecord {
	totalMs := payload.TotalMs
	if totalMs == 0 {
		totalMs = payload.DurationMs
	}
	return telemetry.ModelCallRecord{
		StartedAt:        telemetryTimestamp(payload.StartedAtMs),
		Provider:         payload.Provider,
		RequestedModel:   payload.RequestedModel,
		ActualModel:      payload.ActualModel,
		FallbackCount:    payload.FallbackCount,
		PromptTokens:     payload.PromptTokens,
		CompletionTokens: payload.CompletionTokens,
		ThinkingTokens:   payload.ThinkingTokens,
		CachedTokens:     payload.CachedTokens,
		TTFTMs:           payload.TTFTMs,
		TotalMs:          totalMs,
		Status:           telemetryStatus(payload.Status),
		Error:            payload.Error,
		UsageSource:      payload.UsageSource,
		Agent:            fallbackString(payload.Agent, "manager"),
		Component:        fallbackString(payload.Component, "manager"),
		Operation:        fallbackString(payload.Operation, "planning"),
	}
}
