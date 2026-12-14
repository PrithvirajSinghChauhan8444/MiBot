package web

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

func newSPAHandler(enabled bool, staticDir string) http.Handler {
	if !enabled || strings.TrimSpace(staticDir) == "" {
		return nil
	}
	absRoot, err := filepath.Abs(staticDir)
	if err != nil {
		return nil
	}
	info, err := os.Stat(absRoot)
	if err != nil || !info.IsDir() {
		return nil
	}
	indexPath := filepath.Join(absRoot, "index.html")
	if _, err := os.Stat(indexPath); err != nil {
		return nil
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") || r.URL.Path == "/ws" {
			writeAPIError(w, http.StatusNotFound, "not_found", "endpoint not found")
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "method not allowed")
			return
		}

		cleaned := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if cleaned != "" {
			candidate, ok := resolveContainedPath(absRoot, filepath.FromSlash(cleaned))
			if ok {
				if stat, statErr := os.Stat(candidate); statErr == nil && !stat.IsDir() {
					http.ServeFile(w, r, candidate)
					return
				}
			}
		}

		http.ServeFile(w, r, indexPath)
	})
}

func resolveContainedPath(rootDir, relPath string) (string, bool) {
	target := filepath.Clean(filepath.Join(rootDir, relPath))
	rel, err := filepath.Rel(rootDir, target)
	if err != nil {
		return "", false
	}
	if rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", false
	}
	return target, true
}
