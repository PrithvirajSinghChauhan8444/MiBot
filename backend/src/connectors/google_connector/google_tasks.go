package googleconnector

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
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
func (gc *GoogleClient) ListGoogleTasks(ctx context.Context, args TasksListArgs) ([]TaskItem, error) {
	listID := args.TaskListID
	if listID == "" {
		listID = "@default"
	}

	limit := args.Limit
	if limit <= 0 {
		limit = 10
	} else if limit > 50 {
		limit = 50
	}

	endpoint := fmt.Sprintf("https://tasks.googleapis.com/tasks/v1/lists/%s/tasks?showCompleted=false&maxResults=%d",
		listID, limit)

	resp, err := gc.DoAuthorizedRequest(ctx, args.Account, http.MethodGet, endpoint, nil)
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
func (gc *GoogleClient) CreateGoogleTask(ctx context.Context, args TasksCreateArgs) (string, error) {
	if strings.TrimSpace(args.Title) == "" {
		return "", fmt.Errorf("'title' cannot be empty")
	}

	listID := args.TaskListID
	if listID == "" {
		listID = "@default"
	}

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
	endpoint := fmt.Sprintf("https://tasks.googleapis.com/tasks/v1/lists/%s/tasks", listID)

	resp, err := gc.DoAuthorizedRequest(ctx, args.Account, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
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
