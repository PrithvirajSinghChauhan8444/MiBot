package scripts

import (
	"context"
	"fmt"
	"strings"

	"assistant/src/notify"
	"assistant/src/scheduler/model"
)

// Executor runs composable function scripts and multi-step smart routines.
type Executor struct {
	Notifier       model.AlertNotifier
	Dispatcher     model.TurnDispatcher
	ToolInvoker    model.ToolInvoker
	NotifyFn       func(ctx context.Context, item model.ScheduledItem, title, body string, playChime bool, execErr error) bool
	ShouldNotifyFn func(item model.ScheduledItem, output string, execErr error) bool
}

// Run executes all steps in item.Steps sequentially with shared state and template interpolation.
func (e *Executor) Run(
	ctx context.Context,
	item model.ScheduledItem,
	sessionID string,
	eventName string,
	payload map[string]string,
) (string, bool, error) {
	state := newScriptExecState(item, sessionID, eventName, payload)
	for idx, step := range item.Steps {
		if ctx.Err() != nil {
			return strings.TrimSpace(strings.Join(state.outputs, "\n")), state.notified, ctx.Err()
		}
		if err := e.executeStep(ctx, state, step, idx); err != nil {
			if e.NotifyFn != nil {
				_ = e.NotifyFn(ctx, item, item.Name+" Error", err.Error(), false, err)
			}
			return strings.TrimSpace(strings.Join(state.outputs, "\n")), state.notified, err
		}
		if state.stopEarly {
			break
		}
	}

	if len(state.outputs) == 0 && state.prevOutput != "" {
		state.outputs = append(state.outputs, state.prevOutput)
	}
	return strings.TrimSpace(strings.Join(state.outputs, "\n")), state.notified, nil
}

func (e *Executor) executeStep(
	ctx context.Context,
	state *scriptExecState,
	step model.RoutineStep,
	idx int,
) error {
	stepType := strings.ToLower(strings.TrimSpace(step.Type))
	var out string
	var err error

	switch stepType {
	case "function":
		out, err = e.executeFunctionStep(ctx, state, step, idx)
	case "prompt":
		prompt := state.render(firstNonEmpty(step.Prompt, state.item.Prompt))
		if prompt == "" {
			err = fmt.Errorf("step %d (%s): prompt cannot be empty", idx+1, step.Title)
		} else {
			target := firstNonEmpty(step.TargetAgent, state.item.TargetAgent)
			out, err = e.dispatchFallbackPrompt(ctx, state.item, state.sessionID, target, prompt)
		}
	case "toast":
		body := state.render(firstNonEmpty(step.Message, state.prevOutput, state.item.Description, step.Title))
		title := state.render(firstNonEmpty(step.Title, state.item.Name))
		if e.NotifyFn != nil && e.NotifyFn(ctx, state.item, title, body, step.PlayChime, nil) {
			state.notified = true
		}
		return nil
	case "alarm":
		should := e.ShouldNotifyFn == nil || e.ShouldNotifyFn(state.item, state.prevOutput, nil)
		if e.Notifier != nil && should {
			body := state.render(firstNonEmpty(step.Message, state.prevOutput, state.item.Description, step.Title))
			_, alarmErr := e.Notifier.TriggerAlarm(ctx, notify.AlarmAlertRequest{
				AlarmID:      state.item.ID,
				Label:        state.render(firstNonEmpty(step.Title, state.item.Name)),
				Message:      body,
				SoundEnabled: true,
				SpeakEnabled: step.Speak,
			})
			if alarmErr != nil {
				return handleStepError(step, alarmErr)
			}
			state.notified = true
		}
		return nil
	default:
		err = fmt.Errorf("step %d: unsupported step type %q", idx+1, step.Type)
	}

	if err != nil {
		return handleStepError(step, err)
	}
	state.recordStepOutput(step, out)
	return nil
}

func handleStepError(step model.RoutineStep, err error) error {
	switch strings.ToLower(strings.TrimSpace(step.OnError)) {
	case "continue", "stop":
		return nil
	default:
		return err
	}
}

func (e *Executor) executeFunctionStep(
	ctx context.Context,
	state *scriptExecState,
	step model.RoutineStep,
	idx int,
) (string, error) {
	fnName := strings.ToLower(strings.TrimSpace(step.Function))
	args := state.renderArgs(step.Args)

	switch fnName {
	case "check_unread_mail":
		return e.fnCheckUnreadMail(ctx, state.item, state.sessionID, args)
	case "check_calendar_events":
		return e.fnCheckCalendar(ctx, state.item, state.sessionID, args)
	case "check_tasks":
		return e.fnCheckTasks(ctx, state.item, state.sessionID, args)
	case "check_classroom":
		return e.fnCheckClassroom(ctx, state.item, state.sessionID, args)
	case "send_toast":
		return e.fnSendToast(ctx, state, args)
	case "ring_alarm":
		return e.fnRingAlarm(ctx, state, args)
	case "run_agent_prompt":
		return e.fnRunAgentPrompt(ctx, state.item, state.sessionID, args)
	case "summarize_text":
		return e.fnSummarizeText(ctx, state, args)
	case "run_command":
		return e.invokeNativeTool(ctx, "sys_exec", args)
	case "read_file":
		return e.invokeNativeTool(ctx, "fs_read", args)
	case "write_file":
		return e.invokeNativeTool(ctx, "fs_write", args)
	case "http_request":
		return executeHTTPRequest(ctx, args)
	case "condition_check":
		return executeConditionCheck(state, args)
	case "set_variable":
		name := argString(args, "name", "")
		if name == "" {
			return "", fmt.Errorf("step %d (set_variable): 'name' is required", idx+1)
		}
		val := argString(args, "value", "")
		state.vars[name] = val
		return val, nil
	case "format_message":
		return argString(args, "template", ""), nil
	case "delay":
		return executeDelay(ctx, args)
	default:
		return "", fmt.Errorf("step %d: unknown function %q", idx+1, step.Function)
	}
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func truncateText(text string, maxLen int) string {
	trimmed := strings.TrimSpace(text)
	if maxLen <= 0 || len(trimmed) <= maxLen {
		return trimmed
	}
	if maxLen <= 3 {
		return trimmed[:maxLen]
	}
	return trimmed[:maxLen-3] + "..."
}
