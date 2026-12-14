package workspace

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"

	"assistant/src/tools"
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

// CalendarListColorsTool lists available Google Calendar event colors and their IDs/hex values.
type CalendarListColorsTool struct {
	client *GoogleClient
}

func NewCalendarListColorsTool(client *GoogleClient) *CalendarListColorsTool {
	return &CalendarListColorsTool{client: client}
}

func (t *CalendarListColorsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "calendar_list_colors",
		Category:           "workspace",
		Description:        "Lists the available Google Calendar event colors, their color IDs (1-11), friendly names, and hex codes.",
		ParameterSchema:    `{"type":"object","properties":{"account":{"type":"string","description":"Complete email address of the account (e.g. 'user@example.com')"}}}`,
		PromptUsageTip:     "Use calendar_list_colors to inspect valid Google Calendar event color names, IDs, and hex values before calling calendar_set_event_color.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *CalendarListColorsTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args CalendarListColorsArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments for calendar_list_colors: %v", err)), nil
		}
	}

	endpoint := fmt.Sprintf("%s/colors", t.client.calendarBaseURL())
	resp, err := t.client.DoAuthorizedRequest(ctx, args.Account, http.MethodGet, endpoint, nil)
	if err != nil {
		return errorToolResult(fmt.Sprintf("failed to fetch Calendar colors: %v", err)), nil
	}
	defer resp.Body.Close()

	var colorResp struct {
		Event map[string]struct {
			Background string `json:"background"`
			Foreground string `json:"foreground"`
		} `json:"event"`
	}
	if err := decodeJSONResponse(resp, "Calendar", &colorResp); err != nil {
		return errorToolResult(err.Error()), nil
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

	return jsonToolResult(options)
}

// CalendarSetEventColorTool changes the color of one or more Google Calendar events.
type CalendarSetEventColorTool struct {
	client *GoogleClient
}

func NewCalendarSetEventColorTool(client *GoogleClient) *CalendarSetEventColorTool {
	return &CalendarSetEventColorTool{client: client}
}

func (t *CalendarSetEventColorTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "calendar_set_event_color",
		Category:    "workspace",
		Description: "Changes or clears the color of one or more Google Calendar events without modifying other event details.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com')"},
				"calendar_id": {"type": "string", "description": "Calendar ID (default: 'primary')"},
				"event_id": {"type": "string", "description": "Single Google Calendar event ID to recolor"},
				"event_ids": {"type": "array", "items": {"type": "string"}, "description": "Multiple Google Calendar event IDs to recolor in one call"},
				"color": {"type": "string", "description": "Color name ('blue', 'green', 'purple', 'red', 'yellow', 'orange', 'turquoise', 'gray', 'bold_blue', 'bold_green', 'bold_red', or Google names like 'tomato', 'peacock'), color ID ('1'-'11'), or 'default'/'clear' to reset"}
			},
			"required": ["color"]
		}`,
		PromptUsageTip:     "Use calendar_set_event_color to color-code one or more calendar events (e.g. mark deadlines red or study blocks blue) after obtaining event IDs from calendar_list.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *CalendarSetEventColorTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args CalendarSetEventColorArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for calendar_set_event_color: %v", err)), nil
	}

	eventIDs := collectMessageIDs(args.EventID, args.EventIDs)
	if len(eventIDs) == 0 {
		return errorToolResult("either 'event_id' or 'event_ids' is required"), nil
	}

	colorID, clearColor, err := parseCalendarColorStrict(args.Color)
	if err != nil {
		return errorToolResult(err.Error()), nil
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
		return errorToolResult(err.Error()), nil
	}

	type updatedEvent struct {
		ID        string `json:"id"`
		Summary   string `json:"summary,omitempty"`
		ColorID   string `json:"color_id,omitempty"`
		ColorName string `json:"color_name,omitempty"`
	}

	updated := make([]updatedEvent, 0, len(eventIDs))
	for _, id := range eventIDs {
		endpoint := fmt.Sprintf("%s/calendars/%s/events/%s",
			t.client.calendarBaseURL(), url.PathEscape(calendarID), url.PathEscape(id))
		resp, err := t.client.DoAuthorizedRequest(ctx, args.Account, http.MethodPatch, endpoint, bytes.NewReader(bodyBytes))
		if err != nil {
			return errorToolResult(fmt.Sprintf("failed to update color for event %q: %v", id, err)), nil
		}

		var ev struct {
			ID      string `json:"id"`
			Summary string `json:"summary"`
			ColorID string `json:"colorId"`
		}
		decErr := decodeJSONResponse(resp, "Calendar", &ev)
		resp.Body.Close()
		if decErr != nil {
			return errorToolResult(fmt.Sprintf("failed to update color for event %q: %v", id, decErr)), nil
		}

		updated = append(updated, updatedEvent{
			ID:        ev.ID,
			Summary:   ev.Summary,
			ColorID:   ev.ColorID,
			ColorName: calendarColorIDToName[ev.ColorID],
		})
	}

	if len(updated) == 1 {
		return jsonToolResult(updated[0])
	}
	return jsonToolResult(map[string]any{
		"updated_count": len(updated),
		"events":        updated,
	})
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
