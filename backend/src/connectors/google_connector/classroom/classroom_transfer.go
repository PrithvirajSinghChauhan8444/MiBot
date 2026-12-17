package classroom

import (
	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/drive"
	"assistant/src/connectors/google_connector/internal/shared"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

type classroomMaterial struct {
	DriveFile *struct {
		DriveFile struct {
			ID            string `json:"id"`
			Title         string `json:"title"`
			AlternateLink string `json:"alternateLink"`
		} `json:"driveFile"`
	} `json:"driveFile,omitempty"`
	Link *struct {
		URL   string `json:"url"`
		Title string `json:"title"`
	} `json:"link,omitempty"`
	YouTubeVideo *struct {
		ID            string `json:"id"`
		Title         string `json:"title"`
		AlternateLink string `json:"alternateLink"`
	} `json:"youtubeVideo,omitempty"`
	Form *struct {
		FormURL string `json:"formUrl"`
		Title   string `json:"title"`
	} `json:"form,omitempty"`
}

type classroomSubmissionRef struct {
	CourseID     string
	CourseworkID string
	SubmissionID string
}

func summarizeSingleMaterial(m classroomMaterial) (ClassroomMaterialSummary, bool) {
	switch {
	case m.DriveFile != nil:
		df := m.DriveFile.DriveFile
		return ClassroomMaterialSummary{
			Type:  "drive_file",
			ID:    df.ID,
			Title: df.Title,
			URL:   df.AlternateLink,
		}, true
	case m.Link != nil:
		return ClassroomMaterialSummary{
			Type:  "link",
			Title: m.Link.Title,
			URL:   m.Link.URL,
		}, true
	case m.YouTubeVideo != nil:
		return ClassroomMaterialSummary{
			Type:  "youtube_video",
			ID:    m.YouTubeVideo.ID,
			Title: m.YouTubeVideo.Title,
			URL:   m.YouTubeVideo.AlternateLink,
		}, true
	case m.Form != nil:
		return ClassroomMaterialSummary{
			Type:  "form",
			Title: m.Form.Title,
			URL:   m.Form.FormURL,
		}, true
	default:
		return ClassroomMaterialSummary{}, false
	}
}

func summarizeClassroomMaterials(raw []classroomMaterial) []ClassroomMaterialSummary {
	if len(raw) == 0 {
		return nil
	}
	out := make([]ClassroomMaterialSummary, 0, len(raw))
	for _, m := range raw {
		if summary, ok := summarizeSingleMaterial(m); ok {
			out = append(out, summary)
		}
	}
	return out
}

// ClassroomDownloadMaterialsArgs defines parameters for classroom_download_materials.
type ClassroomDownloadMaterialsArgs struct {
	Account        string `json:"account,omitempty"`
	CourseID       string `json:"course_id"`
	ItemID         string `json:"item_id,omitempty"`
	CourseworkID   string `json:"coursework_id,omitempty"`
	MaterialID     string `json:"material_id,omitempty"`
	AnnouncementID string `json:"announcement_id,omitempty"`
	Filename       string `json:"filename,omitempty"`
	FileID         string `json:"file_id,omitempty"`
	DestinationDir string `json:"destination_dir,omitempty"`
}

// ClassroomSubmitAssignmentArgs defines parameters for classroom_submit_assignment.
type ClassroomSubmitAssignmentArgs struct {
	Account             string   `json:"account,omitempty"`
	CourseID            string   `json:"course_id"`
	CourseworkID        string   `json:"coursework_id"`
	AttachmentFilePaths []string `json:"attachment_file_paths,omitempty"`
	DriveFileIDs        []string `json:"drive_file_ids,omitempty"`
	Links               []string `json:"links,omitempty"`
	TurnIn              *bool    `json:"turn_in,omitempty"`
}

// DownloadClassroomMaterials downloads materials attached to a Classroom item.
func (s *Service) DownloadClassroomMaterials(ctx context.Context, args ClassroomDownloadMaterialsArgs) (any, error) {
	itemKey, err := normalizeMaterialTarget(&args)
	if err != nil {
		return nil, err
	}

	title, materials, err := fetchClassroomMaterials(ctx, s.client, args)
	if err != nil {
		return nil, err
	}
	if len(materials) == 0 {
		return map[string]any{
			"title":      title,
			"downloaded": []any{},
			"links":      []any{},
			"message":    "No attached materials found.",
		}, nil
	}

	destDir, err := resolveClassroomDestDir(s.client, args.DestinationDir, itemKey)
	if err != nil {
		return nil, err
	}

	downloaded, linkNotes, warnings := downloadMaterialItems(ctx, s.client, s.drive, args, itemKey, destDir, materials)
	linksFile := ""
	if len(linkNotes) > 0 {
		linksFile = writeMaterialLinksIndex(destDir, title, linkNotes)
	}

	vaultIndexPath := ""
	for i := range downloaded {
		if idxPath, idxErr := shared.RecordDownloadedFileInVault(s.client.VaultDir(), shared.DownloadIndexRecord{
			Section:   "Google Classroom",
			Filename:  filepath.Base(downloaded[i].SavedPath),
			SavedPath: downloaded[i].SavedPath,
			SizeHuman: downloaded[i].SizeHuman,
			Account:   args.Account,
			Reference: fmt.Sprintf("course: %s, item: %s", args.CourseID, itemKey),
		}); idxErr == nil {
			downloaded[i].VaultIndexPath = idxPath
			vaultIndexPath = idxPath
		}
	}

	return map[string]any{
		"title":            title,
		"destination_dir":  destDir,
		"downloaded":       downloaded,
		"links":            linkNotes,
		"links_file":       linksFile,
		"vault_index_path": vaultIndexPath,
		"warnings":         warnings,
	}, nil
}

// SubmitClassroomAssignment attaches files/links to a submission and optionally turns it in.
func (s *Service) SubmitClassroomAssignment(ctx context.Context, args ClassroomSubmitAssignmentArgs) (any, error) {
	courseID := strings.TrimSpace(args.CourseID)
	cwID := strings.TrimSpace(args.CourseworkID)
	if courseID == "" || cwID == "" {
		return nil, fmt.Errorf("'course_id' and 'coursework_id' are required")
	}

	turnIn := args.TurnIn == nil || *args.TurnIn
	if err := validateSubmissionInputs(args, turnIn); err != nil {
		return nil, err
	}

	submissionID, state, err := fetchStudentSubmissionID(ctx, s.client, args.Account, courseID, cwID)
	if err != nil {
		return nil, err
	}
	if strings.EqualFold(state, "TURNED_IN") {
		return nil, fmt.Errorf("submission %q is already TURNED_IN; unsubmit/reclaim it in Google Classroom before modifying attachments", submissionID)
	}

	attachments, uploadedFiles, err := prepareSubmissionAttachments(ctx, s.client, s.drive, args)
	if err != nil {
		return nil, err
	}

	subRef := classroomSubmissionRef{CourseID: courseID, CourseworkID: cwID, SubmissionID: submissionID}
	if len(attachments) > 0 {
		if err := modifySubmissionAttachments(ctx, s.client, args.Account, subRef, attachments); err != nil {
			return nil, err
		}
	}

	finalState, status := state, "attachments_added"
	if turnIn {
		if err := turnInSubmission(ctx, s.client, args.Account, subRef); err != nil {
			return nil, err
		}
		finalState, status = "TURNED_IN", "turned_in"
	}

	return map[string]any{
		"status":         status,
		"course_id":      courseID,
		"coursework_id":  cwID,
		"submission_id":  submissionID,
		"state":          finalState,
		"turned_in":      turnIn,
		"uploaded_files": uploadedFiles,
		"attached_count": len(attachments),
	}, nil
}

func normalizeMaterialTarget(args *ClassroomDownloadMaterialsArgs) (string, error) {
	args.CourseID = strings.TrimSpace(args.CourseID)
	args.ItemID = strings.TrimSpace(args.ItemID)
	args.CourseworkID = strings.TrimSpace(args.CourseworkID)
	args.MaterialID = strings.TrimSpace(args.MaterialID)
	args.AnnouncementID = strings.TrimSpace(args.AnnouncementID)
	if args.CourseID == "" {
		return "", fmt.Errorf("'course_id' is required")
	}

	selected := shared.FilterNonEmptyStrings([]string{args.ItemID, args.CourseworkID, args.MaterialID, args.AnnouncementID})
	if len(selected) == 0 {
		return "", fmt.Errorf("'course_id' and an item identifier ('item_id', 'coursework_id', 'announcement_id', or 'material_id') are required")
	}
	if len(selected) > 1 {
		return "", fmt.Errorf("provide only one of 'item_id', 'coursework_id', 'announcement_id', or 'material_id'")
	}
	return selected[0], nil
}

func fetchClassroomMaterials(ctx context.Context, client *googleconnector.GoogleClient, args ClassroomDownloadMaterialsArgs) (string, []classroomMaterial, error) {
	endpoints := buildMaterialLookupEndpoints(client.ClassroomBaseURL(), args)
	return fetchClassroomItemWithFallback(ctx, client, args.Account, args.CourseID, endpoints)
}

func buildMaterialLookupEndpoints(baseURL string, args ClassroomDownloadMaterialsArgs) []string {
	courseEsc := url.PathEscape(args.CourseID)
	var itemID, preferred string
	switch {
	case args.ItemID != "":
		itemID, preferred = args.ItemID, "announcements"
	case args.AnnouncementID != "":
		itemID, preferred = args.AnnouncementID, "announcements"
	case args.MaterialID != "":
		itemID, preferred = args.MaterialID, "courseWorkMaterials"
	default:
		itemID, preferred = args.CourseworkID, "courseWork"
	}

	itemEsc := url.PathEscape(itemID)
	categories := []string{preferred}
	for _, cat := range []string{"courseWork", "announcements", "courseWorkMaterials"} {
		if cat != preferred {
			categories = append(categories, cat)
		}
	}

	endpoints := make([]string, 0, len(categories))
	for _, cat := range categories {
		endpoints = append(endpoints, fmt.Sprintf("%s/courses/%s/%s/%s", baseURL, courseEsc, cat, itemEsc))
	}
	return endpoints
}

func resolveClassroomDestDir(client *googleconnector.GoogleClient, rawDir, itemKey string) (string, error) {
	target := strings.TrimSpace(rawDir)
	if target == "" {
		return shared.ResolveSystemDownloadsDir(client.DownloadsBase(), "Classroom", shared.SanitizeDownloadFilename(itemKey, "materials"))
	}
	expanded, err := shared.ExpandLocalPath(target)
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(expanded, 0755); err != nil {
		return "", fmt.Errorf("failed creating destination directory %q: %w", expanded, err)
	}
	return expanded, nil
}

func matchesMaterialFilter(summary ClassroomMaterialSummary, wantName, wantID string) bool {
	cleanID := strings.TrimSpace(wantID)
	cleanName := strings.TrimSpace(wantName)
	if cleanID == "" && cleanName == "" {
		return true
	}
	if cleanID != "" && summary.ID != cleanID {
		return false
	}
	if cleanName != "" && !strings.EqualFold(summary.Title, cleanName) {
		return false
	}
	return true
}

func downloadMaterialItems(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	driveSvc *drive.Service,
	args ClassroomDownloadMaterialsArgs,
	itemKey, destDir string,
	materials []classroomMaterial,
) ([]drive.DriveDownloadResult, []ClassroomMaterialSummary, []string) {
	var downloaded []drive.DriveDownloadResult
	var links []ClassroomMaterialSummary
	var warnings []string

	for _, mat := range materials {
		summary, ok := summarizeSingleMaterial(mat)
		if !ok || !matchesMaterialFilter(summary, args.Filename, args.FileID) {
			continue
		}
		if summary.Type == "drive_file" {
			res, err := driveSvc.DownloadDriveFile(ctx, drive.DriveDownloadArgs{
				Account:              args.Account,
				FileID:               summary.ID,
				LocalDestinationPath: destDir + string(filepath.Separator),
				SkipVaultIndex:       true,
			})
			if err != nil {
				warnings = append(warnings, fmt.Sprintf("Drive file %s (%s): %v", summary.Title, summary.ID, err))
				continue
			}
			downloaded = append(downloaded, *res)
			continue
		}
		links = append(links, summary)
	}
	if len(downloaded) == 0 && len(links) == 0 && len(warnings) == 0 && (strings.TrimSpace(args.Filename) != "" || strings.TrimSpace(args.FileID) != "") {
		warnings = append(warnings, fmt.Sprintf("No material matched filter (filename=%q, file_id=%q) in item %s", args.Filename, args.FileID, itemKey))
	}
	return downloaded, links, warnings
}

func writeMaterialLinksIndex(destDir, title string, links []ClassroomMaterialSummary) string {
	var buf strings.Builder
	buf.WriteString(fmt.Sprintf("# Classroom Links: %s\n\n", title))
	for _, l := range links {
		name := l.Title
		if name == "" {
			name = l.Type
		}
		buf.WriteString(fmt.Sprintf("- [%s] %s: %s\n", l.Type, name, l.URL))
	}
	target := filepath.Join(destDir, "materials_links.md")
	if _, err := shared.AtomicWriteFromReader(target, strings.NewReader(buf.String())); err != nil {
		return ""
	}
	return target
}

// ClassroomSubmitAssignmentTool uploads local files to Drive, attaches them to a student submission, and optionally turns it in.
func validateSubmissionInputs(args ClassroomSubmitAssignmentArgs, turnIn bool) error {
	filePaths := shared.FilterNonEmptyStrings(args.AttachmentFilePaths)
	driveIDs := shared.FilterNonEmptyStrings(args.DriveFileIDs)
	links := shared.FilterNonEmptyStrings(args.Links)

	if len(filePaths) == 0 && len(driveIDs) == 0 && len(links) == 0 && !turnIn {
		return fmt.Errorf("provide at least one attachment, Drive file ID, or link, or set turn_in=true")
	}
	for _, rawPath := range filePaths {
		if _, _, err := drive.ValidateLocalUploadFile(rawPath); err != nil {
			return err
		}
	}
	for _, rawURL := range links {
		if err := validateSubmissionLinkURL(rawURL); err != nil {
			return err
		}
	}
	return nil
}

func validateSubmissionLinkURL(rawURL string) error {
	parsed, err := url.ParseRequestURI(strings.TrimSpace(rawURL))
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return fmt.Errorf("invalid submission link %q: must be an http:// or https:// URL", rawURL)
	}
	return nil
}

func fetchStudentSubmissionID(ctx context.Context, client *googleconnector.GoogleClient, account, courseID, courseworkID string) (string, string, error) {
	endpoint := fmt.Sprintf("%s/courses/%s/courseWork/%s/studentSubmissions?userId=me",
		client.ClassroomBaseURL(), url.PathEscape(courseID), url.PathEscape(courseworkID))

	var data struct {
		StudentSubmissions []struct {
			ID    string `json:"id"`
			State string `json:"state"`
		} `json:"studentSubmissions"`
	}
	if err := fetchClassroomJSON(ctx, client, account, endpoint, &data); err != nil {
		return "", "", err
	}
	if len(data.StudentSubmissions) == 0 {
		return "", "", fmt.Errorf("no student submission found for course %q coursework %q", courseID, courseworkID)
	}
	return data.StudentSubmissions[0].ID, data.StudentSubmissions[0].State, nil
}

func prepareSubmissionAttachments(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	driveSvc *drive.Service,
	args ClassroomSubmitAssignmentArgs,
) ([]map[string]any, []*drive.DriveFileItem, error) {
	var attachments []map[string]any
	var uploaded []*drive.DriveFileItem

	for _, rawPath := range shared.FilterNonEmptyStrings(args.AttachmentFilePaths) {
		item, err := driveSvc.UploadDriveFile(ctx, drive.DriveUploadArgs{
			Account:       args.Account,
			LocalFilePath: rawPath,
		})
		if err != nil {
			return nil, uploaded, fmt.Errorf("failed uploading %q to Drive: %w", rawPath, err)
		}
		uploaded = append(uploaded, item)
		attachments = append(attachments, map[string]any{
			"driveFile": map[string]string{"id": item.ID},
		})
	}

	for _, cleanID := range shared.FilterNonEmptyStrings(args.DriveFileIDs) {
		attachments = append(attachments, map[string]any{
			"driveFile": map[string]string{"id": strings.TrimSpace(cleanID)},
		})
	}

	for _, cleanURL := range shared.FilterNonEmptyStrings(args.Links) {
		attachments = append(attachments, map[string]any{
			"link": map[string]string{"url": strings.TrimSpace(cleanURL)},
		})
	}

	return attachments, uploaded, nil
}

func modifySubmissionAttachments(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account string,
	sub classroomSubmissionRef,
	attachments []map[string]any,
) error {
	endpoint := fmt.Sprintf("%s/courses/%s/courseWork/%s/studentSubmissions/%s:modifyAttachments",
		client.ClassroomBaseURL(),
		url.PathEscape(sub.CourseID),
		url.PathEscape(sub.CourseworkID),
		url.PathEscape(sub.SubmissionID),
	)
	bodyBytes, _ := json.Marshal(map[string]any{"addAttachments": attachments})
	resp, err := client.DoAuthorizedRequest(ctx, account, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return fmt.Errorf("failed attaching files to submission: %w", err)
	}
	defer resp.Body.Close()

	return shared.DecodeJSONResponse(resp, "Google Classroom modifyAttachments", nil)
}

func turnInSubmission(ctx context.Context, client *googleconnector.GoogleClient, account string, sub classroomSubmissionRef) error {
	endpoint := fmt.Sprintf("%s/courses/%s/courseWork/%s/studentSubmissions/%s:turnIn",
		client.ClassroomBaseURL(),
		url.PathEscape(sub.CourseID),
		url.PathEscape(sub.CourseworkID),
		url.PathEscape(sub.SubmissionID),
	)
	resp, err := client.DoAuthorizedRequest(ctx, account, http.MethodPost, endpoint, bytes.NewReader([]byte("{}")))
	if err != nil {
		return fmt.Errorf("failed turning in assignment: %w", err)
	}
	defer resp.Body.Close()

	return shared.DecodeJSONResponse(resp, "Google Classroom turnIn", nil)
}
