package calendar

import (
	"assistant/src/connectors/google_connector/internal/shared"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
)

// calendarColorIDToName maps Google Calendar event colorId ("1".."11") to friendly names.
var calendarColorIDToName = map[string]string{
	"1":  "blue (lavender)",
	"2":  "green (sage)",
	"3":  "purple (grape)",
	"4":  "red (flamingo)",
	"5":  "yellow (banana)",
	"6":  "orange (tangerine)",
	"7":  "turquoise (peacock)",
	"8":  "gray (graphite)",
	"9":  "bold_blue (blueberry)",
	"10": "bold_green (basil)",
	"11": "bold_red (tomato)",
}

var calendarColorAliases = map[string]string{
	"lavender":   "1",
	"sage":       "2",
	"grape":      "3",
	"flamingo":   "4",
	"banana":     "5",
	"tangerine":  "6",
	"peacock":    "7",
	"graphite":   "8",
	"blueberry":  "9",
	"basil":      "10",
	"tomato":     "11",
	"grey":       "8",
	"bold blue":  "9",
	"bold green": "10",
	"bold red":   "11",
}

// CalendarListColorsArgs defines input parameters for calendar_list_colors.
type CalendarListColorsArgs struct {
	Account string `json:"account,omitempty"`
}

// CalendarColorOption describes an available Google Calendar event color.
type CalendarColorOption struct {
	ColorID    string `json:"color_id"`
	Name       string `json:"name,omitempty"`
	Background string `json:"background"`
	Foreground string `json:"foreground"`
}

// CalendarSetEventColorArgs defines input parameters for calendar_set_event_color.
type CalendarSetEventColorArgs struct {
	Account    string   `json:"account,omitempty"`
	CalendarID string   `json:"calendar_id,omitempty"`
	EventID    string   `json:"event_id,omitempty"`
	EventIDs   []string `json:"event_ids,omitempty"`
	Color      string   `json:"color"`
}

type calendarUpdatedEvent struct {
	ID        string `json:"id"`
	Summary   string `json:"summary,omitempty"`
	ColorID   string `json:"color_id,omitempty"`
	ColorName string `json:"color_name,omitempty"`
}

// ListCalendarColors returns available event colors sorted by color ID.
func (s *Service) ListCalendarColors(ctx context.Context, args CalendarListColorsArgs) ([]CalendarColorOption, error) {
	endpoint := fmt.Sprintf("%s/colors", s.client.CalendarBaseURL())
	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch Calendar colors: %v", err)
	}
	defer resp.Body.Close()

	var colorResp struct {
		Event map[string]struct {
			Background string `json:"background"`
			Foreground string `json:"foreground"`
		} `json:"event"`
	}
	if err := shared.DecodeJSONResponse(resp, "Calendar", &colorResp); err != nil {
		return nil, err
	}

	options := make([]CalendarColorOption, 0, len(colorResp.Event))
	for id, swatch := range colorResp.Event {
		options = append(options, CalendarColorOption{
			ColorID:    id,
			Name:       calendarColorIDToName[id],
			Background: swatch.Background,
			Foreground: swatch.Foreground,
		})
	}
	sort.Slice(options, func(i, j int) bool {
		ni, erri := strconv.Atoi(options[i].ColorID)
		nj, errj := strconv.Atoi(options[j].ColorID)
		if erri == nil && errj == nil {
			return ni < nj
		}
		return options[i].ColorID < options[j].ColorID
	})

	return options, nil
}

// SetCalendarEventColor recolors one or more events (or clears color with 'default').
func (s *Service) SetCalendarEventColor(ctx context.Context, args CalendarSetEventColorArgs) (any, error) {
	eventIDs := shared.CollectUniqueIDs(args.EventID, args.EventIDs)
	if len(eventIDs) == 0 {
		return nil, fmt.Errorf("either 'event_id' or 'event_ids' is required")
	}

	colorID, clearColor, err := parseCalendarColorStrict(args.Color)
	if err != nil {
		return nil, err
	}

	calendarID := strings.TrimSpace(args.CalendarID)
	if calendarID == "" {
		calendarID = "primary"
	}

	var patchValue any = colorID
	if clearColor {
		patchValue = nil
	}
	bodyBytes, err := json.Marshal(map[string]any{"colorId": patchValue})
	if err != nil {
		return nil, err
	}

	updated := make([]calendarUpdatedEvent, 0, len(eventIDs))
	for _, id := range eventIDs {
		endpoint := fmt.Sprintf("%s/calendars/%s/events/%s",
			s.client.CalendarBaseURL(), url.PathEscape(calendarID), url.PathEscape(id))
		resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodPatch, endpoint, bytes.NewReader(bodyBytes))
		if err != nil {
			return nil, fmt.Errorf("failed to update color for event %q: %v", id, err)
		}

		var ev struct {
			ID      string `json:"id"`
			Summary string `json:"summary"`
			ColorID string `json:"colorId"`
		}
		decErr := shared.DecodeJSONResponse(resp, "Calendar", &ev)
		resp.Body.Close()
		if decErr != nil {
			return nil, fmt.Errorf("failed to update color for event %q: %v", id, decErr)
		}

		updated = append(updated, calendarUpdatedEvent{
			ID:        ev.ID,
			Summary:   ev.Summary,
			ColorID:   ev.ColorID,
			ColorName: calendarColorIDToName[ev.ColorID],
		})
	}

	if len(updated) == 1 {
		return updated[0], nil
	}
	return map[string]any{
		"updated_count": len(updated),
		"events":        updated,
	}, nil
}

func parseCalendarColorStrict(raw string) (colorID string, clear bool, err error) {
	cleaned := strings.ToLower(strings.TrimSpace(raw))
	if cleaned == "" {
		return "", false, fmt.Errorf("'color' is required")
	}
	if cleaned == "default" || cleaned == "clear" || cleaned == "none" {
		return "", true, nil
	}
	if id, ok := calendarColorMap[cleaned]; ok {
		return id, false, nil
	}
	if id, ok := calendarColorAliases[cleaned]; ok {
		return id, false, nil
	}
	if _, ok := calendarColorIDToName[cleaned]; ok {
		return cleaned, false, nil
	}
	return "", false, fmt.Errorf("unknown calendar color %q; valid colors: blue, green, purple, red, yellow, orange, turquoise, gray, bold_blue, bold_green, bold_red (or IDs '1'-'11', or 'default')", raw)
}
