package workspacesync

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"assistant/src/adapters/web"
	"assistant/src/connectors/google_connector"
)

func (s *Service) fetchCalendarEvents(ctx context.Context, acct googleconnector.AuthenticatedAccount) ([]web.SyncedCalendarEvent, error) {
	now := s.nowFn()
	timeMin := now.Add(-7 * 24 * time.Hour).Truncate(24 * time.Hour).Format(time.RFC3339)
	timeMax := now.Add(30 * 24 * time.Hour).Format(time.RFC3339)
	endpoint := fmt.Sprintf(
		"%s/calendars/primary/events?timeMin=%s&timeMax=%s&maxResults=50&singleEvents=true&orderBy=startTime",
		strings.TrimRight(s.endpoints.CalendarBase, "/"),
		url.QueryEscape(timeMin),
		url.QueryEscape(timeMax),
	)

	resp, err := s.client.DoAuthorizedRequest(ctx, acct.Email, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return nil, fmt.Errorf("status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var payload struct {
		Summary string `json:"summary"`
		Items   []struct {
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
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return nil, fmt.Errorf("decode response: %w", err)
	}

	calName := strings.TrimSpace(payload.Summary)
	if calName == "" || calName == acct.Email {
		calName = fmt.Sprintf("Google (%s)", acct.Alias)
	}

	events := make([]web.SyncedCalendarEvent, 0, len(payload.Items))
	for _, item := range payload.Items {
		if item.Status == "cancelled" {
			continue
		}
		startRaw := firstNonEmpty(item.Start.DateTime, item.Start.Date)
		endRaw := firstNonEmpty(item.End.DateTime, item.End.Date)
		dayLabel, timeRange := formatCalendarWindow(now, item.Start.DateTime, item.End.DateTime, item.Start.Date)
		title := strings.TrimSpace(item.Summary)
		if title == "" {
			title = "(No title)"
		}
		events = append(events, web.SyncedCalendarEvent{
			ID:           fmt.Sprintf("gcal:%s:%s", acct.Email, item.ID),
			Account:      acct.Email,
			CalendarName: calName,
			Title:        title,
			Start:        startRaw,
			End:          endRaw,
			DayLabel:     dayLabel,
			TimeRange:    timeRange,
			Location:     strings.TrimSpace(item.Location),
			Color:        mapGoogleColorID(item.ColorID),
			Source:       "google_calendar",
		})
	}
	return events, nil
}

func formatCalendarWindow(now time.Time, startDT, endDT, allDayDate string) (string, string) {
	if startDT != "" {
		start, err := time.Parse(time.RFC3339, startDT)
		if err == nil {
			localStart := start.In(now.Location())
			dayLabel := formatRelativeDayLabel(now, localStart)
			startLabel := localStart.Format("03:04 PM")
			if endDT != "" {
				if end, err := time.Parse(time.RFC3339, endDT); err == nil {
					return dayLabel, startLabel + " – " + end.In(now.Location()).Format("03:04 PM")
				}
			}
			return dayLabel, startLabel
		}
	}
	if allDayDate != "" {
		if d, err := time.ParseInLocation("2006-01-02", allDayDate, now.Location()); err == nil {
			return formatRelativeDayLabel(now, d), "All day"
		}
		return allDayDate, "All day"
	}
	return "Scheduled", "All day"
}

func formatRelativeDayLabel(now, target time.Time) string {
	nY, nM, nD := now.Date()
	tY, tM, tD := target.Date()
	if nY == tY && nM == tM && nD == tD {
		return "Today"
	}
	tmr := now.AddDate(0, 0, 1)
	if tmr.Year() == tY && tmr.Month() == tM && tmr.Day() == tD {
		return "Tomorrow"
	}
	return target.Format("Mon, Jan 2")
}

func mapGoogleColorID(colorID string) string {
	switch strings.TrimSpace(colorID) {
	case "2", "10":
		return "green"
	case "3":
		return "purple"
	case "5", "6":
		return "orange"
	case "4", "11":
		return "red"
	default:
		return "blue"
	}
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}
