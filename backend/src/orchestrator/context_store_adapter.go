package orchestrator

import (
	stdctx "context"

	appctx "assistant/src/context"
	"assistant/src/gateway"
	"assistant/src/orchestrator/session"
)

// sessionStoreAdapter adapts the concrete session.Store (Layer 2 persistence)
// to the neutral context.SessionStore contract (Layer-neutral types).
// It lives in the orchestrator package — the composition point that owns
// both type systems — so src/context never imports orchestrator/session.
type sessionStoreAdapter struct {
	store session.Store
}

var _ appctx.SessionStore = (*sessionStoreAdapter)(nil)

func newSessionStoreAdapter(store session.Store) *sessionStoreAdapter {
	return &sessionStoreAdapter{store: store}
}

func (a *sessionStoreAdapter) GetOrCreateSession(ctx stdctx.Context, sessionID, userID, channel string) (*appctx.SessionContext, error) {
	sess, err := a.store.GetOrCreateSession(ctx, sessionID, userID, gateway.ClientType(channel))
	if err != nil {
		return nil, err
	}
	return toContextSession(sess), nil
}

func (a *sessionStoreAdapter) GetSession(ctx stdctx.Context, sessionID string) (*appctx.SessionContext, error) {
	sess, err := a.store.GetSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	return toContextSession(sess), nil
}

func (a *sessionStoreAdapter) ListSessions(ctx stdctx.Context, filter appctx.ContextFilter) ([]appctx.SessionContext, error) {
	sessions, err := a.store.ListSessions(ctx, session.SessionFilter{
		UserID:          filter.UserID,
		Channel:         gateway.ClientType(filter.Channel),
		Status:          session.SessionStatus(filter.Status),
		Query:           filter.Query,
		IncludeArchived: filter.IncludeArchived,
		NeedsApproval:   filter.NeedsApproval,
		Limit:           filter.Limit,
		Offset:          filter.Offset,
	})
	if err != nil {
		return nil, err
	}
	out := make([]appctx.SessionContext, 0, len(sessions))
	for i := range sessions {
		out = append(out, *toContextSession(&sessions[i]))
	}
	return out, nil
}

func (a *sessionStoreAdapter) UpdateSession(ctx stdctx.Context, sessionID string, patch appctx.ContextPatch) (*appctx.SessionContext, error) {
	updated, err := a.store.UpdateSession(ctx, sessionID, toSessionPatch(patch))
	if err != nil {
		return nil, err
	}
	return toContextSession(updated), nil
}

func (a *sessionStoreAdapter) DeleteSession(ctx stdctx.Context, sessionID string) error {
	return a.store.DeleteSession(ctx, sessionID)
}

func (a *sessionStoreAdapter) ForkSession(ctx stdctx.Context, sourceSessionID, newSessionID, userID, channel string, upToMessageID int64) (*appctx.SessionContext, error) {
	forked, err := a.store.ForkSession(ctx, sourceSessionID, newSessionID, userID, gateway.ClientType(channel), upToMessageID)
	if err != nil {
		return nil, err
	}
	return toContextSession(forked), nil
}

func (a *sessionStoreAdapter) AppendMessage(ctx stdctx.Context, msg appctx.ChatMessage) error {
	return a.store.AppendMessage(ctx, toSessionMessage(msg))
}

func (a *sessionStoreAdapter) GetSessionHistory(ctx stdctx.Context, sessionID string, limit int) ([]appctx.ChatMessage, error) {
	messages, err := a.store.GetSessionHistory(ctx, sessionID, limit)
	if err != nil {
		return nil, err
	}
	return toContextMessages(messages), nil
}

func (a *sessionStoreAdapter) GetSessionHistoryAfter(ctx stdctx.Context, sessionID string, afterMessageID int64, limit int) ([]appctx.ChatMessage, error) {
	messages, err := a.store.GetSessionHistoryAfter(ctx, sessionID, afterMessageID, limit)
	if err != nil {
		return nil, err
	}
	return toContextMessages(messages), nil
}

func (a *sessionStoreAdapter) GetLatestSessionForUser(ctx stdctx.Context, userID, channel string) (*appctx.SessionContext, error) {
	sess, err := a.store.GetLatestSessionForUser(ctx, userID, gateway.ClientType(channel))
	if err != nil {
		return nil, err
	}
	return toContextSession(sess), nil
}

func (a *sessionStoreAdapter) SaveCheckpoint(ctx stdctx.Context, cp appctx.Checkpoint) error {
	return a.store.SaveCheckpoint(ctx, toSessionCheckpoint(cp))
}

func (a *sessionStoreAdapter) GetCheckpoint(ctx stdctx.Context, requestID string) (*appctx.Checkpoint, error) {
	cp, err := a.store.GetCheckpoint(ctx, requestID)
	if err != nil {
		return nil, err
	}
	converted := toContextCheckpoint(cp)
	return &converted, nil
}

func (a *sessionStoreAdapter) GetPendingCheckpointsBySession(ctx stdctx.Context, sessionID string) ([]appctx.Checkpoint, error) {
	checkpoints, err := a.store.GetPendingCheckpointsBySession(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	out := make([]appctx.Checkpoint, 0, len(checkpoints))
	for i := range checkpoints {
		out = append(out, toContextCheckpoint(&checkpoints[i]))
	}
	return out, nil
}

func (a *sessionStoreAdapter) UpdateCheckpointStatus(ctx stdctx.Context, requestID string, status appctx.CheckpointStatus) error {
	return a.store.UpdateCheckpointStatus(ctx, requestID, session.CheckpointStatus(status))
}

// --- Converters (session <-> neutral context types) ---

func toContextSession(sess *session.Session) *appctx.SessionContext {
	if sess == nil {
		return nil
	}
	return &appctx.SessionContext{
		SessionID:        sess.SessionID,
		UserID:           sess.UserID,
		Channel:          string(sess.Channel),
		Title:            sess.Title,
		Status:           string(sess.Status),
		ActiveAgent:      sess.ActiveAgent,
		Summary:          sess.Summary,
		SummaryUpToID:    sess.SummaryUpToID,
		LastTurnID:       sess.LastTurnID,
		WorkingStateJSON: sess.WorkingStateJSON,
		WorkingState:     appctx.ParseWorkingState(sess.WorkingStateJSON),
		MessageCount:     sess.MessageCount,
		CreatedAt:        sess.CreatedAt,
		UpdatedAt:        sess.UpdatedAt,
	}
}

func toSessionSession(sess *appctx.SessionContext) *session.Session {
	if sess == nil {
		return nil
	}
	return &session.Session{
		SessionID:        sess.SessionID,
		UserID:           sess.UserID,
		Channel:          gateway.ClientType(sess.Channel),
		Title:            sess.Title,
		Status:           session.SessionStatus(sess.Status),
		ActiveAgent:      sess.ActiveAgent,
		Summary:          sess.Summary,
		SummaryUpToID:    sess.SummaryUpToID,
		LastTurnID:       sess.LastTurnID,
		WorkingStateJSON: sess.WorkingStateJSON,
		MessageCount:     sess.MessageCount,
		CreatedAt:        sess.CreatedAt,
		UpdatedAt:        sess.UpdatedAt,
	}
}

func toSessionPatch(patch appctx.ContextPatch) session.SessionPatch {
	out := session.SessionPatch{
		Title:            patch.Title,
		ActiveAgent:      patch.ActiveAgent,
		Summary:          patch.Summary,
		SummaryUpToID:    patch.SummaryUpToID,
		LastTurnID:       patch.LastTurnID,
		WorkingStateJSON: patch.WorkingStateJSON,
	}
	if patch.Status != nil {
		status := session.SessionStatus(*patch.Status)
		out.Status = &status
	}
	return out
}

func toContextMessage(msg session.ChatMessage) appctx.ChatMessage {
	return appctx.ChatMessage{
		ID:              msg.ID,
		SessionID:       msg.SessionID,
		TurnID:          msg.TurnID,
		Role:            msg.Role,
		AgentName:       msg.AgentName,
		Content:         msg.Content,
		ToolCallsJSON:   msg.ToolCallsJSON,
		AttachmentsJSON: msg.AttachmentsJSON,
		CreatedAt:       msg.CreatedAt,
	}
}

func toContextMessages(messages []session.ChatMessage) []appctx.ChatMessage {
	out := make([]appctx.ChatMessage, 0, len(messages))
	for _, msg := range messages {
		out = append(out, toContextMessage(msg))
	}
	return out
}

func toSessionMessage(msg appctx.ChatMessage) session.ChatMessage {
	return session.ChatMessage{
		ID:              msg.ID,
		SessionID:       msg.SessionID,
		TurnID:          msg.TurnID,
		Role:            msg.Role,
		AgentName:       msg.AgentName,
		Content:         msg.Content,
		ToolCallsJSON:   msg.ToolCallsJSON,
		AttachmentsJSON: msg.AttachmentsJSON,
		CreatedAt:       msg.CreatedAt,
	}
}

func toSessionMessages(messages []appctx.ChatMessage) []session.ChatMessage {
	out := make([]session.ChatMessage, 0, len(messages))
	for _, msg := range messages {
		out = append(out, toSessionMessage(msg))
	}
	return out
}

func toContextCheckpoint(cp *session.Checkpoint) appctx.Checkpoint {
	if cp == nil {
		return appctx.Checkpoint{}
	}
	return appctx.Checkpoint{
		RequestID:       cp.RequestID,
		SessionID:       cp.SessionID,
		Status:          appctx.CheckpointStatus(cp.Status),
		TriggerType:     string(cp.TriggerType),
		TargetAgent:     cp.TargetAgent,
		PendingToolName: cp.PendingToolName,
		PendingToolArgs: cp.PendingToolArgs,
		TurnStateJSON:   cp.TurnStateJSON,
		CreatedAt:       cp.CreatedAt,
		UpdatedAt:       cp.UpdatedAt,
	}
}

func toSessionCheckpoint(cp appctx.Checkpoint) session.Checkpoint {
	return session.Checkpoint{
		RequestID:       cp.RequestID,
		SessionID:       cp.SessionID,
		Status:          session.CheckpointStatus(cp.Status),
		TriggerType:     gateway.TriggerType(cp.TriggerType),
		TargetAgent:     cp.TargetAgent,
		PendingToolName: cp.PendingToolName,
		PendingToolArgs: cp.PendingToolArgs,
		TurnStateJSON:   cp.TurnStateJSON,
		CreatedAt:       cp.CreatedAt,
		UpdatedAt:       cp.UpdatedAt,
	}
}

// --- Working-state converters (gateway <-> neutral context) ---

func toContextWorkingState(ws gateway.SessionWorkingState) appctx.WorkingState {
	return appctx.WorkingState{
		WorkingDir:      ws.WorkingDir,
		ActiveGoal:      ws.ActiveGoal,
		KeyDecisions:    append([]string(nil), ws.KeyDecisions...),
		OpenTasks:       append([]string(nil), ws.OpenTasks...),
		RecentArtifacts: append([]string(nil), ws.RecentArtifacts...),
		Metadata:        cloneStringMap(ws.Metadata),
		UpdatedAt:       ws.UpdatedAt,
	}
}

func toGatewayWorkingStateFromContext(ws appctx.WorkingState) gateway.SessionWorkingState {
	return gateway.SessionWorkingState{
		WorkingDir:      ws.WorkingDir,
		ActiveGoal:      ws.ActiveGoal,
		KeyDecisions:    append([]string(nil), ws.KeyDecisions...),
		OpenTasks:       append([]string(nil), ws.OpenTasks...),
		RecentArtifacts: append([]string(nil), ws.RecentArtifacts...),
		Metadata:        cloneStringMap(ws.Metadata),
		UpdatedAt:       ws.UpdatedAt,
	}
}
