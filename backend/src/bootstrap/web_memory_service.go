package bootstrap

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"assistant/src/adapters/web"
	"assistant/src/telemetry"
	"github.com/google/uuid"
	_ "modernc.org/sqlite"
)

type webMemoryService struct {
	mu         sync.Mutex
	memoryDir  string
	dbPath     string
	operations *telemetry.OperationMetrics
}

func newWebMemoryService(stack *Stack) *webMemoryService {
	if stack == nil {
		return nil
	}
	memDir := resolveMemoryDir(stack.Config)
	svc := &webMemoryService{
		memoryDir: memDir,
		dbPath:    filepath.Join(memDir, "storage", "memories.db"),
	}
	if stack.Telemetry != nil {
		svc.operations = stack.Telemetry.Operations
	}
	return svc
}

func (s *webMemoryService) beginOp(categories []string, name, operation string) func(error) {
	if s == nil || s.operations == nil {
		return func(error) {}
	}
	started := time.Now()
	return func(err error) {
		status := telemetry.OperationStatusOK
		if err != nil {
			status = telemetry.OperationStatusError
		}
		s.operations.Record(telemetry.OperationEvent{
			Categories: categories,
			Name:       name,
			Operation:  operation,
			Status:     status,
			DurationMs: time.Since(started).Milliseconds(),
		})
	}
}

func expandUserPath(raw string) string {
	p := strings.TrimSpace(os.ExpandEnv(raw))
	if p == "~" || strings.HasPrefix(p, "~/") {
		if home, err := os.UserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
			if p == "~" {
				return home
			}
			return filepath.Join(home, p[2:])
		}
	}
	return p
}

func resolveMemoryDir(cfg Config) string {
	if envMem := expandUserPath(os.Getenv("AI_ASSISTANT_MEMORY_DIR")); envMem != "" {
		return envMem
	}
	raw := readJSONMapOrEmpty(filepath.Join(ResolveConfigDir(cfg.ConfigDir), "system.json"))
	if memDirRaw, ok := raw["memory_dir"].(string); ok && strings.TrimSpace(memDirRaw) != "" {
		memDir := expandUserPath(memDirRaw)
		if !isRepoRelativeWorkspace(memDir) {
			if !filepath.IsAbs(memDir) && strings.TrimSpace(cfg.WorkspaceDir) != "" {
				return filepath.Join(cfg.WorkspaceDir, memDir)
			}
			return memDir
		}
	}
	return filepath.Join(cfg.WorkspaceDir, "Memory")
}

func (s *webMemoryService) openMemoryDB() (*sql.DB, error) {
	if err := os.MkdirAll(filepath.Dir(s.dbPath), 0755); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", s.dbPath)
	if err != nil {
		return nil, err
	}
	const schema = `
	CREATE TABLE IF NOT EXISTS episodic_memories (
		auto_id INTEGER PRIMARY KEY AUTOINCREMENT,
		id TEXT UNIQUE NOT NULL,
		content TEXT NOT NULL,
		category TEXT NOT NULL,
		tags TEXT DEFAULT '[]',
		source_session_id TEXT,
		source_turn_id TEXT,
		confidence REAL DEFAULT 1.0,
		embedding_dim INTEGER NOT NULL DEFAULT 0,
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL,
		is_active INTEGER DEFAULT 1,
		supersedes TEXT,
		version INTEGER DEFAULT 1,
		deletion_reason TEXT
	);`
	if _, err := db.Exec(schema); err != nil {
		_ = db.Close()
		return nil, err
	}
	return db, nil
}

func (s *webMemoryService) ListEntries(ctx context.Context) (result []web.WebMemoryEntry, retErr error) {
	finish := s.beginOp([]string{"memory", "read"}, "web_memory", "list_entries")
	defer func() { finish(retErr) }()
	s.mu.Lock()
	defer s.mu.Unlock()

	db, err := s.openMemoryDB()
	if err != nil {
		return nil, err
	}
	defer db.Close()

	rows, err := db.QueryContext(ctx, `
		SELECT id, content, category, COALESCE(source_session_id, ''), updated_at
		FROM episodic_memories
		WHERE COALESCE(is_active, 1) = 1
		ORDER BY updated_at DESC
		LIMIT 200`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]web.WebMemoryEntry, 0)
	for rows.Next() {
		var id, content, category, source string
		var updatedUnix int64
		if err := rows.Scan(&id, &content, &category, &source, &updatedUnix); err != nil {
			return nil, err
		}
		title, detail := splitMemoryTitleDetail(content)
		out = append(out, web.WebMemoryEntry{
			ID:        id,
			Tier:      normalizeMemoryTier(category),
			Title:     title,
			Detail:    detail,
			Source:    formatMemorySource(source),
			UpdatedAt: formatUnixTimestamp(updatedUnix),
		})
	}
	return out, rows.Err()
}

func (s *webMemoryService) CreateEntry(ctx context.Context, tier, title, detail string) (result *web.WebMemoryEntry, retErr error) {
	finish := s.beginOp([]string{"memory", "write", "db_update"}, "web_memory", "create_entry")
	defer func() { finish(retErr) }()
	s.mu.Lock()
	defer s.mu.Unlock()

	cleanTier := normalizeMemoryTier(tier)
	cleanTitle := strings.TrimSpace(title)
	cleanDetail := strings.TrimSpace(detail)
	content := cleanTitle + ": " + cleanDetail

	if synced, ok := s.createViaPythonStore(ctx, cleanTier, content); ok {
		return &web.WebMemoryEntry{
			ID:        synced.ID,
			Tier:      cleanTier,
			Title:     cleanTitle,
			Detail:    cleanDetail,
			Source:    "Added via Web UI",
			UpdatedAt: formatUnixTimestamp(synced.UpdatedAt),
		}, nil
	}

	db, err := s.openMemoryDB()
	if err != nil {
		return nil, err
	}
	defer db.Close()

	id := "mem_" + uuid.NewString()[:8]
	nowMs := time.Now().UTC().UnixMilli()

	_, err = db.ExecContext(ctx, `
		INSERT INTO episodic_memories (id, content, category, tags, source_session_id, confidence, embedding_dim, created_at, updated_at, is_active)
		VALUES (?, ?, ?, '[]', 'web_ui', 1.0, 0, ?, ?, 1)`,
		id, content, cleanTier, nowMs, nowMs)
	if err != nil {
		return nil, err
	}

	return &web.WebMemoryEntry{
		ID:        id,
		Tier:      cleanTier,
		Title:     cleanTitle,
		Detail:    cleanDetail,
		Source:    "Added via Web UI",
		UpdatedAt: formatUnixTimestamp(nowMs),
	}, nil
}

func (s *webMemoryService) DeleteEntry(ctx context.Context, id string) (retErr error) {
	finish := s.beginOp([]string{"memory", "write", "db_update"}, "web_memory", "delete_entry")
	defer func() { finish(retErr) }()
	s.mu.Lock()
	defer s.mu.Unlock()

	cleanID := strings.TrimSpace(id)
	if deleted, handled := s.deleteViaPythonStore(ctx, cleanID); handled {
		if !deleted {
			return web.ErrMemoryItemNotFound
		}
		return nil
	}

	db, err := s.openMemoryDB()
	if err != nil {
		return err
	}
	defer db.Close()

	res, err := db.ExecContext(ctx, `
		UPDATE episodic_memories
		SET is_active = 0, deletion_reason = 'deleted_via_web', updated_at = ?
		WHERE id = ? AND COALESCE(is_active, 1) = 1`,
		time.Now().UTC().UnixMilli(), cleanID)
	if err != nil {
		return err
	}
	affected, _ := res.RowsAffected()
	if affected == 0 {
		return web.ErrMemoryItemNotFound
	}
	return nil
}

func (s *webMemoryService) ListVaultDocs(_ context.Context) (result []web.WebVaultDocument, retErr error) {
	finish := s.beginOp([]string{"memory", "read"}, "web_memory_vault", "list_docs")
	defer func() { finish(retErr) }()
	s.mu.Lock()
	defer s.mu.Unlock()

	if err := os.MkdirAll(s.memoryDir, 0755); err != nil {
		return nil, err
	}

	docs := make([]web.WebVaultDocument, 0)
	err := filepath.WalkDir(s.memoryDir, func(path string, d os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return nil
		}
		name := d.Name()
		if d.IsDir() {
			if path != s.memoryDir && strings.HasPrefix(name, ".") {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.HasPrefix(name, ".") || !strings.HasSuffix(strings.ToLower(name), ".md") {
			return nil
		}
		rel, err := filepath.Rel(s.memoryDir, path)
		if err != nil {
			return nil
		}
		relID := filepath.ToSlash(rel)
		info, err := d.Info()
		if err != nil {
			return nil
		}
		content, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		docs = append(docs, web.WebVaultDocument{
			ID:          relID,
			Filename:    relID,
			Title:       formatVaultTitle(relID),
			Description: describeVaultFile(filepath.Base(relID)),
			UpdatedAt:   info.ModTime().UTC().Format(time.RFC3339),
			Content:     string(content),
		})
		return nil
	})
	if err != nil {
		return nil, err
	}
	sort.Slice(docs, func(i, j int) bool { return docs[i].Filename < docs[j].Filename })
	return docs, nil
}

func (s *webMemoryService) UpdateVaultDoc(_ context.Context, id, content string) (result *web.WebVaultDocument, retErr error) {
	finish := s.beginOp([]string{"memory", "write"}, "web_memory_vault", "update_doc")
	defer func() { finish(retErr) }()
	s.mu.Lock()
	defer s.mu.Unlock()

	cleanID := strings.TrimSpace(id)
	if cleanID == "" || !strings.HasSuffix(strings.ToLower(cleanID), ".md") {
		return nil, fmt.Errorf("%w: vault doc must be a .md filename", web.ErrInvalidMemoryPath)
	}
	target, ok := resolveSafeContainedPath(s.memoryDir, cleanID)
	if !ok {
		return nil, fmt.Errorf("%w: path escapes memory vault", web.ErrInvalidMemoryPath)
	}

	if err := os.MkdirAll(filepath.Dir(target), 0755); err != nil {
		return nil, err
	}
	tmp := target + ".tmp"
	if err := os.WriteFile(tmp, []byte(content), 0644); err != nil {
		return nil, err
	}
	if err := os.Rename(tmp, target); err != nil {
		return nil, err
	}

	return &web.WebVaultDocument{
		ID:          cleanID,
		Filename:    cleanID,
		Title:       formatVaultTitle(cleanID),
		Description: describeVaultFile(cleanID),
		UpdatedAt:   time.Now().UTC().Format(time.RFC3339),
		Content:     content,
	}, nil
}

func (s *webMemoryService) ListCuriosityQuestions(_ context.Context) (result []web.WebCuriosityQuestion, retErr error) {
	finish := s.beginOp([]string{"memory", "read"}, "web_memory", "list_curiosity")
	defer func() { finish(retErr) }()
	s.mu.Lock()
	defer s.mu.Unlock()

	answers := s.readCuriosityAnswers()
	questions := defaultCuriosityCatalog()
	for i := range questions {
		if ans, ok := answers[questions[i].ID]; ok {
			questions[i].AnsweredValue = ans
		}
	}
	return questions, nil
}

func (s *webMemoryService) AnswerCuriosityQuestion(ctx context.Context, id, answer string) (*web.WebCuriosityQuestion, error) {
	cleanID := strings.TrimSpace(id)
	cleanAns := strings.TrimSpace(answer)

	s.mu.Lock()
	questions := defaultCuriosityCatalog()
	var matched *web.WebCuriosityQuestion
	for i := range questions {
		if questions[i].ID == cleanID {
			matched = &questions[i]
			break
		}
	}
	if matched == nil {
		s.mu.Unlock()
		return nil, web.ErrMemoryItemNotFound
	}

	answers := s.readCuriosityAnswers()
	answers[cleanID] = cleanAns
	if err := writeJSONAtomic(filepath.Join(s.memoryDir, "curiosity_answers.json"), answers); err != nil {
		s.mu.Unlock()
		return nil, err
	}
	matched.AnsweredValue = cleanAns
	s.mu.Unlock()

	_, _ = s.CreateEntry(ctx, "preference", matched.Question, "Saved preference: "+cleanAns)
	return matched, nil
}

func (s *webMemoryService) readCuriosityAnswers() map[string]string {
	path := filepath.Join(s.memoryDir, "curiosity_answers.json")
	data, err := os.ReadFile(path)
	if err != nil {
		return map[string]string{}
	}
	var out map[string]string
	if err := json.Unmarshal(data, &out); err != nil || out == nil {
		return map[string]string{}
	}
	return out
}

func defaultCuriosityCatalog() []web.WebCuriosityQuestion {
	return []web.WebCuriosityQuestion{
		{
			ID:          "cur-focus-hours",
			Question:    "What time block should Me2 protect for deep focus without interruptions?",
			Context:     "Helps Productivity & Schedule helpers avoid booking meetings during peak work hours.",
			Suggestions: []string{"9:00 AM – 11:30 AM", "2:00 PM – 4:30 PM", "No fixed block"},
		},
		{
			ID:          "cur-tech-stack",
			Question:    "What are your preferred languages and package managers for coding tasks?",
			Context:     "Stored in tech_preferences.md so System & Research helpers match your workflow.",
			Suggestions: []string{"Go + TypeScript + Python (uv)", "Python + Node.js (pnpm)", "Rust + Go"},
		},
		{
			ID:          "cur-autonomy",
			Question:    "When organizing messy folders, should Me2 auto-sort into subfolders or stage a review plan first?",
			Context:     "Refines Files & Desktop autonomy rules.",
			Suggestions: []string{"Always show plan first", "Auto-sort Downloads only"},
		},
	}
}

func resolveSafeContainedPath(rootDir, relPath string) (string, bool) {
	absRoot, err := filepath.Abs(rootDir)
	if err != nil {
		return "", false
	}
	trimmed := strings.TrimSpace(relPath)
	if trimmed == "" {
		return "", false
	}
	normalized := filepath.FromSlash(strings.ReplaceAll(trimmed, "\\", "/"))
	clean := filepath.Clean(normalized)
	if clean == "." || clean == ".." || filepath.IsAbs(clean) || strings.HasPrefix(clean, ".."+string(filepath.Separator)) {
		return "", false
	}
	target := filepath.Join(absRoot, clean)
	rel, err := filepath.Rel(absRoot, target)
	if err != nil || rel == "." || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", false
	}
	return target, true
}

func normalizeMemoryTier(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "account", "accounts":
		return "account"
	case "fact", "facts", "episodic":
		return "fact"
	default:
		return "preference"
	}
}

func splitMemoryTitleDetail(content string) (string, string) {
	trimmed := strings.TrimSpace(content)
	if idx := strings.Index(trimmed, ":"); idx > 0 && idx < 64 {
		return strings.TrimSpace(trimmed[:idx]), strings.TrimSpace(trimmed[idx+1:])
	}
	if len(trimmed) > 56 {
		return trimmed[:56] + "…", trimmed
	}
	return trimmed, trimmed
}

func formatMemorySource(raw string) string {
	clean := strings.TrimSpace(raw)
	if clean == "" {
		return "Episodic Memory"
	}
	if clean == "web_ui" {
		return "Added via Web UI"
	}
	return "Session " + clean
}

func formatUnixTimestamp(ts int64) string {
	if ts <= 0 {
		return "Just now"
	}
	if ts >= 1_000_000_000_000 {
		return time.UnixMilli(ts).UTC().Format(time.RFC3339)
	}
	return time.Unix(ts, 0).UTC().Format(time.RFC3339)
}

func formatVaultTitle(filename string) string {
	base := strings.TrimSuffix(filename, filepath.Ext(filename))
	parts := strings.Split(base, "_")
	for i := range parts {
		if len(parts[i]) > 0 {
			parts[i] = strings.ToUpper(parts[i][:1]) + parts[i][1:]
		}
	}
	return strings.Join(parts, " ")
}

func describeVaultFile(filename string) string {
	switch strings.ToLower(filename) {
	case "profile.md":
		return "Your personal identity, goals, and assistant collaboration preferences."
	case "rules.md":
		return "Explicit rules, boundaries, and recurring constraints."
	case "tech_preferences.md":
		return "Preferred languages, tools, editors, and package managers."
	case "devices.md":
		return "Known computers, mobile devices, and local hardware."
	case "workflows.md":
		return "Saved daily routines and recurring multi-step workflows."
	default:
		return "Knowledge Vault Markdown document."
	}
}
