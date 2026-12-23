package tools

import (
	"os"
	"path/filepath"
	"strings"
)

// OptionalPath returns the first trimmed path from variadic constructor arguments, or "".
func OptionalPath(values []string) string {
	if len(values) == 0 {
		return ""
	}
	return strings.TrimSpace(values[0])
}

// ExpandHomePath expands a leading "~" or "~/" into the current user's home directory.
func ExpandHomePath(rawPath string) (string, error) {
	trimmed := strings.TrimSpace(rawPath)
	if trimmed == "~" || strings.HasPrefix(trimmed, "~/") {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		if trimmed == "~" {
			return home, nil
		}
		return filepath.Join(home, trimmed[2:]), nil
	}
	return trimmed, nil
}

// ResolveWorkingPath resolves empty, ".", or relative paths against baseDir when provided.
// Explicit absolute paths and "~/" paths preserve their explicit target location.
func ResolveWorkingPath(rawPath, baseDir string) (string, error) {
	expanded, err := ExpandHomePath(rawPath)
	if err != nil {
		return "", err
	}

	cleanBase := strings.TrimSpace(baseDir)
	if cleanBase != "" {
		if expandedBase, baseErr := ExpandHomePath(cleanBase); baseErr == nil {
			cleanBase = filepath.Clean(expandedBase)
		} else {
			cleanBase = filepath.Clean(cleanBase)
		}
	}

	if expanded == "" || expanded == "." {
		if cleanBase != "" {
			return cleanBase, nil
		}
		return ".", nil
	}

	cleanPath := filepath.Clean(expanded)
	if filepath.IsAbs(cleanPath) || cleanBase == "" {
		return cleanPath, nil
	}

	return filepath.Join(cleanBase, cleanPath), nil
}
