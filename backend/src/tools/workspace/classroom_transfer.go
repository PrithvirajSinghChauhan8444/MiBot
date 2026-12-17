package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// ClassroomDownloadMaterialsArgs is defined by the Google connector.
type ClassroomDownloadMaterialsArgs = googleconnector.ClassroomDownloadMaterialsArgs

type ClassroomDownloadMaterialsTool struct {
	client *googleconnector.GoogleClient
}

func NewClassroomDownloadMaterialsTool(client *googleconnector.GoogleClient) *ClassroomDownloadMaterialsTool {
	return &ClassroomDownloadMaterialsTool{client: client}
}

func (t *ClassroomDownloadMaterialsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "classroom_download_materials",
		Category:    "workspace",
		Description: "Downloads attached Drive files and saves reference links for any Google Classroom post (assignment, announcement, or course material).",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the Google account"},
				"course_id": {"type": "string", "description": "Google Classroom course ID"},
				"item_id": {"type": "string", "description": "Unified post/item ID from classroom_list_posts (auto-resolves across announcements, materials, and assignments)"},
				"coursework_id": {"type": "string", "description": "Optional coursework assignment ID (auto-falls back across categories if needed)"},
				"announcement_id": {"type": "string", "description": "Optional announcement ID (auto-falls back across categories if needed)"},
				"material_id": {"type": "string", "description": "Optional CourseWorkMaterial ID (auto-falls back across categories if needed)"},
				"filename": {"type": "string", "description": "Optional filename filter to download only a specific attachment"},
				"file_id": {"type": "string", "description": "Optional Drive file ID filter to download only a specific attachment"},
				"destination_dir": {"type": "string", "description": "Local directory to save downloaded files (default: ~/Downloads/Classroom/<id>/)"}
			},
			"required": ["course_id"]
		}`,
		PromptUsageTip:     "Use classroom_download_materials with course_id and item_id (or coursework_id/announcement_id/material_id). Automatically searches across announcements, course materials, and assignments.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:read",
	}
}

func (t *ClassroomDownloadMaterialsTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.ClassroomDownloadMaterialsArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for classroom_download_materials: %v", err)), nil
	}

	result, err := t.client.DownloadClassroomMaterials(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}

// ClassroomSubmitAssignmentArgs is defined by the Google connector.
type ClassroomSubmitAssignmentArgs = googleconnector.ClassroomSubmitAssignmentArgs

type ClassroomSubmitAssignmentTool struct {
	client *googleconnector.GoogleClient
}

func NewClassroomSubmitAssignmentTool(client *googleconnector.GoogleClient) *ClassroomSubmitAssignmentTool {
	return &ClassroomSubmitAssignmentTool{client: client}
}

func (t *ClassroomSubmitAssignmentTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "classroom_submit_assignment",
		Category:    "workspace",
		Description: "Uploads local files to Google Drive, attaches them (or existing Drive IDs/links) to your Google Classroom submission, and optionally turns in the assignment.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the Google account"},
				"course_id": {"type": "string", "description": "Google Classroom course ID"},
				"coursework_id": {"type": "string", "description": "Coursework assignment ID"},
				"attachment_file_paths": {"type": "array", "items": {"type": "string"}, "description": "Local file paths to upload to Drive and attach to the submission"},
				"drive_file_ids": {"type": "array", "items": {"type": "string"}, "description": "Optional existing Google Drive file IDs to attach"},
				"links": {"type": "array", "items": {"type": "string"}, "description": "Optional external URLs to attach"},
				"turn_in": {"type": "boolean", "description": "Whether to finalize by turning in the assignment after attaching (default: true)"}
			},
			"required": ["course_id", "coursework_id"]
		}`,
		PromptUsageTip:     "Use classroom_submit_assignment ONLY after confirming the exact files and assignment with the user. Uploads files to Drive, attaches them, and turns in the submission.",
		Risk:               tools.RiskHigh,
		RequiredCapability: "workspace:write",
	}
}

func (t *ClassroomSubmitAssignmentTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.ClassroomSubmitAssignmentArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for classroom_submit_assignment: %v", err)), nil
	}

	result, err := t.client.SubmitClassroomAssignment(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}
