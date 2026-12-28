package tasks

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

// TasksListArgs defines input parameters for listing tasks.
type TasksListArgs struct {
	Account    string `json:"account,omitempty"`
	TaskListID string `json:"task_list_id,omitempty"`
	Limit      int    `json:"limit,omitempty"`
}

// TasksCreateArgs defines input parameters for adding a new task.
type TasksCreateArgs struct {
	Account    string `json:"account,omitempty"`
	TaskListID string `json:"task_list_id,omitempty"`
	Title      string `json:"title"`
	Notes      string `json:"notes,omitempty"`
	Due        string `json:"due,omitempty"`
}

// TasksUpdateArgs defines input parameters for updating an existing task.
type TasksUpdateArgs struct {
	Account    string `json:"account,omitempty"`
	TaskListID string `json:"task_list_id,omitempty"`
	TaskID     string `json:"task_id"`
	Title      string `json:"title,omitempty"`
	Notes      string `json:"notes,omitempty"`
	Due        string `json:"due,omitempty"`
	// Completed marks the task done (true) or reopens it (false).
	Completed *bool `json:"completed,omitempty"`
}

// TasksDeleteArgs defines input parameters for deleting an existing task.
type TasksDeleteArgs struct {
	Account    string `json:"account,omitempty"`
	TaskListID string `json:"task_list_id,omitempty"`
	TaskID     string `json:"task_id"`
}

func resolveTaskListID(taskListID string) string {
	trimmed := strings.TrimSpace(taskListID)
	if trimmed == "" || trimmed == "@default" {
		return "@default"
	}
	return url.PathEscape(trimmed)
}

// TaskItem represents a single task entry.
type TaskItem struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Status  string `json:"status"`
	Due     string `json:"due,omitempty"`
	Notes   string `json:"notes,omitempty"`
	Updated string `json:"updated,omitempty"`
}

// ListGoogleTasks lists pending Google Tasks in a task list.
func (s *Service) ListGoogleTasks(ctx context.Context, args TasksListArgs) ([]TaskItem, error) {
	listID := resolveTaskListID(args.TaskListID)

	limit := args.Limit
	if limit <= 0 {
		limit = 10
	} else if limit > 50 {
		limit = 50
	}

	endpoint := fmt.Sprintf("%s/lists/%s/tasks?showCompleted=false&maxResults=%d",
		s.client.TasksBaseURL(), listID, limit)

	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to query Tasks API: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("Tasks API error (%d): %s", resp.StatusCode, string(body))
	}

	var data struct {
		Items []struct {
			ID      string `json:"id"`
			Title   string `json:"title"`
			Status  string `json:"status"`
			Due     string `json:"due"`
			Notes   string `json:"notes"`
			Updated string `json:"updated"`
		} `json:"items"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&data); err != nil {
		return nil, fmt.Errorf("failed to decode Tasks response: %v", err)
	}

	tasks := make([]TaskItem, 0, len(data.Items))
	for _, item := range data.Items {
		tasks = append(tasks, TaskItem{
			ID:      item.ID,
			Title:   item.Title,
			Status:  item.Status,
			Due:     item.Due,
			Notes:   item.Notes,
			Updated: item.Updated,
		})
	}

	return tasks, nil
}

// CreateGoogleTask inserts a new Google Task and returns the API response body.
func (s *Service) CreateGoogleTask(ctx context.Context, args TasksCreateArgs) (string, error) {
	if strings.TrimSpace(args.Title) == "" {
		return "", fmt.Errorf("'title' cannot be empty")
	}

	listID := resolveTaskListID(args.TaskListID)

	payload := map[string]string{
		"title": args.Title,
	}
	if args.Notes != "" {
		payload["notes"] = args.Notes
	}
	if args.Due != "" {
		payload["due"] = args.Due
	}

	bodyBytes, _ := json.Marshal(payload)
	endpoint := fmt.Sprintf("%s/lists/%s/tasks", s.client.TasksBaseURL(), listID)

	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return "", fmt.Errorf("failed to create task: %v", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return "", fmt.Errorf("Tasks API error (%d): %s", resp.StatusCode, string(respBody))
	}

	return string(respBody), nil
}

// UpdateGoogleTask patches an existing task (status, title, notes or due) and
// returns the API response body.
func (s *Service) UpdateGoogleTask(ctx context.Context, args TasksUpdateArgs) (string, error) {
	taskID := strings.TrimSpace(args.TaskID)
	if taskID == "" {
		return "", fmt.Errorf("'task_id' cannot be empty")
	}

	listID := resolveTaskListID(args.TaskListID)

	payload := map[string]interface{}{}
	if args.Completed != nil {
		if *args.Completed {
			payload["status"] = "completed"
		} else {
			payload["status"] = "needsAction"
			// Reopening a task requires clearing its completion timestamp.
			payload["completed"] = nil
		}
	}
	if args.Title != "" {
		payload["title"] = args.Title
	}
	if args.Notes != "" {
		payload["notes"] = args.Notes
	}
	if args.Due != "" {
		payload["due"] = args.Due
	}
	if len(payload) == 0 {
		return "", fmt.Errorf("nothing to update: provide completed, title, notes or due")
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("failed to encode task update: %v", err)
	}
	endpoint := fmt.Sprintf(
		"%s/lists/%s/tasks/%s",
		s.client.TasksBaseURL(),
		listID,
		url.PathEscape(taskID),
	)

	resp, err := s.client.DoAuthorizedRequest(
		ctx,
		args.Account,
		http.MethodPatch,
		endpoint,
		bytes.NewReader(bodyBytes),
	)
	if err != nil {
		return "", fmt.Errorf("failed to update task: %v", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("Tasks API error (%d): %s", resp.StatusCode, string(respBody))
	}
	return string(respBody), nil
}

// DeleteGoogleTask permanently removes a task from a Google Tasks list.
func (s *Service) DeleteGoogleTask(ctx context.Context, args TasksDeleteArgs) (string, error) {
	taskID := strings.TrimSpace(args.TaskID)
	if taskID == "" {
		return "", fmt.Errorf("'task_id' cannot be empty")
	}

	listID := resolveTaskListID(args.TaskListID)
	endpoint := fmt.Sprintf(
		"%s/lists/%s/tasks/%s",
		s.client.TasksBaseURL(),
		listID,
		url.PathEscape(taskID),
	)

	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodDelete, endpoint, nil)
	if err != nil {
		return "", fmt.Errorf("failed to delete task: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent {
		respBody, _ := io.ReadAll(resp.Body)
		return "", fmt.Errorf("Tasks API error (%d): %s", resp.StatusCode, string(respBody))
	}
	return fmt.Sprintf("Task %q successfully deleted.", taskID), nil
}
