package fs

import (
	"os"
	"os/exec"
	"path/filepath"
)

// resolveRepoRoot finds the backend root containing go.mod.
func resolveRepoRoot() string {
	dir, err := os.Getwd()
	if err != nil {
		return "."
	}

	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir
		}
		if _, err := os.Stat(filepath.Join(dir, "backend", "go.mod")); err == nil {
			return filepath.Join(dir, "backend")
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return "."
}

// resolvePythonBinary finds the virtual environment python or falls back to system python.
func resolvePythonBinary() (string, string) {
	repoRoot := resolveRepoRoot()

	candidates := []string{
		filepath.Join(repoRoot, ".venv", "bin", "python"),
		filepath.Join(repoRoot, ".venv", "bin", "python3"),
		filepath.Join(repoRoot, "..", ".venv", "bin", "python"),
		filepath.Join(repoRoot, "..", ".venv", "bin", "python3"),
	}
	for _, c := range candidates {
		if _, err := os.Stat(c); err == nil {
			return c, repoRoot
		}
	}

	if sysPython, err := exec.LookPath("python3"); err == nil {
		return sysPython, repoRoot
	}

	return "python3", repoRoot
}
