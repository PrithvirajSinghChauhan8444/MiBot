package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// ClassroomListCoursesArgs is defined by the Google connector.
type ClassroomListCoursesArgs = googleconnector.ClassroomListCoursesArgs

type ClassroomListCoursesTool struct {
	client *googleconnector.GoogleClient
}

func NewClassroomListCoursesTool(client *googleconnector.GoogleClient) *ClassroomListCoursesTool {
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
	var args googleconnector.ClassroomListCoursesArgs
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
type ClassroomListAssignmentsArgs = googleconnector.ClassroomListAssignmentsArgs

type ClassroomListAssignmentsTool struct {
	client *googleconnector.GoogleClient
}

func NewClassroomListAssignmentsTool(client *googleconnector.GoogleClient) *ClassroomListAssignmentsTool {
	return &ClassroomListAssignmentsTool{client: client}
}

func (t *ClassroomListAssignmentsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "classroom_list_assignments",
		Category:    "workspace",
		Description: "Lists coursework assignments, due dates, and point values for a specified Google Classroom course.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"course_id": {"type": "string", "description": "Google Classroom course ID"},
				"limit": {"type": "integer", "description": "Maximum assignments to return (default: 20, max: 100)"}
			},
			"required": ["course_id"]
		}`,
		PromptUsageTip:     "Use classroom_list_assignments to inspect upcoming homework, projects, and due dates for a course.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *ClassroomListAssignmentsTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.ClassroomListAssignmentsArgs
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
type ClassroomGetAssignmentArgs = googleconnector.ClassroomGetAssignmentArgs

type ClassroomGetAssignmentTool struct {
	client *googleconnector.GoogleClient
}

func NewClassroomGetAssignmentTool(client *googleconnector.GoogleClient) *ClassroomGetAssignmentTool {
	return &ClassroomGetAssignmentTool{client: client}
}

func (t *ClassroomGetAssignmentTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "classroom_get_assignment",
		Category:    "workspace",
		Description: "Retrieves complete details, description, due date, and points for a specific Google Classroom assignment.",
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
	var args googleconnector.ClassroomGetAssignmentArgs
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
type ClassroomListAnnouncementsArgs = googleconnector.ClassroomListAnnouncementsArgs

type ClassroomListAnnouncementsTool struct {
	client *googleconnector.GoogleClient
}

func NewClassroomListAnnouncementsTool(client *googleconnector.GoogleClient) *ClassroomListAnnouncementsTool {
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
	var args googleconnector.ClassroomListAnnouncementsArgs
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
