package classroom

import (
	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/internal/shared"
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
)

const (
	defaultClassroomPageLimit = 20
	maxClassroomPageLimit     = 100
)

// ClassroomListCoursesArgs represents arguments for classroom_list_courses.
type ClassroomListCoursesArgs struct {
	Account string `json:"account,omitempty"`
	Limit   int    `json:"limit,omitempty"`
}

// ClassroomListAssignmentsArgs represents arguments for classroom_list_assignments.
type ClassroomListAssignmentsArgs struct {
	Account  string `json:"account,omitempty"`
	CourseID string `json:"course_id"`
	Limit    int    `json:"limit,omitempty"`
}

// ClassroomGetAssignmentArgs represents arguments for classroom_get_assignment.
type ClassroomGetAssignmentArgs struct {
	Account      string `json:"account,omitempty"`
	CourseID     string `json:"course_id"`
	AssignmentID string `json:"assignment_id"`
}

// ClassroomListAnnouncementsArgs represents arguments for classroom_list_announcements.
type ClassroomListAnnouncementsArgs struct {
	Account  string `json:"account,omitempty"`
	CourseID string `json:"course_id"`
	Limit    int    `json:"limit,omitempty"`
}

// ClassroomCourseItem represents a Google Classroom course summary.
type ClassroomCourseItem struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	Section       string `json:"section,omitempty"`
	Description   string `json:"description,omitempty"`
	AlternateLink string `json:"alternate_link,omitempty"`
}

// ClassroomMaterialSummary summarizes an attached material in a Classroom assignment.
type ClassroomMaterialSummary struct {
	Type  string `json:"type"`
	ID    string `json:"id,omitempty"`
	Title string `json:"title,omitempty"`
	URL   string `json:"url,omitempty"`
}

// ClassroomAssignmentItem represents coursework assignment details.
type ClassroomAssignmentItem struct {
	ID              string                     `json:"id"`
	Title           string                     `json:"title"`
	Description     string                     `json:"description,omitempty"`
	AlternateLink   string                     `json:"alternate_link,omitempty"`
	DueDate         string                     `json:"due_date,omitempty"`
	HasDeadline     bool                       `json:"has_deadline"`
	MaxPoints       *float64                   `json:"max_points,omitempty"`
	State           string                     `json:"state,omitempty"`
	SubmissionState string                     `json:"submission_state,omitempty"`
	Submitted       bool                       `json:"submitted"`
	Materials       []ClassroomMaterialSummary `json:"materials,omitempty"`
}

// ClassroomAnnouncementItem represents a post or announcement in a course.
type ClassroomAnnouncementItem struct {
	ID            string                     `json:"id"`
	Text          string                     `json:"text"`
	AlternateLink string                     `json:"alternate_link,omitempty"`
	CreationTime  string                     `json:"creation_time,omitempty"`
	Materials     []ClassroomMaterialSummary `json:"materials,omitempty"`
}

type classroomDueDate struct {
	Year  int `json:"year"`
	Month int `json:"month"`
	Day   int `json:"day"`
}

type classroomDueTime struct {
	Hours   int `json:"hours"`
	Minutes int `json:"minutes"`
}

func formatClassroomDue(d classroomDueDate, t classroomDueTime) string {
	if d.Year == 0 || d.Month == 0 || d.Day == 0 {
		return ""
	}
	if t.Hours == 0 && t.Minutes == 0 {
		return fmt.Sprintf("%04d-%02d-%02d", d.Year, d.Month, d.Day)
	}
	return fmt.Sprintf("%04d-%02d-%02d %02d:%02d", d.Year, d.Month, d.Day, t.Hours, t.Minutes)
}

func fetchClassroomJSON(ctx context.Context, client *googleconnector.GoogleClient, account, endpoint string, target any) error {
	resp, err := client.DoAuthorizedRequest(ctx, account, http.MethodGet, endpoint, nil)
	if err != nil {
		return fmt.Errorf("failed to query Classroom API: %w", err)
	}
	defer resp.Body.Close()
	return shared.DecodeJSONResponse(resp, "Classroom", target)
}

// ListClassroomCourses lists active courses.
func (s *Service) ListClassroomCourses(ctx context.Context, args ClassroomListCoursesArgs) ([]ClassroomCourseItem, error) {
	limit := shared.ClampPageLimit(args.Limit, defaultClassroomPageLimit, maxClassroomPageLimit)
	endpoint := fmt.Sprintf("%s/courses?courseStates=ACTIVE&pageSize=%d", s.client.ClassroomBaseURL(), limit)

	var data struct {
		Courses []struct {
			ID                 string `json:"id"`
			Name               string `json:"name"`
			Section            string `json:"section"`
			DescriptionHeading string `json:"descriptionHeading"`
			AlternateLink      string `json:"alternateLink"`
		} `json:"courses"`
	}
	if err := fetchClassroomJSON(ctx, s.client, args.Account, endpoint, &data); err != nil {
		return nil, err
	}

	courses := make([]ClassroomCourseItem, 0, len(data.Courses))
	for _, c := range data.Courses {
		courses = append(courses, ClassroomCourseItem{
			ID:            c.ID,
			Name:          c.Name,
			Section:       c.Section,
			Description:   c.DescriptionHeading,
			AlternateLink: c.AlternateLink,
		})
	}
	return courses, nil
}

// ListClassroomAssignments lists coursework for a course.
func (s *Service) ListClassroomAssignments(ctx context.Context, args ClassroomListAssignmentsArgs) ([]ClassroomAssignmentItem, error) {
	courseID := strings.TrimSpace(args.CourseID)
	if courseID == "" {
		return nil, fmt.Errorf("missing required argument: course_id")
	}

	limit := shared.ClampPageLimit(args.Limit, defaultClassroomPageLimit, maxClassroomPageLimit)
	endpoint := fmt.Sprintf("%s/courses/%s/courseWork?pageSize=%d", s.client.ClassroomBaseURL(), url.PathEscape(courseID), limit)

	var data struct {
		CourseWork []struct {
			ID            string              `json:"id"`
			Title         string              `json:"title"`
			Description   string              `json:"description"`
			AlternateLink string              `json:"alternateLink"`
			DueDate       classroomDueDate    `json:"dueDate"`
			DueTime       classroomDueTime    `json:"dueTime"`
			MaxPoints     *float64            `json:"maxPoints"`
			State         string              `json:"state"`
			Materials     []classroomMaterial `json:"materials"`
		} `json:"courseWork"`
	}
	if err := fetchClassroomJSON(ctx, s.client, args.Account, endpoint, &data); err != nil {
		return nil, err
	}

	courseworkIDs := make([]string, 0, len(data.CourseWork))
	for _, cw := range data.CourseWork {
		courseworkIDs = append(courseworkIDs, cw.ID)
	}
	submissionStates := fetchSubmissionStates(ctx, s.client, args.Account, courseID, courseworkIDs)

	assignments := make([]ClassroomAssignmentItem, 0, len(data.CourseWork))
	for idx, cw := range data.CourseWork {
		dueDate := formatClassroomDue(cw.DueDate, cw.DueTime)
		state := submissionStates[idx]
		assignments = append(assignments, ClassroomAssignmentItem{
			ID:              cw.ID,
			Title:           cw.Title,
			Description:     cw.Description,
			AlternateLink:   cw.AlternateLink,
			DueDate:         dueDate,
			HasDeadline:     dueDate != "",
			MaxPoints:       cw.MaxPoints,
			State:           cw.State,
			SubmissionState: state,
			Submitted:       submissionIsTurnedIn(state),
			Materials:       summarizeClassroomMaterials(cw.Materials),
		})
	}
	return assignments, nil
}

// GetClassroomAssignment returns one assignment's details.
func (s *Service) GetClassroomAssignment(ctx context.Context, args ClassroomGetAssignmentArgs) (*ClassroomAssignmentItem, error) {
	courseID := strings.TrimSpace(args.CourseID)
	assignmentID := strings.TrimSpace(args.AssignmentID)
	if courseID == "" || assignmentID == "" {
		return nil, fmt.Errorf("missing required arguments: course_id and assignment_id")
	}

	item, err := fetchClassroomItemDetailsWithFallback(ctx, s.client, args.Account, courseID, assignmentID)
	if err != nil {
		return nil, err
	}
	item.SubmissionState = fetchUserSubmissionState(ctx, s.client, args.Account, courseID, item.ID)
	item.Submitted = submissionIsTurnedIn(item.SubmissionState)
	return item, nil
}

// ListClassroomAnnouncements lists course announcements.
func (s *Service) ListClassroomAnnouncements(ctx context.Context, args ClassroomListAnnouncementsArgs) ([]ClassroomAnnouncementItem, error) {
	courseID := strings.TrimSpace(args.CourseID)
	if courseID == "" {
		return nil, fmt.Errorf("missing required argument: course_id")
	}

	limit := shared.ClampPageLimit(args.Limit, defaultClassroomPageLimit, maxClassroomPageLimit)
	endpoint := fmt.Sprintf("%s/courses/%s/announcements?pageSize=%d",
		s.client.ClassroomBaseURL(),
		url.PathEscape(courseID),
		limit,
	)

	var data struct {
		Announcements []struct {
			ID            string              `json:"id"`
			Text          string              `json:"text"`
			AlternateLink string              `json:"alternateLink"`
			CreationTime  string              `json:"creationTime"`
			Materials     []classroomMaterial `json:"materials"`
		} `json:"announcements"`
	}
	if err := fetchClassroomJSON(ctx, s.client, args.Account, endpoint, &data); err != nil {
		return nil, err
	}

	announcements := make([]ClassroomAnnouncementItem, 0, len(data.Announcements))
	for _, a := range data.Announcements {
		announcements = append(announcements, ClassroomAnnouncementItem{
			ID:            a.ID,
			Text:          a.Text,
			AlternateLink: a.AlternateLink,
			CreationTime:  a.CreationTime,
			Materials:     summarizeClassroomMaterials(a.Materials),
		})
	}
	return announcements, nil
}

func fetchClassroomItemDetailsWithFallback(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account, courseID, itemID string,
) (*ClassroomAssignmentItem, error) {
	base := client.ClassroomBaseURL()
	courseEsc, itemEsc := url.PathEscape(courseID), url.PathEscape(itemID)
	endpoints := []string{
		fmt.Sprintf("%s/courses/%s/courseWork/%s", base, courseEsc, itemEsc),
		fmt.Sprintf("%s/courses/%s/announcements/%s", base, courseEsc, itemEsc),
		fmt.Sprintf("%s/courses/%s/courseWorkMaterials/%s", base, courseEsc, itemEsc),
	}

	var errs []string
	for _, endpoint := range endpoints {
		var raw struct {
			ID            string              `json:"id"`
			Title         string              `json:"title"`
			Text          string              `json:"text"`
			Description   string              `json:"description"`
			AlternateLink string              `json:"alternateLink"`
			DueDate       classroomDueDate    `json:"dueDate"`
			DueTime       classroomDueTime    `json:"dueTime"`
			MaxPoints     *float64            `json:"maxPoints"`
			State         string              `json:"state"`
			Materials     []classroomMaterial `json:"materials"`
		}
		if err := fetchClassroomJSON(ctx, client, account, endpoint, &raw); err != nil {
			errs = append(errs, err.Error())
			continue
		}
		title := strings.TrimSpace(raw.Title)
		desc := raw.Description
		if title == "" {
			title = summarizeAnnouncementTitle(raw.Text)
			if desc == "" {
				desc = raw.Text
			}
		}
		dueDate := formatClassroomDue(raw.DueDate, raw.DueTime)
		return &ClassroomAssignmentItem{
			ID:            raw.ID,
			Title:         title,
			Description:   desc,
			AlternateLink: raw.AlternateLink,
			DueDate:       dueDate,
			HasDeadline:   dueDate != "",
			MaxPoints:     raw.MaxPoints,
			State:         raw.State,
			Materials:     summarizeClassroomMaterials(raw.Materials),
		}, nil
	}
	return nil, fmt.Errorf("failed fetching Classroom item %q: %s", itemID, strings.Join(errs, "; "))
}
