package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"mime"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"assistant/src/adapters/telegram"
	"assistant/src/adapters/web"
	"assistant/src/notify"
)

type webArtifactsService struct {
	mu             sync.Mutex
	artifactsDir   string
	notifier       notify.Notifier
	metaPath       string
	telegramSender func(ctx context.Context, filePath, caption string) error
}

func newWebArtifactsService(stack *Stack) *webArtifactsService {
	if stack == nil {
		return nil
	}
	return &webArtifactsService{
		artifactsDir:   stack.Config.ArtifactsDir,
		notifier:       stack.Notifier,
		metaPath:       filepath.Join(stack.Config.WorkspaceDir, "data", "artifacts_meta.json"),
		telegramSender: defaultSendArtifactToTelegram,
	}
}

func defaultSendArtifactToTelegram(ctx context.Context, filePath, caption string) error {
	cfg := telegram.LoadConfigFromEnv()
	if strings.TrimSpace(cfg.Token) == "" || len(cfg.AllowedUserIDs) == 0 {
		return fmt.Errorf("%w: set TELEGRAM_BOT_TOKEN and TELEGRAM_ALLOWED_USER_IDS", web.ErrTelegramNotConfigured)
	}
	client := telegram.NewHTTPBotClient(cfg.Token, nil)
	if strings.TrimSpace(cfg.APIURL) != "" {
		client.SetBaseURL(strings.TrimSpace(cfg.APIURL))
	}
	if _, err := client.SendDocumentWithConfirmation(ctx, cfg.AllowedUserIDs[0], filePath, caption); err != nil {
		return fmt.Errorf("telegram delivery failed: %w", err)
	}
	return nil
}

func (s *webArtifactsService) ListArtifacts(_ context.Context) ([]web.WebArtifact, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if err := os.MkdirAll(s.artifactsDir, 0755); err != nil {
		return nil, err
	}
	sharedMap := s.readSharedMap()

	items := make([]web.WebArtifact, 0)
	err := filepath.WalkDir(s.artifactsDir, func(path string, d os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		name := d.Name()
		if d.IsDir() {
			if path != s.artifactsDir && strings.HasPrefix(name, ".") {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.HasPrefix(name, ".") {
			return nil
		}
		rel, err := filepath.Rel(s.artifactsDir, path)
		if err != nil {
			return nil
		}
		relID := filepath.ToSlash(rel)
		info, err := d.Info()
		if err != nil {
			return nil
		}
		items = append(items, web.WebArtifact{
			ID:               relID,
			Title:            formatArtifactTitle(filepath.Base(relID)),
			Filename:         filepath.Base(relID),
			Kind:             classifyArtifactKind(relID),
			SizeBytes:        info.Size(),
			SizeLabel:        formatByteSize(info.Size()),
			CreatedAt:        info.ModTime().UTC().Format(time.RFC3339),
			Summary:          fmt.Sprintf("Saved artifact (%s)", formatByteSize(info.Size())),
			SourceHelper:     inferArtifactHelper(relID),
			SharedToTelegram: sharedMap[relID],
		})
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Slice(items, func(i, j int) bool { return items[i].CreatedAt > items[j].CreatedAt })
	return items, nil
}

func (s *webArtifactsService) ReadArtifact(_ context.Context, id string) (*web.WebArtifactContent, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	target, cleanID, err := s.resolveArtifactPath(id)
	if err != nil {
		return nil, err
	}
	info, err := os.Stat(target)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, web.ErrArtifactNotFound
		}
		return nil, err
	}
	if info.IsDir() {
		return nil, web.ErrInvalidArtifactPath
	}

	data, err := os.ReadFile(target)
	if err != nil {
		return nil, err
	}

	ctype := mime.TypeByExtension(filepath.Ext(cleanID))
	if ctype == "" {
		ctype = "text/plain; charset=utf-8"
	}

	sharedMap := s.readSharedMap()
	return &web.WebArtifactContent{
		Artifact: web.WebArtifact{
			ID:               cleanID,
			Title:            formatArtifactTitle(cleanID),
			Filename:         cleanID,
			Kind:             classifyArtifactKind(cleanID),
			SizeBytes:        info.Size(),
			SizeLabel:        formatByteSize(info.Size()),
			CreatedAt:        info.ModTime().UTC().Format(time.RFC3339),
			Summary:          fmt.Sprintf("Saved artifact (%s)", formatByteSize(info.Size())),
			SourceHelper:     inferArtifactHelper(cleanID),
			SharedToTelegram: sharedMap[cleanID],
		},
		ContentType: ctype,
		Data:        data,
	}, nil
}

func (s *webArtifactsService) UpdateArtifact(_ context.Context, id string, content []byte) (*web.WebArtifact, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	target, cleanID, err := s.resolveArtifactPath(id)
	if err != nil {
		return nil, err
	}
	info, err := os.Stat(target)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, web.ErrArtifactNotFound
		}
		return nil, err
	}
	if info.IsDir() {
		return nil, web.ErrInvalidArtifactPath
	}
	if !isEditableArtifactFile(cleanID) {
		return nil, web.ErrArtifactNotEditable
	}
	if err := writeArtifactFileAtomic(target, content, info.Mode().Perm()); err != nil {
		return nil, err
	}
	updatedInfo, err := os.Stat(target)
	if err != nil {
		return nil, err
	}
	sharedMap := s.readSharedMap()
	return &web.WebArtifact{
		ID:               cleanID,
		Title:            formatArtifactTitle(cleanID),
		Filename:         filepath.Base(cleanID),
		Kind:             classifyArtifactKind(cleanID),
		SizeBytes:        updatedInfo.Size(),
		SizeLabel:        formatByteSize(updatedInfo.Size()),
		CreatedAt:        updatedInfo.ModTime().UTC().Format(time.RFC3339),
		Summary:          fmt.Sprintf("Saved artifact (%s)", formatByteSize(updatedInfo.Size())),
		SourceHelper:     inferArtifactHelper(cleanID),
		SharedToTelegram: sharedMap[cleanID],
	}, nil
}

func isEditableArtifactFile(name string) bool {
	ext := strings.ToLower(filepath.Ext(name))
	switch ext {
	case ".txt", ".md", ".markdown", ".json", ".html", ".htm", ".css",
		".js", ".jsx", ".ts", ".tsx", ".py", ".go", ".rs", ".java",
		".c", ".h", ".cpp", ".hpp", ".cs", ".sh", ".bash", ".zsh",
		".yml", ".yaml", ".toml", ".ini", ".xml", ".svg", ".csv",
		".sql", ".excalidraw", ".mermaid", ".log":
		return true
	}
	ctype := strings.ToLower(mime.TypeByExtension(ext))
	return strings.HasPrefix(ctype, "text/")
}

func writeArtifactFileAtomic(target string, data []byte, perm os.FileMode) error {
	tmp, err := os.CreateTemp(filepath.Dir(target), ".artifact-edit-*")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	cleanup := func() {
		_ = tmp.Close()
		_ = os.Remove(tmpPath)
	}
	if _, err := tmp.Write(data); err != nil {
		cleanup()
		return err
	}
	if err := tmp.Chmod(perm); err != nil {
		cleanup()
		return err
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	if err := os.Rename(tmpPath, target); err != nil {
		_ = os.Remove(tmpPath)
		return err
	}
	return nil
}

func (s *webArtifactsService) ShareToTelegram(ctx context.Context, id string) (*web.WebArtifact, error) {
	s.mu.Lock()
	target, cleanID, err := s.resolveArtifactPath(id)
	if err != nil {
		s.mu.Unlock()
		return nil, err
	}
	info, err := os.Stat(target)
	if err != nil {
		s.mu.Unlock()
		if os.IsNotExist(err) {
			return nil, web.ErrArtifactNotFound
		}
		return nil, err
	}
	sender := s.telegramSender
	s.mu.Unlock()

	if sender == nil {
		sender = defaultSendArtifactToTelegram
	}
	caption := fmt.Sprintf("%s (%s)", formatArtifactTitle(cleanID), formatByteSize(info.Size()))
	if err := sender(ctx, target, caption); err != nil {
		return nil, err
	}

	s.mu.Lock()
	sharedMap := s.readSharedMap()
	sharedMap[cleanID] = true
	if err := writeJSONAtomic(s.metaPath, sharedMap); err != nil {
		s.mu.Unlock()
		return nil, err
	}
	s.mu.Unlock()

	if s.notifier != nil {
		_, _ = s.notifier.SendToast(ctx, notify.ToastRequest{
			Title: "Artifact Sent to Telegram",
			Body:  fmt.Sprintf("Sent %s (%s)", cleanID, formatByteSize(info.Size())),
		})
	}

	return &web.WebArtifact{
		ID:               cleanID,
		Title:            formatArtifactTitle(cleanID),
		Filename:         cleanID,
		Kind:             classifyArtifactKind(cleanID),
		SizeBytes:        info.Size(),
		SizeLabel:        formatByteSize(info.Size()),
		CreatedAt:        info.ModTime().UTC().Format(time.RFC3339),
		Summary:          fmt.Sprintf("Saved artifact (%s)", formatByteSize(info.Size())),
		SourceHelper:     inferArtifactHelper(cleanID),
		SharedToTelegram: true,
	}, nil
}

func (s *webArtifactsService) resolveArtifactPath(id string) (string, string, error) {
	cleanID := strings.TrimSpace(id)
	if cleanID == "" {
		return "", "", web.ErrInvalidArtifactPath
	}
	target, ok := resolveSafeContainedPath(s.artifactsDir, cleanID)
	if !ok {
		return "", "", fmt.Errorf("%w: %q escapes artifacts_dir", web.ErrInvalidArtifactPath, id)
	}
	return target, cleanID, nil
}

func (s *webArtifactsService) readSharedMap() map[string]bool {
	data, err := os.ReadFile(s.metaPath)
	if err != nil {
		return map[string]bool{}
	}
	var out map[string]bool
	if err := json.Unmarshal(data, &out); err != nil || out == nil {
		return map[string]bool{}
	}
	return out
}

func classifyArtifactKind(name string) string {
	lower := strings.ToLower(name)
	switch {
	case strings.HasSuffix(lower, ".excalidraw"), strings.HasSuffix(lower, ".svg"), strings.HasSuffix(lower, ".png"), strings.HasSuffix(lower, ".mermaid"):
		return "diagram"
	case strings.HasSuffix(lower, ".wav"), strings.HasSuffix(lower, ".mp3"), strings.Contains(lower, "transcript"):
		return "transcript"
	case strings.HasSuffix(lower, ".pdf"), strings.HasSuffix(lower, ".docx"), strings.HasSuffix(lower, ".xlsx"), strings.HasSuffix(lower, ".csv"):
		return "document"
	default:
		return "report"
	}
}

func inferArtifactHelper(name string) string {
	switch classifyArtifactKind(name) {
	case "diagram":
		return "summarizer"
	case "transcript", "document":
		return "system"
	default:
		return "research"
	}
}

func formatArtifactTitle(filename string) string {
	base := strings.TrimSuffix(filename, filepath.Ext(filename))
	replacer := strings.NewReplacer("_", " ", "-", " ")
	return strings.TrimSpace(replacer.Replace(base))
}

func formatByteSize(size int64) string {
	if size < 1024 {
		return fmt.Sprintf("%d B", size)
	}
	if size < 1024*1024 {
		return fmt.Sprintf("%.1f KB", float64(size)/1024.0)
	}
	return fmt.Sprintf("%.1f MB", float64(size)/(1024.0*1024.0))
}
