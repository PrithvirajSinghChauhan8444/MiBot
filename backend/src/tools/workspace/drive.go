package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// DriveListArgs is defined by the Google connector.
type DriveListArgs = googleconnector.DriveListArgs

type DriveListTool struct {
	client *googleconnector.GoogleClient
}

func NewDriveListTool(client *googleconnector.GoogleClient) *DriveListTool {
	return &DriveListTool{client: client}
}

func (t *DriveListTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "drive_list",
		Category:    "workspace",
		Description: "Lists or searches files and folders on Google Drive.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the Google account"},
				"query": {"type": "string", "description": "Optional Drive search query (e.g. \"name contains 'report'\" or \"mimeType = 'application/vnd.google-apps.folder'\")"},
				"folder_id": {"type": "string", "description": "Optional parent folder ID to list files inside"},
				"limit": {"type": "integer", "description": "Maximum files to return (default: 20, max: 100)"}
			}
		}`,
		PromptUsageTip:     "Use drive_list to browse Google Drive folders, find file IDs for download/deletion, or locate destination folder IDs for upload.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *DriveListTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.DriveListArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments for drive_list: %v", err)), nil
		}
	}

	result, err := t.client.ListDriveFiles(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}

// DriveCreateFolderArgs is defined by the Google connector.
type DriveCreateFolderArgs = googleconnector.DriveCreateFolderArgs

type DriveCreateFolderTool struct {
	client *googleconnector.GoogleClient
}

func NewDriveCreateFolderTool(client *googleconnector.GoogleClient) *DriveCreateFolderTool {
	return &DriveCreateFolderTool{client: client}
}

func (t *DriveCreateFolderTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "drive_create_folder",
		Category:    "workspace",
		Description: "Creates a new folder on Google Drive, optionally inside a parent folder.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the Google account"},
				"folder_name": {"type": "string", "description": "Name of the folder to create"},
				"parent_folder_id": {"type": "string", "description": "Optional parent folder ID"}
			},
			"required": ["folder_name"]
		}`,
		PromptUsageTip:     "Use drive_create_folder before drive_upload when organizing uploaded files into a new Drive folder.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *DriveCreateFolderTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.DriveCreateFolderArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for drive_create_folder: %v", err)), nil
	}

	result, err := t.client.CreateDriveFolder(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}

// DriveDeleteArgs is defined by the Google connector.
type DriveDeleteArgs = googleconnector.DriveDeleteArgs

type DriveDeleteTool struct {
	client *googleconnector.GoogleClient
}

func NewDriveDeleteTool(client *googleconnector.GoogleClient) *DriveDeleteTool {
	return &DriveDeleteTool{client: client}
}

func (t *DriveDeleteTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "drive_delete",
		Category:    "workspace",
		Description: "Moves a Google Drive file or folder to Trash (default) or permanently deletes it.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the Google account"},
				"file_id": {"type": "string", "description": "Google Drive file or folder ID"},
				"permanent": {"type": "boolean", "description": "If true, permanently deletes instead of moving to Trash (default: false)"}
			},
			"required": ["file_id"]
		}`,
		PromptUsageTip:     "Use drive_delete only when explicitly asked to remove a Google Drive file. Prefer permanent=false (Trash) unless permanent deletion is required.",
		Risk:               tools.RiskHigh,
		RequiredCapability: "workspace:write",
	}
}

func (t *DriveDeleteTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.DriveDeleteArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for drive_delete: %v", err)), nil
	}

	result, err := t.client.DeleteDriveFile(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}

// DriveGetAboutArgs is defined by the Google connector.
type DriveGetAboutArgs = googleconnector.DriveGetAboutArgs

type DriveGetAboutTool struct {
	client *googleconnector.GoogleClient
}

func NewDriveGetAboutTool(client *googleconnector.GoogleClient) *DriveGetAboutTool {
	return &DriveGetAboutTool{client: client}
}

func (t *DriveGetAboutTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "drive_get_about",
		Category:    "workspace",
		Description: "Retrieves Google Drive user info and storage quota usage/free space.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the Google account"}
			}
		}`,
		PromptUsageTip:     "Use drive_get_about to check available Google Drive storage space and authenticated user details.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *DriveGetAboutTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.DriveGetAboutArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments for drive_get_about: %v", err)), nil
		}
	}

	result, err := t.client.GetDriveAbout(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}
