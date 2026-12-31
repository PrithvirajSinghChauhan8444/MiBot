package mcp

import (
	"os"
	"path/filepath"
	"strings"
)

// resolveRepoRootFromConfig locates the repository/workspace root that owns configDir.
func resolveRepoRootFromConfig(configDir string) string {
	if strings.TrimSpace(configDir) == "" {
		return ""
	}
	return findRepoRootUpward(configDir)
}

// detectRepoRoot locates the repository root from runtime context rather than relying
// on relative paths being valid for the Go process working directory.
func detectRepoRoot() string {
	if envCfg := strings.TrimSpace(os.Getenv("AI_ASSISTANT_CONFIG_DIR")); envCfg != "" {
		if abs, err := filepath.Abs(envCfg); err == nil {
			if root := findRepoRootUpward(abs); root != "" {
				return root
			}
		}
	}
	if cwd, err := os.Getwd(); err == nil {
		if root := findRepoRootUpward(cwd); root != "" {
			return root
		}
	}
	if executable, err := os.Executable(); err == nil {
		if root := findRepoRootUpward(filepath.Dir(executable)); root != "" {
			return root
		}
	}
	return ""
}

func findRepoRootUpward(start string) string {
	dir, err := filepath.Abs(start)
	if err != nil {
		return ""
	}
	for {
		if looksLikeRepoRoot(dir) {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return ""
		}
		dir = parent
	}
}

func looksLikeRepoRoot(dir string) bool {
	for _, marker := range []string{".git", "go.work"} {
		if _, err := os.Stat(filepath.Join(dir, marker)); err == nil {
			return true
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "backend", "go.mod")); err == nil {
		return true
	}
	return false
}

// resolveServerPath resolves a config-declared relative path against the repository
// root first so behavior does not depend on the Go process cwd (repo root, backend/,
// or a package test directory).
func resolveServerPath(path, rootDir string) string {
	if path == "" || filepath.IsAbs(path) || strings.HasPrefix(path, "-") {
		return path
	}
	if strings.TrimSpace(rootDir) == "" {
		rootDir = detectRepoRoot()
	}
	if rootDir != "" {
		candidate := filepath.Join(rootDir, path)
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
	}
	if _, err := os.Stat(path); err == nil {
		if abs, err := filepath.Abs(path); err == nil {
			return abs
		}
		return path
	}
	// Explicit dot-relative entries such as .venv/bin/python are filesystem paths;
	// keep package names without a leading dot (e.g. @scope/pkg) untouched.
	if rootDir != "" && strings.HasPrefix(path, ".") {
		return filepath.Join(rootDir, path)
	}
	return path
}

func (s *StdioServer) resolveRootDir() string {
	if root := strings.TrimSpace(s.cfg.RootDir); root != "" {
		return root
	}
	return detectRepoRoot()
}
