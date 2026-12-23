package web

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

// SyncedCalendarEvent represents a calendar event synced from a connected external account.
type SyncedCalendarEvent struct {
	ID           string `json:"id"`
	Account      string `json:"account"`
	CalendarName string `json:"calendar_name"`
	Title        string `json:"title"`
	Start        string `json:"start"`
	End          string `json:"end"`
	DayLabel     string `json:"day_label"`
	TimeRange    string `json:"time_range"`
	Location     string `json:"location,omitempty"`
	Color        string `json:"color"`
	Source       string `json:"source"`
}

// SyncedTaskItem represents a task synced from a connected external task service.
type SyncedTaskItem struct {
	ID        string `json:"id"`
	Account   string `json:"account"`
	Title     string `json:"title"`
	Due       string `json:"due,omitempty"`
	DueLabel  string `json:"due_label"`
	Notes     string `json:"notes,omitempty"`
	ListName  string `json:"list_name"`
	Completed bool   `json:"completed"`
	Source    string `json:"source"`
}

// SyncedAssignmentItem represents coursework synced from Google Classroom.
type SyncedAssignmentItem struct {
	ID         string  `json:"id"`
	Account    string  `json:"account"`
	CourseName string  `json:"course_name"`
	Title      string  `json:"title"`
	DueLabel   string  `json:"due_label"`
	Status     string  `json:"status"`
	Points     float64 `json:"points,omitempty"`
}

// SyncedEmailSummary represents a recent email header synced from a connected inbox.
type SyncedEmailSummary struct {
	ID      string `json:"id"`
	Account string `json:"account"`
	From    string `json:"from"`
	Subject string `json:"subject"`
	Snippet string `json:"snippet"`
	Date    string `json:"date"`
	Unread  bool   `json:"unread"`
}

// AccountSyncResult reports per-account sync health across Calendar, Tasks, Mail, and Classroom.
type AccountSyncResult struct {
	Account     string   `json:"account"`
	Email       string   `json:"email"`
	Alias       string   `json:"alias"`
	CalendarOK  bool     `json:"calendar_ok"`
	TasksOK     bool     `json:"tasks_ok"`
	MailOK      bool     `json:"mail_ok"`
	ClassroomOK bool     `json:"classroom_ok"`
	Errors      []string `json:"errors"`
}

// WorkspaceSyncSnapshot holds the unified external workspace state across all connected accounts.
type WorkspaceSyncSnapshot struct {
	SyncedAt    time.Time              `json:"synced_at"`
	Accounts    []AccountSyncResult    `json:"accounts"`
	Events      []SyncedCalendarEvent  `json:"events"`
	Tasks       []SyncedTaskItem       `json:"tasks"`
	Assignments []SyncedAssignmentItem `json:"assignments"`
	Emails      []SyncedEmailSummary   `json:"emails"`
}

// WorkspaceSyncService synchronizes Calendar, Tasks, Mail, and Classroom across connected accounts.
type WorkspaceSyncService interface {
	GetLastSync(ctx context.Context) (*WorkspaceSyncSnapshot, error)
	SyncWorkspace(ctx context.Context) (*WorkspaceSyncSnapshot, error)
	UpdateTaskStatus(ctx context.Context, taskID string, completed bool) error
}

// SetWorkspaceSyncService attaches an external workspace sync service to the web adapter.
func (a *WebAdapter) SetWorkspaceSyncService(svc WorkspaceSyncService) {
	a.workspaceSyncSvc = svc
}

// GET/POST /api/workspace/sync - Inspect or refresh synced Calendar, Tasks, Mail, and Classroom state.
func (a *WebAdapter) handleWorkspaceSync(w http.ResponseWriter, r *http.Request) {
	if a.workspaceSyncSvc == nil {
		http.Error(w, "workspace sync service not configured", http.StatusServiceUnavailable)
		return
	}

	switch r.Method {
	case http.MethodGet:
		snap, err := a.workspaceSyncSvc.GetLastSync(r.Context())
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusOK, snap)
	case http.MethodPost:
		snap, err := a.workspaceSyncSvc.SyncWorkspace(r.Context())
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusOK, snap)
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// PATCH /api/workspace/tasks - Change the completion status of a synced Google Task.
func (a *WebAdapter) handleWorkspaceTaskStatus(w http.ResponseWriter, r *http.Request) {
	if a.workspaceSyncSvc == nil {
		http.Error(w, "workspace sync service not configured", http.StatusServiceUnavailable)
		return
	}
	if r.Method != http.MethodPatch && r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var payload struct {
		ID        string `json:"id"`
		Completed bool   `json:"completed"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, "invalid JSON body", http.StatusBadRequest)
		return
	}
	taskID := strings.TrimSpace(payload.ID)
	if taskID == "" {
		http.Error(w, "id is required", http.StatusBadRequest)
		return
	}

	if err := a.workspaceSyncSvc.UpdateTaskStatus(r.Context(), taskID, payload.Completed); err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"id":        taskID,
		"completed": payload.Completed,
	})
}
