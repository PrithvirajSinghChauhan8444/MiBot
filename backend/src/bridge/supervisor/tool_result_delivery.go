package supervisor

import (
	"errors"
	"fmt"
	"log"
	"strings"
	"unicode/utf8"

	"assistant/src/bridge/protocol"
)

const (
	toolResultErrorTooLargeCode    = "ERR_TOOL_RESULT_TOO_LARGE"
	toolResultFallbackPreviewBytes = 4 * 1024
	toolResultFallbackOutputBytes  = 8 * 1024
	toolResultFailureFieldMaxBytes = 1024
	toolResultFailureIdentMaxBytes = 256
)

// publishToolResult streams a tool result to Python and observers, converting
// oversized frames into a bounded visible error instead of dropping them.
func (s *Supervisor) publishToolResult(handle *TurnHandle, sessionID, turnID string, payload protocol.ToolResultPayload) {
	sendErr := s.sendToolResult(sessionID, turnID, payload)
	if sendErr == nil {
		if handle != nil {
			handle.PushToolResult(payload)
		}
		return
	}

	s.logToolResultFailure(sessionID, turnID, payload, sendErr)
	if errors.Is(sendErr, protocol.ErrPayloadTooLarge) {
		fallback := boundedToolResultFallback(payload, sendErr)
		if fallbackErr := s.sendToolResult(sessionID, turnID, fallback); fallbackErr == nil {
			if handle != nil {
				handle.PushToolResult(fallback)
			}
			return
		} else {
			s.logToolResultFailure(sessionID, turnID, fallback, fallbackErr)
			sendErr = fmt.Errorf("fallback delivery failed after oversized result: %w", fallbackErr)
		}
	}

	s.failTurnForToolResult(handle, turnID, payload, sendErr)
}

func (s *Supervisor) sendToolResult(sessionID, turnID string, res protocol.ToolResultPayload) error {
	if s == nil || s.multiplexer == nil {
		return errors.New("bridge multiplexer is not available")
	}
	frame, err := protocol.NewMasterFrame(sessionID, turnID, protocol.FrameTypeToolResult, res)
	if err != nil {
		return fmt.Errorf("create tool_result frame: %w", err)
	}
	if err := s.multiplexer.SendFrame(frame); err != nil {
		return fmt.Errorf("send tool_result frame: %w", err)
	}
	return nil
}

func boundedToolResultFallback(res protocol.ToolResultPayload, cause error) protocol.ToolResultPayload {
	notice := buildToolResultFallbackNotice(res, cause)
	preview := truncateUTF8Bytes(res.Output, toolResultFallbackPreviewBytes)
	output := notice
	if strings.TrimSpace(preview) != "" {
		output = notice + "\n\n" + preview
	}
	return protocol.ToolResultPayload{
		CallID:       clipUTF8Bytes(res.CallID, toolResultFailureIdentMaxBytes),
		ToolName:     clipUTF8Bytes(res.ToolName, toolResultFailureIdentMaxBytes),
		ExitCode:     1,
		Output:       clipUTF8Bytes(output, toolResultFallbackOutputBytes),
		ArtifactPath: clipUTF8Bytes(res.ArtifactPath, toolResultFailureFieldMaxBytes),
		DurationMs:   res.DurationMs,
		IsError:      true,
	}
}

func buildToolResultFallbackNotice(res protocol.ToolResultPayload, cause error) string {
	reason := "exceeded bridge frame limit"
	if !errors.Is(cause, protocol.ErrPayloadTooLarge) && cause != nil {
		reason = cause.Error()
	}
	notice := fmt.Sprintf(
		"[%s] Tool result for %q (call %s) %s; delivered a bounded error preview.",
		toolResultErrorTooLargeCode,
		clipUTF8Bytes(res.ToolName, toolResultFailureIdentMaxBytes),
		clipUTF8Bytes(res.CallID, toolResultFailureIdentMaxBytes),
		reason,
	)
	if strings.TrimSpace(res.ArtifactPath) != "" {
		notice += " Full artifact: " + clipUTF8Bytes(res.ArtifactPath, toolResultFailureFieldMaxBytes)
	}
	return clipUTF8Bytes(notice, 1024)
}

func (s *Supervisor) logToolResultFailure(sessionID, turnID string, payload protocol.ToolResultPayload, err error) {
	message := fmt.Sprintf(
		"tool_result delivery failed: session=%s turn=%s call_id=%s tool=%s output_bytes=%d err=%v",
		sessionID,
		turnID,
		payload.CallID,
		payload.ToolName,
		len(payload.Output),
		err,
	)
	if s != nil && s.cfg.StderrLogger != nil {
		s.cfg.StderrLogger.Println(message)
		return
	}
	log.Printf("[Supervisor] %s", message)
}

func (s *Supervisor) failTurnForToolResult(handle *TurnHandle, turnID string, payload protocol.ToolResultPayload, err error) {
	failure := fmt.Errorf(
		"failed to deliver tool result for %s (call %s): %w",
		clipUTF8Bytes(payload.ToolName, toolResultFailureIdentMaxBytes),
		clipUTF8Bytes(payload.CallID, toolResultFailureIdentMaxBytes),
		err,
	)
	if handle != nil {
		handle.Fail(failure)
	}
	s.removeTurn(turnID)
}

func clipUTF8Bytes(value string, maxBytes int) string {
	return truncateUTF8Bytes(value, maxBytes)
}

func truncateUTF8Bytes(value string, maxBytes int) string {
	if maxBytes <= 0 {
		return ""
	}
	if len(value) <= maxBytes {
		return value
	}
	cut := maxBytes
	for cut > 0 && !utf8.RuneStart(value[cut]) {
		cut--
	}
	return value[:cut]
}
