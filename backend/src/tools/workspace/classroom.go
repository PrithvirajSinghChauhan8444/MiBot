package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector/classroom"
	"assistant/src/tools"
)

// ClassroomListCoursesArgs is defined by the Google connector.
type ClassroomListCoursesArgs = classroom.ClassroomListCoursesArgs

type ClassroomListCoursesTool struct {
	client *classroom.Service
}

func NewClassroomListCoursesTool(client *classroom.Service) *ClassroomListCoursesTool {
	return &ClassroomListCoursesTool{client: client}
}

func (t *ClassroomListCoursesTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "classroom_list_courses",
		Category:    "workspace",
		Description: "Lists active Google Classroom courses that the user is enrolled in or teaching.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"limit": {"type": "integer", "description": "Maximum courses to retrieve (default: 20, max: 100)"}
			}
		}`,
		PromptUsageTip:     "Use classroom_list_courses to find active course names and course IDs for coursework lookups.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *ClassroomListCoursesTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args classroom.ClassroomListCoursesArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
		}
	}

	result, err := t.client.ListClassroomCourses(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}

// ClassroomListAssignmentsArgs is defined by the Google connector.
type ClassroomListAssignmentsArgs = classroom.ClassroomListAssignmentsArgs

type ClassroomListAssignmentsTool struct {
	client *classroom.Service
}

func NewClassroomListAssignmentsTool(client *classroom.Service) *ClassroomListAssignmentsTool {
	return &ClassroomListAssignmentsTool{client: client}
}

func (t *ClassroomListAssignmentsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "classroom_list_assignments",
		Category:    "workspace",
		Description: "Lists coursework assignments, due dates, point values, submission status (`submitted`, `submission_state`), and whether each item has a deadline (`has_deadline`) for a Google Classroom course.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"course_id": {"type": "string", "description": "Google Classroom course ID"},
				"limit": {"type": "integer", "description": "Maximum assignments to return (default: 20, max: 100)"}
			},
			"required": ["course_id"]
		}`,
		PromptUsageTip:     "Use classroom_list_assignments to inspect upcoming homework, projects, and due dates for a course. Skip items with `submitted: true` (TURNED_IN/RETURNED), and treat `has_deadline: false`/empty `due_date` as undated work rather than an urgent deadline.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *ClassroomListAssignmentsTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args classroom.ClassroomListAssignmentsArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
		}
	}

	result, err := t.client.ListClassroomAssignments(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}

// ClassroomGetAssignmentArgs is defined by the Google connector.
type ClassroomGetAssignmentArgs = classroom.ClassroomGetAssignmentArgs

type ClassroomGetAssignmentTool struct {
	client *classroom.Service
}

func NewClassroomGetAssignmentTool(client *classroom.Service) *ClassroomGetAssignmentTool {
	return &ClassroomGetAssignmentTool{client: client}
}

func (t *ClassroomGetAssignmentTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "classroom_get_assignment",
		Category:    "workspace",
		Description: "Retrieves complete details, description, due date, points, and submission status for a specific Google Classroom assignment.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"course_id": {"type": "string", "description": "Google Classroom course ID"},
				"assignment_id": {"type": "string", "description": "Coursework assignment ID"}
			},
			"required": ["course_id", "assignment_id"]
		}`,
		PromptUsageTip:     "Use classroom_get_assignment after obtaining assignment IDs from classroom_list_assignments to inspect complete instructions.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *ClassroomGetAssignmentTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args classroom.ClassroomGetAssignmentArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
		}
	}

	result, err := t.client.GetClassroomAssignment(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}

// ClassroomListAnnouncementsArgs is defined by the Google connector.
type ClassroomListAnnouncementsArgs = classroom.ClassroomListAnnouncementsArgs

type ClassroomListAnnouncementsTool struct {
	client *classroom.Service
}

func NewClassroomListAnnouncementsTool(client *classroom.Service) *ClassroomListAnnouncementsTool {
	return &ClassroomListAnnouncementsTool{client: client}
}

func (t *ClassroomListAnnouncementsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "classroom_list_announcements",
		Category:    "workspace",
		Description: "Lists teacher announcements, stream notices, updates, and any attached materials for a Google Classroom course.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"course_id": {"type": "string", "description": "Google Classroom course ID"},
				"limit": {"type": "integer", "description": "Maximum announcements to retrieve (default: 20, max: 100)"}
			},
			"required": ["course_id"]
		}`,
		PromptUsageTip:     "Use classroom_list_announcements to check instructor updates, stream posts, and attached Drive files/links (pass announcement_id to classroom_download_materials to download them).",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *ClassroomListAnnouncementsTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args classroom.ClassroomListAnnouncementsArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
		}
	}

	result, err := t.client.ListClassroomAnnouncements(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}
