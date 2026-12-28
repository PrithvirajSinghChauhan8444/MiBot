package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector/classroom"
	"assistant/src/tools"
)

// ClassroomListPostsArgs is defined by the Google connector.
type ClassroomListPostsArgs = classroom.ClassroomListPostsArgs

type ClassroomListPostsTool struct {
	client *classroom.Service
}

func NewClassroomListPostsTool(client *classroom.Service) *ClassroomListPostsTool {
	return &ClassroomListPostsTool{client: client}
}

func (t *ClassroomListPostsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "classroom_list_posts",
		Category:    "workspace",
		Description: "Lists all posts in a Google Classroom course (announcements, study materials, and assignments) in one unified chronological feed with attached materials. Assignment posts include `due_date`, `has_deadline`, `submission_state`, and `submitted`.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"course_id": {"type": "string", "description": "Google Classroom course ID"},
				"limit": {"type": "integer", "description": "Maximum total posts to return (default: 20, max: 100)"}
			},
			"required": ["course_id"]
		}`,
		PromptUsageTip:     "Primary Classroom lookup tool: fetches announcements, classwork materials, and assignments together so teacher posts and attachments are never missed regardless of category. Pass the returned 'id' as item_id to classroom_download_materials. For assignment posts, skip `submitted: true` items and do not repeatedly surface undated work (`has_deadline: false`) unless the user asks.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *ClassroomListPostsTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args classroom.ClassroomListPostsArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments for classroom_list_posts: %v", err)), nil
		}
	}

	result, err := t.client.ListClassroomPosts(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}
