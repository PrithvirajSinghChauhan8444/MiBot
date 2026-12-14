package bootstrap

import (
	"context"
	"errors"
	"strings"
	"time"

	"assistant/src/gateway"
	"assistant/src/scheduler"
	"assistant/src/signals"
)

type signalGatewayAdapter struct {
	gw          *gateway.Gateway
	sched       *scheduler.SchedulerDaemon
	mailEnabled bool
}

func newSignalGatewayAdapter(gw *gateway.Gateway, sched *scheduler.SchedulerDaemon, mailEnabled bool) *signalGatewayAdapter {
	return &signalGatewayAdapter{
		gw:          gw,
		sched:       sched,
		mailEnabled: mailEnabled,
	}
}

func (a *signalGatewayAdapter) InspectState(_ context.Context) signals.AssistantState {
	st := signals.AssistantState{
		MailWatcherRunning: a.mailEnabled,
	}
	if a.gw != nil {
		st.ActiveSessionID = a.gw.GetActiveSession()
	}
	if a.sched != nil {
		st.SchedulerRunning = a.sched.Running()
	}
	return st
}

func (a *signalGatewayAdapter) AssignTask(ctx context.Context, req signals.TaskAssignmentRequest) (signals.TaskAssignmentResult, error) {
	if a.gw == nil {
		return signals.TaskAssignmentResult{}, errors.New("gateway is not initialized")
	}

	turnCtx, cancel := context.WithTimeout(ctx, 4*time.Minute)
	defer cancel()

	inbound := gateway.InboundTurnRequest{
		SessionID:   req.SessionID,
		UserID:      "signal:system",
		Channel:     gateway.ClientTypeInternal,
		Trigger:     gateway.TriggerAutonomous,
		TargetAgent: req.TargetAgent,
		Prompt:      req.Prompt,
	}

	eventCh, normalized, err := a.gw.SubmitTurn(turnCtx, inbound)
	if err != nil {
		return signals.TaskAssignmentResult{}, err
	}

	var answer strings.Builder
	var finalChunk string
	var turnErr error

	for ev := range eventCh {
		switch ev.Type {
		case gateway.EventTokenChunk:
			answer.WriteString(ev.TextDelta)
		case gateway.EventTurnComplete:
			if ev.TextDelta != "" {
				finalChunk = ev.TextDelta
			}
		case gateway.EventTurnError:
			if ev.Error != "" {
				turnErr = errors.New(ev.Error)
			}
		}
	}

	if turnErr != nil {
		return signals.TaskAssignmentResult{SessionID: normalized.SessionID}, turnErr
	}

	output := strings.TrimSpace(answer.String())
	if output == "" {
		output = strings.TrimSpace(finalChunk)
	}
	return signals.TaskAssignmentResult{
		SessionID: normalized.SessionID,
		Output:    output,
	}, nil
}
