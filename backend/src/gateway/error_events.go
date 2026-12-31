package gateway

import (
	"context"
	"strings"

	"assistant/src/auditlog"
	"assistant/src/errcodes"
	"assistant/src/redaction"
)

// sanitizeErrorEvent converts internal error details into a stable error code and
// safe user-facing message while retaining the raw detail for server-side logs.
func (g *Gateway) sanitizeErrorEvent(ctx context.Context, ev *OutboundEvent) {
	if ev == nil {
		return
	}
	switch ev.Type {
	case EventTurnError:
		detail := redaction.RedactSecrets(firstNonEmpty(ev.ErrorDetail, ev.Error))
		code := errcodes.Code(ev.ErrorCode)
		if code == "" {
			code = errcodes.ClassifyMessage(detail)
		}
		ev.ErrorCode = string(code)
		ev.Error = errcodes.UserMessage(code)
		ev.ErrorDetail = detail
		ev.TextDelta = ev.Error
		g.logErrorRecord(auditlog.ErrorRecord{
			Code:      string(code),
			Component: "turn",
			SessionID: ev.SessionID,
			TurnID:    ev.TurnID,
			Detail:    detail,
		})
		g.sanitizeFailedCalls(ev.FailedCalls)

	case EventSubtaskFailed:
		if ev.Subtask != nil {
			detail := redaction.RedactSecrets(firstNonEmpty(ev.Subtask.ErrorDetail, ev.Subtask.Error, ev.ErrorDetail, ev.Error))
			code := errcodes.Code(ev.Subtask.ErrorCode)
			if code == "" {
				code = errcodes.ClassifyMessage(detail)
			}
			if code == errcodes.CodeSubtaskFailed && ev.ErrorCode != "" {
				code = errcodes.Code(ev.ErrorCode)
			}
			ev.ErrorCode = string(code)
			ev.ErrorDetail = detail
			ev.Error = errcodes.UserMessage(code)
			ev.StatusMsg = "Subtask failed: " + ev.Error
			ev.TextDelta = ev.Error
			ev.Subtask.ErrorCode = string(code)
			ev.Subtask.ErrorDetail = detail
			ev.Subtask.Error = ev.Error
			g.logErrorRecord(auditlog.ErrorRecord{
				Code:      string(code),
				Component: "subtask",
				SessionID: ev.SessionID,
				TurnID:    ev.TurnID,
				Detail:    detail,
			})
		}

	case EventPlanDiagnostic:
		if ev.Diagnostic != nil {
			detail := redaction.RedactSecrets(firstNonEmpty(ev.Diagnostic.ErrorDetail, ev.Diagnostic.Error, ev.ErrorDetail, ev.Error))
			code := errcodes.Code(ev.Diagnostic.ErrorCode)
			if code == "" {
				code = errcodes.ClassifyMessage(detail)
			}
			if code == errcodes.CodeTurnFailed {
				code = errcodes.CodePlanningFailed
			}
			ev.ErrorCode = string(code)
			ev.ErrorDetail = detail
			ev.Error = errcodes.UserMessage(code)
			ev.StatusMsg = "Planning diagnostic: " + ev.Error
			ev.Diagnostic.ErrorCode = string(code)
			ev.Diagnostic.ErrorDetail = detail
			ev.Diagnostic.Error = ev.Error
			ev.Diagnostic.Reason = ev.Error
			g.logErrorRecord(auditlog.ErrorRecord{
				Code:      string(code),
				Component: "planner",
				SessionID: ev.SessionID,
				TurnID:    ev.TurnID,
				Detail:    detail,
			})
		}

	case EventToolResult:
		if ev.ToolResult != nil && ev.ToolResult.IsError {
			detail := strings.TrimSpace(ev.ToolResult.Output)
			if detail == "" {
				detail = firstNonEmpty(ev.ErrorDetail, ev.Error)
			}
			detail = redaction.RedactSecrets(detail)
			code := errcodes.ClassifyMessage(detail)
			if code == errcodes.CodeTurnFailed {
				code = errcodes.CodeToolFailed
			}
			ev.ErrorCode = string(code)
			ev.ErrorDetail = detail
			ev.Error = errcodes.UserMessage(code)
			g.logErrorRecord(auditlog.ErrorRecord{
				Code:      string(code),
				Component: "tool",
				SessionID: ev.SessionID,
				TurnID:    ev.TurnID,
				Detail:    detail,
			})
		}
	}
}

func (g *Gateway) sanitizeFailedCalls(calls []FailedCallInfo) {
	for i := range calls {
		if strings.TrimSpace(calls[i].ErrorCode) != "" {
			continue
		}
		raw := redaction.RedactSecrets(strings.TrimSpace(calls[i].Error))
		if raw == "" {
			continue
		}
		code := errcodes.ClassifyMessage(raw)
		calls[i].ErrorCode = string(code)
		calls[i].ErrorDetail = raw
		calls[i].Error = errcodes.UserMessage(code)
		g.logErrorRecord(auditlog.ErrorRecord{
			Code:      string(code),
			Component: calls[i].Kind,
			Detail:    raw,
		})
	}
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}
