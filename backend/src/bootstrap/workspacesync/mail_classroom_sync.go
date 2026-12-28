package workspacesync

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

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

const (
	classroomWorkPageSize      = 50
	classroomMaxPages          = 2
	classroomSubmissionWorkers = 6
)

type classroomCourseWork struct {
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	MaxPoints float64 `json:"maxPoints"`
	DueDate   struct {
		Year  int `json:"year"`
		Month int `json:"month"`
		Day   int `json:"day"`
	} `json:"dueDate"`
	DueTime struct {
		Hours   int `json:"hours"`
		Minutes int `json:"minutes"`
	} `json:"dueTime"`
}

func (s *Service) fetchCourseWork(ctx context.Context, accountEmail, courseID, courseName string) []web.SyncedAssignmentItem {
	courseWork := make([]classroomCourseWork, 0)
	pageToken := ""
	for page := 0; page < classroomMaxPages; page++ {
		items, nextToken, ok := s.fetchCourseWorkPage(ctx, accountEmail, courseID, pageToken)
		if !ok {
			break
		}
		courseWork = append(courseWork, items...)
		if nextToken == "" {
			break
		}
		pageToken = nextToken
	}

	out := make([]web.SyncedAssignmentItem, len(courseWork))
	if len(courseWork) == 0 {
		return out
	}
	workerCount := min(classroomSubmissionWorkers, len(courseWork))
	var wg sync.WaitGroup
	wg.Add(workerCount)
	for worker := 0; worker < workerCount; worker++ {
		go func(start int) {
			defer wg.Done()
			for idx := start; idx < len(courseWork); idx += workerCount {
				out[idx] = s.buildAssignment(ctx, accountEmail, courseID, courseName, courseWork[idx])
			}
		}(worker)
	}
	wg.Wait()
	return out
}

func (s *Service) fetchCourseWorkPage(ctx context.Context, accountEmail, courseID, pageToken string) ([]classroomCourseWork, string, bool) {
	endpoint := fmt.Sprintf(
		"%s/courses/%s/courseWork?pageSize=%d",
		strings.TrimRight(s.endpoints.ClassroomBase, "/"),
		url.PathEscape(courseID),
		classroomWorkPageSize,
	)
	if pageToken != "" {
		endpoint += "&pageToken=" + url.QueryEscape(pageToken)
	}
	resp, err := s.client.DoAuthorizedRequest(ctx, accountEmail, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, "", false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, "", false
	}

	var payload struct {
		CourseWork    []classroomCourseWork `json:"courseWork"`
		NextPageToken string                `json:"nextPageToken"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return nil, "", false
	}
	return payload.CourseWork, payload.NextPageToken, true
}

func (s *Service) buildAssignment(ctx context.Context, accountEmail, courseID, courseName string, cw classroomCourseWork) web.SyncedAssignmentItem {
	dueLabel := "No due date"
	if cw.DueDate.Year > 0 && cw.DueDate.Month > 0 && cw.DueDate.Day > 0 {
		hour, minute := 23, 59
		if cw.DueTime.Hours > 0 || cw.DueTime.Minutes > 0 {
			hour, minute = cw.DueTime.Hours, cw.DueTime.Minutes
		}
		due := time.Date(
			cw.DueDate.Year,
			time.Month(cw.DueDate.Month),
			cw.DueDate.Day,
			hour,
			minute,
			0,
			0,
			s.nowFn().Location(),
		)
		dueLabel = due.Format(time.RFC3339)
	}

	status := "pending"
	if s.courseWorkSubmitted(ctx, accountEmail, courseID, cw.ID) {
		status = "submitted"
	}

	return web.SyncedAssignmentItem{
		ID:         fmt.Sprintf("classroom:%s:%s:%s", accountEmail, courseID, cw.ID),
		Account:    accountEmail,
		CourseName: courseName,
		Title:      cw.Title,
		DueLabel:   dueLabel,
		Status:     status,
		Points:     cw.MaxPoints,
	}
}

// courseWorkSubmitted checks the student's own submission state for one item.
func (s *Service) courseWorkSubmitted(ctx context.Context, accountEmail, courseID, courseWorkID string) bool {
	endpoint := fmt.Sprintf(
		"%s/courses/%s/courseWork/%s/studentSubmissions?userId=me",
		strings.TrimRight(s.endpoints.ClassroomBase, "/"),
		url.PathEscape(courseID),
		url.PathEscape(courseWorkID),
	)
	resp, err := s.client.DoAuthorizedRequest(ctx, accountEmail, http.MethodGet, endpoint, nil)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false
	}

	var payload struct {
		StudentSubmissions []struct {
			State string `json:"state"`
		} `json:"studentSubmissions"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return false
	}
	for _, submission := range payload.StudentSubmissions {
		if submission.State == "TURNED_IN" || submission.State == "RETURNED" {
			return true
		}
	}
	return false
}
