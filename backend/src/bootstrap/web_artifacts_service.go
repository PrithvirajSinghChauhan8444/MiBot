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

	"assistant/src/adapters/web"
	"assistant/src/notify"
)

type webArtifactsService struct {
	mu           sync.Mutex
	artifactsDir string
	notifier     notify.Notifier
	metaPath     string
}

func newWebArtifactsService(stack *Stack) *webArtifactsService {
	if stack == nil {
		return nil
	}
	return &webArtifactsService{
		artifactsDir: stack.Config.ArtifactsDir,
		notifier:     stack.Notifier,
		metaPath:     filepath.Join(stack.Config.WorkspaceDir, "data", "artifacts_meta.json"),
	}
}

func (s *webArtifactsService) ListArtifacts(_ context.Context) ([]web.WebArtifact, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if err := os.MkdirAll(s.artifactsDir, 0755); err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(s.artifactsDir)
	if err != nil {
		return nil, err
	}
	sharedMap := s.readSharedMap()

	var items []web.WebArtifact
	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() || strings.HasPrefix(name, ".") {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			continue
		}
		items = append(items, web.WebArtifact{
			ID:               name,
			Title:            formatArtifactTitle(name),
			Filename:         name,
			Kind:             classifyArtifactKind(name),
			SizeBytes:        info.Size(),
			SizeLabel:        formatByteSize(info.Size()),
			CreatedAt:        info.ModTime().UTC().Format(time.RFC3339),
			Summary:          fmt.Sprintf("Saved artifact (%s)", formatByteSize(info.Size())),
			SourceHelper:     inferArtifactHelper(name),
			SharedToTelegram: sharedMap[name],
		})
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

	sharedMap := s.readSharedMap()
	sharedMap[cleanID] = true
	_ = writeJSONAtomic(s.metaPath, sharedMap)
	s.mu.Unlock()

	if s.notifier != nil {
		_, _ = s.notifier.SendToast(ctx, notify.ToastRequest{
			Title: "Artifact Ready for Telegram",
			Body:  fmt.Sprintf("Dispatched %s (%s)", cleanID, formatByteSize(info.Size())),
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
