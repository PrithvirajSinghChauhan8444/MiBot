package bootstrap

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"assistant/src/bridge/supervisor"
)

type pythonMemoryResult struct {
	ID        string `json:"id"`
	UpdatedAt int64  `json:"updated_at"`
	Deleted   bool   `json:"deleted"`
}

func (s *webMemoryService) indexPath() string {
	return filepath.Join(filepath.Dir(s.dbPath), "faiss_index.bin")
}

func (s *webMemoryService) runPythonMemoryOp(ctx context.Context, script string, args ...string) ([]byte, bool) {
	root := supervisor.FindBackendRoot()
	pyBin := supervisor.FindPythonBinary(root)
	if pyBin == "" {
		return nil, false
	}
	if abs, err := filepath.Abs(pyBin); err == nil {
		pyBin = abs
	}

	opCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	cmdArgs := append([]string{"-c", script}, args...)
	cmd := exec.CommandContext(opCtx, pyBin, cmdArgs...)
	cmd.Dir = root
	cmd.Env = append(os.Environ(), "PYTHONPATH="+root)
	out, err := cmd.Output()
	if err != nil {
		return nil, false
	}
	return out, true
}

func (s *webMemoryService) createViaPythonStore(ctx context.Context, category, content string) (pythonMemoryResult, bool) {
	const script = `import json, sys
from src.memory.storage.episodic_store import EpisodicMemoryStore
store = EpisodicMemoryStore(db_path=sys.argv[1], index_path=sys.argv[2])
rec = store.store_fact(content=sys.argv[3], category=sys.argv[4], source_session_id="web_ui")
print(json.dumps({"id": rec.id, "updated_at": rec.updated_at}))`
	out, ok := s.runPythonMemoryOp(ctx, script, s.dbPath, s.indexPath(), content, category)
	if !ok {
		return pythonMemoryResult{}, false
	}
	var res pythonMemoryResult
	if err := json.Unmarshal(out, &res); err != nil || strings.TrimSpace(res.ID) == "" {
		return pythonMemoryResult{}, false
	}
	return res, true
}

func (s *webMemoryService) deleteViaPythonStore(ctx context.Context, id string) (bool, bool) {
	const script = `import json, sys
from src.memory.storage.episodic_store import EpisodicMemoryStore
store = EpisodicMemoryStore(db_path=sys.argv[1], index_path=sys.argv[2])
deleted = store.delete(sys.argv[3], reason="deleted_via_web")
print(json.dumps({"deleted": bool(deleted)}))`
	out, ok := s.runPythonMemoryOp(ctx, script, s.dbPath, s.indexPath(), id)
	if !ok {
		return false, false
	}
	var res pythonMemoryResult
	if err := json.Unmarshal(out, &res); err != nil {
		return false, false
	}
	return res.Deleted, true
}
