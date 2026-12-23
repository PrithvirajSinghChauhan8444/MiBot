package workspacesync

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

const syncedTaskPrefix = "gtask"

// UpdateTaskStatus patches the completion state of a synced Google Task.
// Task IDs are the ones produced by the sync: "gtask:<account>:<google-id>".
func (s *Service) UpdateTaskStatus(ctx context.Context, taskID string, completed bool) error {
	account, googleID, err := parseSyncedTaskID(taskID)
	if err != nil {
		return err
	}
	if !s.accountAuthenticated(account) {
		return fmt.Errorf("account %q is not connected", account)
	}

	payload := map[string]interface{}{"status": "needsAction"}
	if completed {
		payload["status"] = "completed"
	} else {
		// Clearing the completion timestamp is required when reopening a task.
		payload["completed"] = nil
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("encode task update: %w", err)
	}

	endpoint := fmt.Sprintf(
		"%s/lists/@default/tasks/%s",
		strings.TrimRight(s.endpoints.TasksBase, "/"),
		url.PathEscape(googleID),
	)
	resp, err := s.client.DoAuthorizedRequest(
		ctx,
		account,
		http.MethodPatch,
		endpoint,
		bytes.NewReader(body),
	)
	if err != nil {
		return fmt.Errorf("update google task: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		detail, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf(
			"google tasks update failed (%d): %s",
			resp.StatusCode,
			strings.TrimSpace(string(detail)),
		)
	}

	s.markTaskCompleted(taskID, completed)
	return nil
}

func parseSyncedTaskID(raw string) (account, googleID string, err error) {
	parts := strings.SplitN(strings.TrimSpace(raw), ":", 3)
	if len(parts) != 3 || parts[0] != syncedTaskPrefix || parts[1] == "" || parts[2] == "" {
		return "", "", fmt.Errorf("invalid synced task id %q", raw)
	}
	return parts[1], parts[2], nil
}

func (s *Service) accountAuthenticated(email string) bool {
	for _, account := range s.client.ListAuthenticatedAccounts() {
		if strings.EqualFold(account.Email, email) {
			return true
		}
	}
	return false
}

// Keeps the cached snapshot truthful so the UI can re-read it after an update.
func (s *Service) markTaskCompleted(taskID string, completed bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.lastSync == nil {
		return
	}
	for idx := range s.lastSync.Tasks {
		if s.lastSync.Tasks[idx].ID == taskID {
			s.lastSync.Tasks[idx].Completed = completed
			return
		}
	}
}
