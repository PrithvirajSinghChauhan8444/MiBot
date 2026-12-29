package gateway

import (
	"context"
	"errors"
	"strings"

	"assistant/src/models/genai"
)

// ResolveGenAIAPIKey returns the configured Google GenAI API key for live voice sessions.
func (g *Gateway) ResolveGenAIAPIKey() string {
	if g != nil {
		g.mu.RLock()
		service := g.modelService
		g.mu.RUnlock()
		if service != nil {
			return service.ResolveAPIKey()
		}
	}
	return genai.ResolveAPIKey()
}

// RunAssistantTaskText executes a regular assistant turn and returns its final response text.
// It is used by the realtime audio-to-audio model when a spoken request requires assistant tools.
func (g *Gateway) RunAssistantTaskText(ctx context.Context, sessionID, prompt string, channel ClientType) (string, error) {
	if g == nil {
		return "", errors.New("gateway not initialized")
	}
	cleanPrompt := strings.TrimSpace(prompt)
	if cleanPrompt == "" {
		return "", errors.New("assistant task prompt cannot be empty")
	}
	if channel == "" {
		channel = ClientTypeWeb
	}
	req := InboundTurnRequest{
		SessionID: strings.TrimSpace(sessionID),
		Channel:   channel,
		Trigger:   TriggerInteractive,
		Prompt:    cleanPrompt,
	}
	eventCh, _, err := g.SubmitTurn(ctx, req)
	if err != nil {
		return "", err
	}

	var collector ResponseTextCollector
	var turnErr error
	var finalChunk string
	for ev := range eventCh {
		switch ev.Type {
		case EventTurnComplete:
			if strings.TrimSpace(ev.TextDelta) != "" {
				finalChunk = ev.TextDelta
			}
		case EventTurnError:
			msg := strings.TrimSpace(ev.Error)
			if msg == "" {
				msg = "assistant task failed"
			}
			turnErr = errors.New(msg)
		case EventTurnCancelled:
			msg := strings.TrimSpace(ev.StatusMsg)
			if msg == "" {
				msg = "assistant task cancelled"
			}
			turnErr = errors.New(msg)
		}
		collector.Process(ev)
	}
	if turnErr != nil {
		return "", turnErr
	}
	text := collector.Text()
	if text == "" {
		text = strings.TrimSpace(finalChunk)
	}
	if text == "" {
		text = "The task completed successfully."
	}
	return text, nil
}
