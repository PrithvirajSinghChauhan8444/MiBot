package calendar

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// CalendarCreateEventArgs defines input parameters for creating a Google Calendar event.
type CalendarCreateEventArgs struct {
	Account       string  `json:"account,omitempty"`
	Summary       string  `json:"summary"`
	StartTime     string  `json:"start_time"`
	DurationHours float64 `json:"duration_hours,omitempty"`
	Description   string  `json:"description,omitempty"`
	Color         string  `json:"color,omitempty"`
}

// CalendarEditEventArgs defines input parameters for editing an existing event.
type CalendarEditEventArgs struct {
	Account       string   `json:"account,omitempty"`
	EventID       string   `json:"event_id"`
	Summary       *string  `json:"summary,omitempty"`
	StartTime     *string  `json:"start_time,omitempty"`
	DurationHours *float64 `json:"duration_hours,omitempty"`
	Description   *string  `json:"description,omitempty"`
	Color         *string  `json:"color,omitempty"`
}

// CalendarDeleteEventArgs defines input parameters for deleting an event.
type CalendarDeleteEventArgs struct {
	Account string `json:"account,omitempty"`
	EventID string `json:"event_id"`
}

// calendarColorMap maps friendly color names to Google Calendar colorId strings.
var calendarColorMap = map[string]string{
	"blue":       "1",
	"green":      "2",
	"purple":     "3",
	"red":        "4",
	"yellow":     "5",
	"orange":     "6",
	"turquoise":  "7",
	"gray":       "8",
	"bold_blue":  "9",
	"bold_green": "10",
	"bold_red":   "11",
}

func resolveCalendarColorID(color string) string {
	cleaned := strings.ToLower(strings.TrimSpace(color))
	if id, ok := calendarColorMap[cleaned]; ok {
		return id
	}
	if len(cleaned) > 0 && cleaned[0] >= '1' && cleaned[0] <= '9' {
		return cleaned
	}
	return "6" // default orange
}

func parseEventTimestamps(startTimeISO string, durationHours float64) (string, string, error) {
	if durationHours <= 0 {
		durationHours = 1.0
	}

	start, err := time.Parse(time.RFC3339, startTimeISO)
	if err != nil {
		start, err = time.Parse("2006-01-02T15:04:05", startTimeISO)
		if err != nil {
			start, err = time.Parse("2006-01-02T15:04", startTimeISO)
			if err != nil {
				return "", "", fmt.Errorf("invalid ISO/RFC3339 start_time format: %w", err)
			}
		}
	}

	durationNano := time.Duration(durationHours * float64(time.Hour))
	end := start.Add(durationNano)

	return start.Format(time.RFC3339), end.Format(time.RFC3339), nil
}

// CreateCalendarEvent creates a calendar event and returns a JSON summary string.
func (s *Service) CreateCalendarEvent(ctx context.Context, args CalendarCreateEventArgs) (string, error) {
	if strings.TrimSpace(args.Summary) == "" {
		return "", fmt.Errorf("'summary' cannot be empty")
	}

	startRFC, endRFC, err := parseEventTimestamps(args.StartTime, args.DurationHours)
	if err != nil {
		return "", err
	}

	description := strings.TrimSpace(args.Description)
	if !strings.Contains(strings.ToLower(description), "ai assistant") {
		if description != "" {
			description += "\n\nThis event was scheduled by the AI assistant."
		} else {
			description = "This event was scheduled by the AI assistant."
		}
	}

	eventPayload := map[string]any{
		"summary":     args.Summary,
		"description": description,
		"start":       map[string]string{"dateTime": startRFC},
		"end":         map[string]string{"dateTime": endRFC},
	}
	if args.Color != "" {
		eventPayload["colorId"] = resolveCalendarColorID(args.Color)
	}

	bodyBytes, _ := json.Marshal(eventPayload)
	endpoint := s.client.CalendarBaseURL() + "/calendars/primary/events"

	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return "", fmt.Errorf("failed to create event: %v", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return "", fmt.Errorf("Calendar API error (%d): %s", resp.StatusCode, string(respBody))
	}

	var created struct {
		ID       string `json:"id"`
		Summary  string `json:"summary"`
		HTMLLink string `json:"htmlLink"`
		Start    struct {
			DateTime string `json:"dateTime"`
		} `json:"start"`
		End struct {
			DateTime string `json:"dateTime"`
		} `json:"end"`
	}
	_ = json.Unmarshal(respBody, &created)

	resultJSON, _ := json.MarshalIndent(map[string]any{
		"status":    "created",
		"id":        created.ID,
		"summary":   created.Summary,
		"start":     created.Start.DateTime,
		"end":       created.End.DateTime,
		"html_link": created.HTMLLink,
	}, "", "  ")

	return string(resultJSON), nil
}

// EditCalendarEvent patches an existing event and returns the API response body.
func (s *Service) EditCalendarEvent(ctx context.Context, args CalendarEditEventArgs) (string, error) {
	if strings.TrimSpace(args.EventID) == "" {
		return "", fmt.Errorf("'event_id' cannot be empty")
	}

	patchPayload := make(map[string]any)
	if args.Summary != nil {
		patchPayload["summary"] = *args.Summary
	}
	if args.Description != nil {
		patchPayload["description"] = *args.Description
	}
	if args.Color != nil {
		patchPayload["colorId"] = resolveCalendarColorID(*args.Color)
	}

	if args.StartTime != nil {
		duration := 1.0
		if args.DurationHours != nil {
			duration = *args.DurationHours
		}
		startRFC, endRFC, err := parseEventTimestamps(*args.StartTime, duration)
		if err != nil {
			return "", err
		}
		patchPayload["start"] = map[string]string{"dateTime": startRFC}
		patchPayload["end"] = map[string]string{"dateTime": endRFC}
	}

	if len(patchPayload) == 0 {
		return "", fmt.Errorf("no fields provided to edit")
	}

	bodyBytes, _ := json.Marshal(patchPayload)
	endpoint := fmt.Sprintf("https://www.googleapis.com/calendar/v3/calendars/primary/events/%s", args.EventID)

	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodPatch, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return "", fmt.Errorf("failed to edit event: %v", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("Calendar API patch error (%d): %s", resp.StatusCode, string(respBody))
	}

	return string(respBody), nil
}

// DeleteCalendarEvent deletes an event by ID.
func (s *Service) DeleteCalendarEvent(ctx context.Context, args CalendarDeleteEventArgs) (string, error) {
	if strings.TrimSpace(args.EventID) == "" {
		return "", fmt.Errorf("'event_id' cannot be empty")
	}

	endpoint := fmt.Sprintf("%s/calendars/primary/events/%s", s.client.CalendarBaseURL(), args.EventID)
	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodDelete, endpoint, nil)
	if err != nil {
		return "", fmt.Errorf("failed to delete event: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent {
		body, _ := io.ReadAll(resp.Body)
		return "", fmt.Errorf("Calendar API delete error (%d): %s", resp.StatusCode, string(body))
	}

	return fmt.Sprintf("Event %q successfully deleted.", args.EventID), nil
}
