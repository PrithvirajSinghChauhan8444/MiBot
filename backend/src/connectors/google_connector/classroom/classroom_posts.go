package classroom

import (
	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/internal/shared"
	"context"
	"fmt"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"
)

// ClassroomListPostsArgs represents arguments for classroom_list_posts.
type ClassroomListPostsArgs struct {
	Account  string `json:"account,omitempty"`
	CourseID string `json:"course_id"`
	Limit    int    `json:"limit,omitempty"`
}

// ClassroomPostItem unifies Classroom announcements, course materials, and assignments into one feed item.
type ClassroomPostItem struct {
	ID              string                     `json:"id"`
	Kind            string                     `json:"kind"` // "announcement", "material", or "assignment"
	Title           string                     `json:"title"`
	Text            string                     `json:"text,omitempty"`
	AlternateLink   string                     `json:"alternate_link,omitempty"`
	CreatedAt       string                     `json:"created_at,omitempty"`
	UpdatedAt       string                     `json:"updated_at,omitempty"`
	DueDate         string                     `json:"due_date,omitempty"`
	HasDeadline     *bool                      `json:"has_deadline,omitempty"`
	MaxPoints       *float64                   `json:"max_points,omitempty"`
	State           string                     `json:"state,omitempty"`
	SubmissionState string                     `json:"submission_state,omitempty"`
	Submitted       *bool                      `json:"submitted,omitempty"`
	Materials       []ClassroomMaterialSummary `json:"materials,omitempty"`
}

// ListClassroomPosts returns the unified posts feed (announcements + materials + assignments).
func (s *Service) ListClassroomPosts(ctx context.Context, args ClassroomListPostsArgs) (any, error) {
	courseID := strings.TrimSpace(args.CourseID)
	if courseID == "" {
		return nil, fmt.Errorf("missing required argument: course_id")
	}

	limit := shared.ClampPageLimit(args.Limit, defaultClassroomPageLimit, maxClassroomPageLimit)
	posts, warnings, err := fetchUnifiedClassroomPosts(ctx, s.client, args.Account, courseID, limit)
	if err != nil {
		return nil, err
	}

	return map[string]any{
		"course_id": courseID,
		"count":     len(posts),
		"posts":     posts,
		"warnings":  warnings,
	}, nil
}

func fetchUnifiedClassroomPosts(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account, courseID string,
	limit int,
) ([]ClassroomPostItem, []string, error) {
	var all []ClassroomPostItem
	var warnings []string
	var errs []string

	if anns, err := fetchCourseAnnouncementsAsPosts(ctx, client, account, courseID, limit); err != nil {
		warnings = append(warnings, fmt.Sprintf("announcements: %v", err))
		errs = append(errs, err.Error())
	} else {
		all = append(all, anns...)
	}

	if mats, err := fetchCourseWorkMaterialsAsPosts(ctx, client, account, courseID, limit); err != nil {
		warnings = append(warnings, fmt.Sprintf("courseWorkMaterials: %v", err))
		errs = append(errs, err.Error())
	} else {
		all = append(all, mats...)
	}

	if works, err := fetchCourseWorkAsPosts(ctx, client, account, courseID, limit); err != nil {
		warnings = append(warnings, fmt.Sprintf("courseWork: %v", err))
		errs = append(errs, err.Error())
	} else {
		all = append(all, works...)
	}

	if len(errs) == 3 {
		return nil, warnings, fmt.Errorf("failed fetching Classroom posts: %s", strings.Join(errs, "; "))
	}

	sortClassroomPostsNewestFirst(all)
	if len(all) > limit {
		all = all[:limit]
	}
	return all, warnings, nil
}

func fetchCourseAnnouncementsAsPosts(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account, courseID string,
	limit int,
) ([]ClassroomPostItem, error) {
	endpoint := fmt.Sprintf("%s/courses/%s/announcements?pageSize=%d",
		client.ClassroomBaseURL(), url.PathEscape(courseID), limit)

	var data struct {
		Announcements []struct {
			ID            string              `json:"id"`
			Text          string              `json:"text"`
			State         string              `json:"state"`
			AlternateLink string              `json:"alternateLink"`
			CreationTime  string              `json:"creationTime"`
			UpdateTime    string              `json:"updateTime"`
			Materials     []classroomMaterial `json:"materials"`
		} `json:"announcements"`
	}
	if err := fetchClassroomJSON(ctx, client, account, endpoint, &data); err != nil {
		return nil, err
	}

	items := make([]ClassroomPostItem, 0, len(data.Announcements))
	for _, a := range data.Announcements {
		items = append(items, ClassroomPostItem{
			ID:            a.ID,
			Kind:          "announcement",
			Title:         summarizeAnnouncementTitle(a.Text),
			Text:          a.Text,
			State:         a.State,
			AlternateLink: a.AlternateLink,
			CreatedAt:     a.CreationTime,
			UpdatedAt:     a.UpdateTime,
			Materials:     summarizeClassroomMaterials(a.Materials),
		})
	}
	return items, nil
}

func fetchCourseWorkMaterialsAsPosts(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account, courseID string,
	limit int,
) ([]ClassroomPostItem, error) {
	endpoint := fmt.Sprintf("%s/courses/%s/courseWorkMaterials?pageSize=%d",
		client.ClassroomBaseURL(), url.PathEscape(courseID), limit)

	var data struct {
		CourseWorkMaterial []struct {
			ID            string              `json:"id"`
			Title         string              `json:"title"`
			Description   string              `json:"description"`
			State         string              `json:"state"`
			AlternateLink string              `json:"alternateLink"`
			CreationTime  string              `json:"creationTime"`
			UpdateTime    string              `json:"updateTime"`
			Materials     []classroomMaterial `json:"materials"`
		} `json:"courseWorkMaterial"`
	}
	if err := fetchClassroomJSON(ctx, client, account, endpoint, &data); err != nil {
		return nil, err
	}

	items := make([]ClassroomPostItem, 0, len(data.CourseWorkMaterial))
	for _, m := range data.CourseWorkMaterial {
		items = append(items, ClassroomPostItem{
			ID:            m.ID,
			Kind:          "material",
			Title:         m.Title,
			Text:          m.Description,
			State:         m.State,
			AlternateLink: m.AlternateLink,
			CreatedAt:     m.CreationTime,
			UpdatedAt:     m.UpdateTime,
			Materials:     summarizeClassroomMaterials(m.Materials),
		})
	}
	return items, nil
}

func fetchCourseWorkAsPosts(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account, courseID string,
	limit int,
) ([]ClassroomPostItem, error) {
	endpoint := fmt.Sprintf("%s/courses/%s/courseWork?pageSize=%d",
		client.ClassroomBaseURL(), url.PathEscape(courseID), limit)

	var data struct {
		CourseWork []struct {
			ID            string              `json:"id"`
			Title         string              `json:"title"`
			Description   string              `json:"description"`
			AlternateLink string              `json:"alternateLink"`
			CreationTime  string              `json:"creationTime"`
			UpdateTime    string              `json:"updateTime"`
			DueDate       classroomDueDate    `json:"dueDate"`
			DueTime       classroomDueTime    `json:"dueTime"`
			MaxPoints     *float64            `json:"maxPoints"`
			State         string              `json:"state"`
			Materials     []classroomMaterial `json:"materials"`
		} `json:"courseWork"`
	}
	if err := fetchClassroomJSON(ctx, client, account, endpoint, &data); err != nil {
		return nil, err
	}

	courseworkIDs := make([]string, 0, len(data.CourseWork))
	for _, cw := range data.CourseWork {
		courseworkIDs = append(courseworkIDs, cw.ID)
	}
	submissionStates := fetchSubmissionStates(ctx, client, account, courseID, courseworkIDs)

	items := make([]ClassroomPostItem, 0, len(data.CourseWork))
	for idx, cw := range data.CourseWork {
		dueDate := formatClassroomDue(cw.DueDate, cw.DueTime)
		hasDeadline := dueDate != ""
		state := submissionStates[idx]
		submitted := submissionIsTurnedIn(state)
		items = append(items, ClassroomPostItem{
			ID:              cw.ID,
			Kind:            "assignment",
			Title:           cw.Title,
			Text:            cw.Description,
			AlternateLink:   cw.AlternateLink,
			CreatedAt:       cw.CreationTime,
			UpdatedAt:       cw.UpdateTime,
			DueDate:         dueDate,
			HasDeadline:     &hasDeadline,
			MaxPoints:       cw.MaxPoints,
			State:           cw.State,
			SubmissionState: state,
			Submitted:       &submitted,
			Materials:       summarizeClassroomMaterials(cw.Materials),
		})
	}
	return items, nil
}

func sortClassroomPostsNewestFirst(posts []ClassroomPostItem) {
	sort.SliceStable(posts, func(i, j int) bool {
		ti := parseClassroomTimestamp(posts[i].UpdatedAt, posts[i].CreatedAt)
		tj := parseClassroomTimestamp(posts[j].UpdatedAt, posts[j].CreatedAt)
		return ti.After(tj)
	})
}

func parseClassroomTimestamp(primary, fallback string) time.Time {
	for _, raw := range []string{primary, fallback} {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		if t, err := time.Parse(time.RFC3339Nano, trimmed); err == nil {
			return t
		}
		if t, err := time.Parse(time.RFC3339, trimmed); err == nil {
			return t
		}
	}
	return time.Time{}
}

// fetchClassroomItemWithFallback resolves a Classroom item (assignment, material, or announcement)
// across all categories so callers do not fail when a teacher posts under a different category.
func fetchClassroomItemWithFallback(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account, courseID string,
	endpoints []string,
) (string, []classroomMaterial, error) {
	var errs []string
	for _, endpoint := range endpoints {
		resp, err := client.DoAuthorizedRequest(ctx, account, http.MethodGet, endpoint, nil)
		if err != nil {
			errs = append(errs, err.Error())
			continue
		}

		var payload struct {
			Title       string              `json:"title"`
			Text        string              `json:"text"`
			Description string              `json:"description"`
			Materials   []classroomMaterial `json:"materials"`
		}
		decErr := shared.DecodeJSONResponse(resp, "Google Classroom", &payload)
		resp.Body.Close()
		if decErr != nil {
			errs = append(errs, decErr.Error())
			continue
		}

		title := strings.TrimSpace(payload.Title)
		if title == "" {
			title = summarizeAnnouncementTitle(payload.Text)
		}
		return title, payload.Materials, nil
	}
	return "", nil, fmt.Errorf("Classroom item lookup failed across categories: %s", strings.Join(errs, "; "))
}

func summarizeAnnouncementTitle(text string) string {
	firstLine := strings.TrimSpace(strings.SplitN(strings.TrimSpace(text), "\n", 2)[0])
	if firstLine == "" {
		return "Classroom Announcement"
	}
	if len(firstLine) > 80 {
		return firstLine[:80] + "..."
	}
	return firstLine
}
