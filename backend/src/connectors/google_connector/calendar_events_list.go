package googleconnector

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"
)

type CalendarListArgs struct {
	Account string `json:"account,omitempty"`
	TimeMin string `json:"time_min,omitempty"`
	TimeMax string `json:"time_max,omitempty"`
	Limit   int    `json:"limit,omitempty"`
}

type CalendarEventItem struct {
	ID        string `json:"id"`
	Summary   string `json:"summary"`
	Start     string `json:"start"`
	End       string `json:"end"`
	Location  string `json:"location,omitempty"`
	Status    string `json:"status"`
	ColorID   string `json:"color_id,omitempty"`
	ColorName string `json:"color_name,omitempty"`
}

// ListCalendarEvents lists events in a window (defaults: today .. +7 days, limit 10/50).
// Returns a human-readable string when no events match.
func (gc *GoogleClient) ListCalendarEvents(ctx context.Context, args CalendarListArgs) (any, error) {
	timeMin := args.TimeMin
	if timeMin == "" {
		timeMin = time.Now().Truncate(24 * time.Hour).Format(time.RFC3339)
	}

	timeMax := args.TimeMax
	if timeMax == "" {
		timeMax = time.Now().Add(7 * 24 * time.Hour).Format(time.RFC3339)
	}

	limit := args.Limit
	if limit <= 0 {
		limit = 10
	} else if limit > 50 {
		limit = 50
	}

	endpoint := fmt.Sprintf("%s/calendars/primary/events?timeMin=%s&timeMax=%s&maxResults=%d&singleEvents=true&orderBy=startTime",
		gc.calendarBaseURL(), url.QueryEscape(timeMin), url.QueryEscape(timeMax), limit)

	resp, err := gc.DoAuthorizedRequest(ctx, args.Account, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to query Calendar API: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("Calendar API error (%d): %s", resp.StatusCode, string(body))
	}

	var calResp struct {
		Items []struct {
			ID       string `json:"id"`
			Summary  string `json:"summary"`
			Status   string `json:"status"`
			Location string `json:"location"`
			ColorID  string `json:"colorId"`
			Start    struct {
				DateTime string `json:"dateTime"`
				Date     string `json:"date"`
			} `json:"start"`
			End struct {
				DateTime string `json:"dateTime"`
				Date     string `json:"date"`
			} `json:"end"`
		} `json:"items"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&calResp); err != nil {
		return nil, fmt.Errorf("failed parsing calendar events: %v", err)
	}

	if len(calResp.Items) == 0 {
		return "No calendar events found in the specified time window.", nil
	}

	var eventItems []CalendarEventItem
	for _, item := range calResp.Items {
		startTime := item.Start.DateTime
		if startTime == "" {
			startTime = item.Start.Date
		}
		endTime := item.End.DateTime
		if endTime == "" {
			endTime = item.End.Date
		}

		eventItems = append(eventItems, CalendarEventItem{
			ID:        item.ID,
			Summary:   item.Summary,
			Start:     startTime,
			End:       endTime,
			Location:  item.Location,
			Status:    item.Status,
			ColorID:   item.ColorID,
			ColorName: calendarColorIDToName[item.ColorID],
		})
	}

	return eventItems, nil
}
