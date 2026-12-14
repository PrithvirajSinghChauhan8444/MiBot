package scripts

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"assistant/src/notify"
	"assistant/src/scheduler/model"
)

func (e *Executor) invokeNativeTool(ctx context.Context, toolName string, args map[string]interface{}) (string, error) {
	if e.ToolInvoker == nil {
		return "", fmt.Errorf("native tool invoker unavailable for %q", toolName)
	}
	encoded, err := json.Marshal(args)
	if err != nil {
		return "", fmt.Errorf("marshal args for %q: %w", toolName, err)
	}
	return e.ToolInvoker.InvokeTool(ctx, toolName, string(encoded))
}

func (e *Executor) fnCheckUnreadMail(ctx context.Context, item model.ScheduledItem, sessionID string, args map[string]interface{}) (string, error) {
	if e.ToolInvoker != nil {
		toolArgs := map[string]interface{}{
			"query":       argString(args, "query", "is:unread"),
			"max_results": argInt(args, "max_results", 10),
		}
		return e.invokeNativeTool(ctx, "gmail_check_unread", toolArgs)
	}
	return e.dispatchFallbackPrompt(ctx, item, sessionID, "productivity", "Check unread emails using gmail_check_unread and return only unread messages. If none, return empty.")
}

func (e *Executor) fnCheckCalendar(ctx context.Context, item model.ScheduledItem, sessionID string, args map[string]interface{}) (string, error) {
	if e.ToolInvoker != nil {
		toolArgs := map[string]interface{}{
			"max_results": argInt(args, "max_results", 10),
		}
		return e.invokeNativeTool(ctx, "calendar_list", toolArgs)
	}
	hours := argInt(args, "hours_ahead", 24)
	return e.dispatchFallbackPrompt(ctx, item, sessionID, "productivity", fmt.Sprintf("List upcoming Google Calendar events in the next %d hours.", hours))
}

func (e *Executor) fnCheckTasks(ctx context.Context, item model.ScheduledItem, sessionID string, args map[string]interface{}) (string, error) {
	if e.ToolInvoker != nil {
		toolArgs := map[string]interface{}{
			"show_completed": argBool(args, "include_completed", false),
			"max_results":    argInt(args, "max_results", 20),
		}
		return e.invokeNativeTool(ctx, "tasks_list", toolArgs)
	}
	return e.dispatchFallbackPrompt(ctx, item, sessionID, "productivity", "List pending Google Tasks.")
}

func (e *Executor) fnCheckClassroom(ctx context.Context, item model.ScheduledItem, sessionID string, args map[string]interface{}) (string, error) {
	if e.ToolInvoker != nil {
		if cid := argString(args, "course_id", ""); cid != "" {
			return e.invokeNativeTool(ctx, "classroom_list_assignments", map[string]interface{}{"course_id": cid})
		}
		return e.invokeNativeTool(ctx, "classroom_list_courses", map[string]interface{}{})
	}
	return e.dispatchFallbackPrompt(ctx, item, sessionID, "productivity", "Check Google Classroom courses and recent assignments.")
}

func (e *Executor) fnSendToast(ctx context.Context, state *scriptExecState, args map[string]interface{}) (string, error) {
	title := argString(args, "title", state.item.Name)
	msg := argString(args, "message", state.prevOutput)
	if msg == "" {
		msg = state.item.Description
	}
	playChime := argBool(args, "play_chime", false)
	if e.Notifier != nil && state.item.NotifyMode != model.NotifyNever {
		urgency := notify.Urgency(argString(args, "urgency", string(notify.UrgencyNormal)))
		if _, err := e.Notifier.SendToast(ctx, notify.ToastRequest{
			Title:     title,
			Body:      truncateText(msg, 280),
			Urgency:   urgency,
			PlayChime: playChime,
		}); err != nil {
			return "", err
		}
		state.notified = true
	}
	return msg, nil
}

func (e *Executor) fnRingAlarm(ctx context.Context, state *scriptExecState, args map[string]interface{}) (string, error) {
	label := argString(args, "label", state.item.Name)
	msg := argString(args, "message", state.prevOutput)
	if e.Notifier != nil && state.item.NotifyMode != model.NotifyNever {
		if _, err := e.Notifier.TriggerAlarm(ctx, notify.AlarmAlertRequest{
			AlarmID:      state.item.ID,
			Label:        label,
			Message:      msg,
			SpeakText:    argString(args, "speak_text", ""),
			SoundEnabled: argBool(args, "sound_enabled", true),
			SpeakEnabled: argBool(args, "speak_enabled", false),
		}); err != nil {
			return "", err
		}
		state.notified = true
	}
	return msg, nil
}

func (e *Executor) fnRunAgentPrompt(ctx context.Context, item model.ScheduledItem, sessionID string, args map[string]interface{}) (string, error) {
	prompt := argString(args, "prompt", "")
	if prompt == "" {
		return "", fmt.Errorf("run_agent_prompt requires 'prompt'")
	}
	target := argString(args, "target_agent", firstNonEmpty(item.TargetAgent, "productivity"))
	return e.dispatchFallbackPrompt(ctx, item, sessionID, target, prompt)
}

func (e *Executor) fnSummarizeText(ctx context.Context, state *scriptExecState, args map[string]interface{}) (string, error) {
	text := argString(args, "text", state.prevOutput)
	if strings.TrimSpace(text) == "" {
		return "", nil
	}
	bullets := argInt(args, "max_bullets", 3)
	target := argString(args, "target_agent", firstNonEmpty(state.item.TargetAgent, "productivity"))
	prompt := fmt.Sprintf("Summarize the following in at most %d concise bullet points:\n\n%s", bullets, text)
	return e.dispatchFallbackPrompt(ctx, state.item, state.sessionID, target, prompt)
}

func (e *Executor) dispatchFallbackPrompt(ctx context.Context, item model.ScheduledItem, sessionID, targetAgent, prompt string) (string, error) {
	if e.Dispatcher == nil {
		return "", fmt.Errorf("turn dispatcher unavailable")
	}
	res, err := e.Dispatcher.DispatchTurn(ctx, model.TurnDispatchRequest{
		SessionID:           sessionID,
		ItemID:              item.ID,
		ItemName:            item.Name,
		TargetAgent:         targetAgent,
		Prompt:              prompt,
		AllowedCapabilities: item.AllowedCapabilities,
	})
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(res.Output), nil
}

func executeHTTPRequest(ctx context.Context, args map[string]interface{}) (string, error) {
	targetURL := argString(args, "url", "")
	if targetURL == "" {
		return "", fmt.Errorf("http_request requires 'url'")
	}
	method := strings.ToUpper(argString(args, "method", http.MethodGet))
	bodyStr := argString(args, "body", "")
	timeoutSec := argInt(args, "timeout_seconds", 15)
	if timeoutSec <= 0 || timeoutSec > 60 {
		timeoutSec = 15
	}

	var bodyReader io.Reader
	if bodyStr != "" {
		bodyReader = strings.NewReader(bodyStr)
	}
	req, err := http.NewRequestWithContext(ctx, method, targetURL, bodyReader)
	if err != nil {
		return "", fmt.Errorf("invalid http_request: %w", err)
	}
	client := &http.Client{Timeout: time.Duration(timeoutSec) * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	rawBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	return fmt.Sprintf("HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(rawBody))), nil
}

func executeConditionCheck(state *scriptExecState, args map[string]interface{}) (string, error) {
	input := argString(args, "input", state.prevOutput)
	op := strings.ToLower(argString(args, "operator", "not_empty"))
	val := argString(args, "value", "")

	passed := false
	switch op {
	case "not_empty":
		passed = strings.TrimSpace(input) != ""
	case "empty":
		passed = strings.TrimSpace(input) == ""
	case "contains":
		passed = strings.Contains(strings.ToLower(input), strings.ToLower(val))
	case "not_contains":
		passed = !strings.Contains(strings.ToLower(input), strings.ToLower(val))
	case "equals":
		passed = strings.TrimSpace(input) == strings.TrimSpace(val)
	case "regex":
		re, err := regexp.Compile(val)
		if err != nil {
			return "", fmt.Errorf("invalid regex in condition_check: %w", err)
		}
		passed = re.MatchString(input)
	default:
		return "", fmt.Errorf("unsupported condition_check operator %q", op)
	}

	if !passed {
		onFalse := strings.ToLower(argString(args, "on_false", "stop"))
		switch onFalse {
		case "fail":
			return "", fmt.Errorf("condition_check (%s) evaluated to false", op)
		case "stop":
			state.stopEarly = true
		}
	}
	return input, nil
}

func executeDelay(ctx context.Context, args map[string]interface{}) (string, error) {
	secs := argInt(args, "seconds", 1)
	if secs < 0 {
		secs = 0
	}
	if secs > 300 {
		secs = 300
	}
	timer := time.NewTimer(time.Duration(secs) * time.Second)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return "", ctx.Err()
	case <-timer.C:
		return fmt.Sprintf("delayed %ds", secs), nil
	}
}
