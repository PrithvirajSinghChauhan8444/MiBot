package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// DriveDownloadArgs is defined by the Google connector.
type DriveDownloadArgs = googleconnector.DriveDownloadArgs

type DriveDownloadTool struct {
	client *googleconnector.GoogleClient
}

func NewDriveDownloadTool(client *googleconnector.GoogleClient) *DriveDownloadTool {
	return &DriveDownloadTool{client: client}
}

func (t *DriveDownloadTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "drive_download",
		Category:    "workspace",
		Description: "Downloads a file from Google Drive to disk, automatically exporting Google Docs/Sheets/Slides.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the Google account"},
				"file_id": {"type": "string", "description": "Google Drive file ID to download"},
				"local_destination_path": {"type": "string", "description": "Local file or directory path (default: ~/Downloads/Drive/)"},
				"export_format": {"type": "string", "description": "Optional export format for native Google Docs/Sheets/Slides: pdf, docx, xlsx, pptx, csv, txt, md"}
			},
			"required": ["file_id"]
		}`,
		PromptUsageTip:     "Use drive_download after finding a file_id with drive_list to save a file locally. Native Google Docs/Sheets/Slides are exported automatically.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:read",
	}
}

func (t *DriveDownloadTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.DriveDownloadArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for drive_download: %v", err)), nil
	}

	result, err := t.client.DownloadDriveFile(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}

// DriveUploadArgs is defined by the Google connector.
type DriveUploadArgs = googleconnector.DriveUploadArgs

type DriveUploadTool struct {
	client *googleconnector.GoogleClient
}

func NewDriveUploadTool(client *googleconnector.GoogleClient) *DriveUploadTool {
	return &DriveUploadTool{client: client}
}

func (t *DriveUploadTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "drive_upload",
		Category:    "workspace",
		Description: "Uploads a local file to Google Drive using resumable upload.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the Google account"},
				"local_file_path": {"type": "string", "description": "Local path of the file to upload"},
				"folder_id": {"type": "string", "description": "Optional target Google Drive parent folder ID"},
				"new_name": {"type": "string", "description": "Optional filename to assign in Google Drive"},
				"mime_type": {"type": "string", "description": "Optional MIME type override"}
			},
			"required": ["local_file_path"]
		}`,
		PromptUsageTip:     "Use drive_upload to upload a local file to Google Drive, optionally inside a specific folder_id.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *DriveUploadTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.DriveUploadArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for drive_upload: %v", err)), nil
	}

	uploaded, err := t.client.UploadDriveFile(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(map[string]any{
		"status": "uploaded",
		"file":   uploaded,
	})
}
