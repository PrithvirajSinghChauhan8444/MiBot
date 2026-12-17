package drive

import (
	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/internal/shared"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

const (
	defaultDrivePageLimit = 20
	maxDrivePageLimit     = 100
)

// DriveFileItem represents metadata for a Google Drive file or folder.
type DriveFileItem struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	MimeType     string   `json:"mime_type"`
	Size         string   `json:"size,omitempty"`
	SizeHuman    string   `json:"size_human,omitempty"`
	ModifiedTime string   `json:"modified_time,omitempty"`
	Parents      []string `json:"parents,omitempty"`
	WebViewLink  string   `json:"web_view_link,omitempty"`
}

// DriveListArgs defines parameters for drive_list.
type DriveListArgs struct {
	Account  string `json:"account,omitempty"`
	Query    string `json:"query,omitempty"`
	FolderID string `json:"folder_id,omitempty"`
	Limit    int    `json:"limit,omitempty"`
}

// DriveCreateFolderArgs defines parameters for drive_create_folder.
type DriveCreateFolderArgs struct {
	Account        string `json:"account,omitempty"`
	FolderName     string `json:"folder_name"`
	ParentFolderID string `json:"parent_folder_id,omitempty"`
}

// DriveDeleteArgs defines parameters for drive_delete.
type DriveDeleteArgs struct {
	Account   string `json:"account,omitempty"`
	FileID    string `json:"file_id"`
	Permanent bool   `json:"permanent,omitempty"`
}

// DriveGetAboutArgs defines parameters for drive_get_about.
type DriveGetAboutArgs struct {
	Account string `json:"account,omitempty"`
}

// ListDriveFiles lists or searches Drive files.
func (s *Service) ListDriveFiles(ctx context.Context, args DriveListArgs) (any, error) {
	items, err := fetchDriveFileList(ctx, s.client, args)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"count": len(items),
		"files": items,
	}, nil
}

// CreateDriveFolder creates a Drive folder.
func (s *Service) CreateDriveFolder(ctx context.Context, args DriveCreateFolderArgs) (any, error) {
	folderName := strings.TrimSpace(args.FolderName)
	if folderName == "" {
		return nil, fmt.Errorf("'folder_name' is required")
	}

	payload := map[string]any{
		"name":     folderName,
		"mimeType": "application/vnd.google-apps.folder",
	}
	if pid := strings.TrimSpace(args.ParentFolderID); pid != "" {
		payload["parents"] = []string{pid}
	}

	bodyBytes, _ := json.Marshal(payload)
	endpoint := fmt.Sprintf("%s/files?fields=id,name,mimeType,parents,webViewLink", s.client.DriveBaseURL())
	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, fmt.Errorf("failed to create Drive folder: %v", err)
	}
	defer resp.Body.Close()

	var created DriveFileItem
	if err := shared.DecodeJSONResponse(resp, "Google Drive", &created); err != nil {
		return nil, err
	}
	return map[string]any{
		"status": "created",
		"folder": created,
	}, nil
}

// DeleteDriveFile trashes or permanently deletes a Drive file.
func (s *Service) DeleteDriveFile(ctx context.Context, args DriveDeleteArgs) (any, error) {
	fileID := strings.TrimSpace(args.FileID)
	if fileID == "" {
		return nil, fmt.Errorf("'file_id' is required")
	}

	endpoint := fmt.Sprintf("%s/files/%s", s.client.DriveBaseURL(), url.PathEscape(fileID))
	var resp *http.Response
	var err error
	if args.Permanent {
		resp, err = s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodDelete, endpoint, nil)
	} else {
		patchBody, _ := json.Marshal(map[string]bool{"trashed": true})
		resp, err = s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodPatch, endpoint, bytes.NewReader(patchBody))
	}
	if err != nil {
		return nil, fmt.Errorf("failed to delete Drive file: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNoContent {
		return nil, errors.New(shared.ReadAPIError(resp, "Google Drive"))
	}

	action := "trashed"
	if args.Permanent {
		action = "permanently_deleted"
	}
	return map[string]any{
		"status":  action,
		"file_id": fileID,
	}, nil
}

// GetDriveAbout returns Drive user info and storage quota.
func (s *Service) GetDriveAbout(ctx context.Context, args DriveGetAboutArgs) (any, error) {
	endpoint := fmt.Sprintf("%s/about?fields=storageQuota,user", s.client.DriveBaseURL())
	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to query Drive about info: %v", err)
	}
	defer resp.Body.Close()

	var about struct {
		User struct {
			DisplayName  string `json:"displayName"`
			EmailAddress string `json:"emailAddress"`
		} `json:"user"`
		StorageQuota struct {
			Limit             string `json:"limit"`
			Usage             string `json:"usage"`
			UsageInDrive      string `json:"usageInDrive"`
			UsageInDriveTrash string `json:"usageInDriveTrash"`
		} `json:"storageQuota"`
	}
	if err := shared.DecodeJSONResponse(resp, "Google Drive", &about); err != nil {
		return nil, err
	}

	limit, _ := strconv.ParseInt(about.StorageQuota.Limit, 10, 64)
	usage, _ := strconv.ParseInt(about.StorageQuota.Usage, 10, 64)
	inDrive, _ := strconv.ParseInt(about.StorageQuota.UsageInDrive, 10, 64)
	inTrash, _ := strconv.ParseInt(about.StorageQuota.UsageInDriveTrash, 10, 64)
	free := max(int64(0), limit-usage)

	return map[string]any{
		"user": map[string]string{
			"display_name":  about.User.DisplayName,
			"email_address": about.User.EmailAddress,
		},
		"storage": map[string]any{
			"limit":                shared.FormatByteSize(limit),
			"usage_total":          shared.FormatByteSize(usage),
			"usage_in_drive":       shared.FormatByteSize(inDrive),
			"usage_in_drive_trash": shared.FormatByteSize(inTrash),
			"free_space":           shared.FormatByteSize(free),
			"limit_bytes":          limit,
			"usage_bytes":          usage,
			"free_space_bytes":     free,
		},
	}, nil
}

func fetchDriveFileList(ctx context.Context, client *googleconnector.GoogleClient, args DriveListArgs) ([]DriveFileItem, error) {
	params := url.Values{}
	params.Set("pageSize", strconv.Itoa(shared.ClampPageLimit(args.Limit, defaultDrivePageLimit, maxDrivePageLimit)))
	params.Set("fields", "nextPageToken,files(id,name,mimeType,size,modifiedTime,parents,webViewLink)")
	params.Set("orderBy", "folder,modifiedTime desc")
	if q := buildDriveListQuery(args.Query, args.FolderID); q != "" {
		params.Set("q", q)
	}

	endpoint := fmt.Sprintf("%s/files?%s", client.DriveBaseURL(), params.Encode())
	resp, err := client.DoAuthorizedRequest(ctx, args.Account, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to query Google Drive: %w", err)
	}
	defer resp.Body.Close()

	var raw struct {
		Files []struct {
			ID           string   `json:"id"`
			Name         string   `json:"name"`
			MimeType     string   `json:"mimeType"`
			Size         string   `json:"size"`
			ModifiedTime string   `json:"modifiedTime"`
			Parents      []string `json:"parents"`
			WebViewLink  string   `json:"webViewLink"`
		} `json:"files"`
	}
	if err := shared.DecodeJSONResponse(resp, "Google Drive", &raw); err != nil {
		return nil, err
	}

	items := make([]DriveFileItem, 0, len(raw.Files))
	for _, f := range raw.Files {
		item := DriveFileItem{
			ID:           f.ID,
			Name:         f.Name,
			MimeType:     f.MimeType,
			Size:         f.Size,
			ModifiedTime: f.ModifiedTime,
			Parents:      f.Parents,
			WebViewLink:  f.WebViewLink,
		}
		if sz, err := strconv.ParseInt(f.Size, 10, 64); err == nil && sz > 0 {
			item.SizeHuman = shared.FormatByteSize(sz)
		}
		items = append(items, item)
	}
	return items, nil
}

func buildDriveListQuery(query, folderID string) string {
	var clauses []string
	trimmedQ := strings.TrimSpace(query)
	if trimmedQ != "" {
		clauses = append(clauses, "("+trimmedQ+")")
	}
	trimmedFolder := strings.TrimSpace(folderID)
	if trimmedFolder != "" {
		escaped := strings.ReplaceAll(trimmedFolder, "'", "\\'")
		clauses = append(clauses, fmt.Sprintf("'%s' in parents", escaped))
	}
	if !strings.Contains(strings.ToLower(trimmedQ), "trashed") {
		clauses = append(clauses, "trashed = false")
	}
	return strings.Join(clauses, " and ")
}
