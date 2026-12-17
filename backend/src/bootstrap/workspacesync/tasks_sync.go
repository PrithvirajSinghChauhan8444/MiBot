package workspacesync

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"assistant/src/adapters/web"
	"assistant/src/connectors/google_connector"
)

func (s *Service) fetchGoogleTasks(ctx context.Context, acct googleconnector.AuthenticatedAccount) ([]web.SyncedTaskItem, error) {
	endpoint := fmt.Sprintf(
		"%s/lists/@default/tasks?showCompleted=false&maxResults=50",
		strings.TrimRight(s.endpoints.TasksBase, "/"),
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
		Items []struct {
			ID     string `json:"id"`
			Title  string `json:"title"`
			Status string `json:"status"`
			Due    string `json:"due"`
			Notes  string `json:"notes"`
		} `json:"items"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return nil, fmt.Errorf("decode response: %w", err)
	}

	now := s.nowFn()
	tasks := make([]web.SyncedTaskItem, 0, len(payload.Items))
	for _, item := range payload.Items {
		title := strings.TrimSpace(item.Title)
		if title == "" {
			continue
		}
		tasks = append(tasks, web.SyncedTaskItem{
			ID:        fmt.Sprintf("gtask:%s:%s", acct.Email, item.ID),
			Account:   acct.Email,
			Title:     title,
			Due:       item.Due,
			DueLabel:  formatTaskDueLabel(now, item.Due),
			Notes:     strings.TrimSpace(item.Notes),
			ListName:  fmt.Sprintf("Tasks (%s)", acct.Alias),
			Completed: strings.EqualFold(item.Status, "completed"),
			Source:    "google_tasks",
		})
	}
	return tasks, nil
}

func formatTaskDueLabel(now time.Time, rawDue string) string {
	if strings.TrimSpace(rawDue) == "" {
		return "No due date"
	}
	parsed, err := time.Parse(time.RFC3339, rawDue)
	if err != nil {
		return rawDue
	}
	return formatRelativeDayLabel(now, parsed.In(now.Location()))
}
