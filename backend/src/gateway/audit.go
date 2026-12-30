package gateway

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"assistant/src/auditlog"
)

// SafetyModeProvider is optionally implemented by turn handlers that expose the
// active safety/working mode for server-side turn context logging.
type SafetyModeProvider interface {
	SafetyMode() string
}

// SetAuditLogger attaches the structured server-side configuration/error logger.
func (g *Gateway) SetAuditLogger(logger *auditlog.Logger) {
	if g == nil {
		return
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	g.audit = logger
}

// RecordConfigChange persists a configuration audit entry and broadcasts it to observers.
func (g *Gateway) RecordConfigChange(ctx context.Context, change auditlog.ConfigChange) {
	if g == nil {
		return
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if change.Timestamp.IsZero() {
		change.Timestamp = time.Now().UTC()
	}
	if strings.TrimSpace(change.Actor) == "" {
		change.Actor = "user"
	}
	if strings.TrimSpace(change.Status) == "" {
		change.Status = "applied"
	}
	if strings.TrimSpace(change.SessionID) == "" {
		change.SessionID = g.GetActiveSession()
	}

	g.mu.RLock()
	logger := g.audit
	g.mu.RUnlock()
	if logger != nil {
		if err := logger.LogConfigChange(change); err != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to persist config audit log: %v\n", err)
		}
	}

	if g.hub == nil {
		return
	}
	sessionID := change.SessionID
	if strings.TrimSpace(sessionID) == "" {
		sessionID = "config"
	}
	info := &ConfigChangeInfo{
		Actor:     change.Actor,
		SessionID: change.SessionID,
		Target:    change.Target,
		Field:     change.Field,
		OldValue:  change.OldValue,
		NewValue:  change.NewValue,
		Status:    change.Status,
		ErrorCode: change.ErrorCode,
		Detail:    change.Detail,
	}
	g.hub.ProcessEvent(ctx, OutboundEvent{
		SessionID:    sessionID,
		Type:         EventConfigChanged,
		AgentName:    "config",
		Timestamp:    change.Timestamp,
		StatusMsg:    formatConfigChangeMessage(change),
		ConfigChange: info,
	})
}

func (g *Gateway) logConfigChange(ctx context.Context, actor, target, field, oldValue, newValue string) {
	if g == nil {
		return
	}
	if strings.TrimSpace(actor) == "" {
		actor = "user"
	}
	g.RecordConfigChange(ctx, auditlog.ConfigChange{
		Timestamp: time.Now().UTC(),
		Actor:     actor,
		Target:    target,
		Field:     field,
		OldValue:  oldValue,
		NewValue:  newValue,
		Status:    "applied",
	})
}

func formatConfigChangeMessage(change auditlog.ConfigChange) string {
	summary := fmt.Sprintf("Configuration changed: %s.%s", change.Target, change.Field)
	if change.OldValue != "" || change.NewValue != "" {
		summary = fmt.Sprintf("%s (%s -> %s)", summary, valueOrEmpty(change.OldValue), valueOrEmpty(change.NewValue))
	}
	if change.Actor != "" {
		summary = fmt.Sprintf("%s by %s", summary, change.Actor)
	}
	return summary
}

func valueOrEmpty(value string) string {
	if strings.TrimSpace(value) == "" {
		return "(empty)"
	}
	return value
}

func (g *Gateway) logErrorRecord(record auditlog.ErrorRecord) {
	if g == nil {
		return
	}
	g.mu.RLock()
	logger := g.audit
	g.mu.RUnlock()
	if logger == nil {
		return
	}
	if record.Timestamp.IsZero() {
		record.Timestamp = time.Now().UTC()
	}
	if err := logger.LogError(record); err != nil {
		_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to persist server error log: %v\n", err)
	}
}

func (g *Gateway) safetyModeForTurn() string {
	if g == nil || g.handler == nil {
		return "unknown"
	}
	if provider, ok := g.handler.(SafetyModeProvider); ok {
		if mode := strings.TrimSpace(provider.SafetyMode()); mode != "" {
			return mode
		}
	}
	return "unknown"
}

func (g *Gateway) modelForTargetAgent(target string) string {
	cleanTarget := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(target), "@")))
	if cleanTarget == "" || cleanTarget == "auto" || cleanTarget == "manager" || cleanTarget == "orchestrator" {
		cleanTarget = "manager"
	}
	snapshot, err := g.GetAgentCatalog()
	if err != nil || snapshot == nil {
		return "unknown"
	}
	if agent, ok := snapshot.Agents[cleanTarget]; ok && strings.TrimSpace(agent.AssignedModel) != "" {
		return agent.AssignedModel
	}
	if agent, ok := snapshot.Agents["manager"]; ok && strings.TrimSpace(agent.AssignedModel) != "" {
		return agent.AssignedModel
	}
	return "unknown"
}

func (g *Gateway) emitTurnContextLog(ctx context.Context, req InboundTurnRequest) {
	if g == nil || g.hub == nil {
		return
	}
	target := strings.TrimSpace(req.TargetAgent)
	if target == "" {
		target = "auto"
	}
	now := time.Now().UTC()
	message := fmt.Sprintf(
		"TURN_CONTEXT selected_agent=%s working_mode=%s model_used=%s channel=%s trigger=%s",
		target,
		g.safetyModeForTurn(),
		g.modelForTargetAgent(target),
		req.Channel,
		req.Trigger,
	)
	g.hub.ProcessEvent(ctx, OutboundEvent{
		SessionID: req.SessionID,
		TraceID:   req.TraceID,
		Type:      EventSystemLog,
		AgentName: "config",
		Timestamp: now,
		Log: &LogEntry{
			Timestamp: now,
			Severity:  LogSeverityInfo,
			Component: "config",
			Message:   message,
		},
	})
}
