package workspacesync

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"

	"assistant/src/adapters/web"
	"assistant/src/connectors/google_connector"
)

func (s *Service) fetchRecentEmails(ctx context.Context, acct googleconnector.AuthenticatedAccount) ([]web.SyncedEmailSummary, error) {
	listURL := fmt.Sprintf(
		"%s/users/me/messages?q=%s&maxResults=8",
		strings.TrimRight(s.endpoints.GmailBase, "/"),
		url.QueryEscape("in:inbox"),
	)
	resp, err := s.client.DoAuthorizedRequest(ctx, acct.Email, http.MethodGet, listURL, nil)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return nil, fmt.Errorf("status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var listPayload struct {
		Messages []struct {
			ID string `json:"id"`
		} `json:"messages"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&listPayload); err != nil {
		return nil, fmt.Errorf("decode list: %w", err)
	}

	emails := make([]web.SyncedEmailSummary, 0, len(listPayload.Messages))
	for _, msg := range listPayload.Messages {
		summary, ok := s.fetchEmailMetadata(ctx, acct.Email, msg.ID)
		if ok {
			emails = append(emails, summary)
		}
	}
	return emails, nil
}

func (s *Service) fetchEmailMetadata(ctx context.Context, accountEmail, msgID string) (web.SyncedEmailSummary, bool) {
	metaURL := fmt.Sprintf(
		"%s/users/me/messages/%s?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date",
		strings.TrimRight(s.endpoints.GmailBase, "/"),
		url.PathEscape(msgID),
	)
	resp, err := s.client.DoAuthorizedRequest(ctx, accountEmail, http.MethodGet, metaURL, nil)
	if err != nil {
		return web.SyncedEmailSummary{}, false
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return web.SyncedEmailSummary{}, false
	}

	var detail struct {
		ID       string   `json:"id"`
		Snippet  string   `json:"snippet"`
		LabelIDs []string `json:"labelIds"`
		Payload  struct {
			Headers []struct {
				Name  string `json:"name"`
				Value string `json:"value"`
			} `json:"headers"`
		} `json:"payload"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&detail); err != nil {
		return web.SyncedEmailSummary{}, false
	}

	summary := web.SyncedEmailSummary{
		ID:      fmt.Sprintf("gmail:%s:%s", accountEmail, detail.ID),
		Account: accountEmail,
		Snippet: strings.TrimSpace(detail.Snippet),
	}
	for _, h := range detail.Payload.Headers {
		switch strings.ToLower(h.Name) {
		case "from":
			summary.From = h.Value
		case "subject":
			summary.Subject = h.Value
		case "date":
			summary.Date = h.Value
		}
	}
	for _, lbl := range detail.LabelIDs {
		if lbl == "UNREAD" {
			summary.Unread = true
			break
		}
	}
	return summary, true
}

func (s *Service) fetchClassroomAssignments(ctx context.Context, acct googleconnector.AuthenticatedAccount) ([]web.SyncedAssignmentItem, error) {
	coursesURL := fmt.Sprintf(
		"%s/courses?courseStates=ACTIVE&pageSize=10",
		strings.TrimRight(s.endpoints.ClassroomBase, "/"),
	)
	resp, err := s.client.DoAuthorizedRequest(ctx, acct.Email, http.MethodGet, coursesURL, nil)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusNotFound {
		return make([]web.SyncedAssignmentItem, 0), nil
	}
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return nil, fmt.Errorf("status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var coursesPayload struct {
		Courses []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"courses"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&coursesPayload); err != nil {
		return nil, fmt.Errorf("decode courses: %w", err)
	}

	assignments := make([]web.SyncedAssignmentItem, 0)
	for _, course := range coursesPayload.Courses {
		items := s.fetchCourseWork(ctx, acct.Email, course.ID, course.Name)
		assignments = append(assignments, items...)
	}
	return assignments, nil
}

func (s *Service) fetchCourseWork(ctx context.Context, accountEmail, courseID, courseName string) []web.SyncedAssignmentItem {
	cwURL := fmt.Sprintf(
		"%s/courses/%s/courseWork?pageSize=8",
		strings.TrimRight(s.endpoints.ClassroomBase, "/"),
		url.PathEscape(courseID),
	)
	resp, err := s.client.DoAuthorizedRequest(ctx, accountEmail, http.MethodGet, cwURL, nil)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil
	}

	var payload struct {
		CourseWork []struct {
			ID        string  `json:"id"`
			Title     string  `json:"title"`
			MaxPoints float64 `json:"maxPoints"`
			DueDate   struct {
				Year  int `json:"year"`
				Month int `json:"month"`
				Day   int `json:"day"`
			} `json:"dueDate"`
		} `json:"courseWork"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return nil
	}

	out := make([]web.SyncedAssignmentItem, 0, len(payload.CourseWork))
	for _, cw := range payload.CourseWork {
		dueLabel := "No due date"
		if cw.DueDate.Year > 0 && cw.DueDate.Month > 0 && cw.DueDate.Day > 0 {
			dueLabel = fmt.Sprintf("%04d-%02d-%02d", cw.DueDate.Year, cw.DueDate.Month, cw.DueDate.Day)
		}
		out = append(out, web.SyncedAssignmentItem{
			ID:         fmt.Sprintf("classroom:%s:%s:%s", accountEmail, courseID, cw.ID),
			Account:    accountEmail,
			CourseName: courseName,
			Title:      cw.Title,
			DueLabel:   dueLabel,
			Status:     "pending",
			Points:     cw.MaxPoints,
		})
	}
	return out
}
