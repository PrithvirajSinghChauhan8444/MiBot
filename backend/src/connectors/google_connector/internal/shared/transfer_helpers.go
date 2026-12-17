package shared

import (
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

func ClampPageLimit(limit, defaultLimit, maxLimit int) int {
	if limit <= 0 {
		return defaultLimit
	}
	if limit > maxLimit {
		return maxLimit
	}
	return limit
}

func DecodeJSONResponse(resp *http.Response, service string, target any) error {
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return fmt.Errorf("%s", ReadAPIError(resp, service))
	}
	if target == nil {
		return nil
	}
	if err := json.NewDecoder(resp.Body).Decode(target); err != nil {
		return fmt.Errorf("failed decoding %s response: %w", service, err)
	}
	return nil
}

func ExpandLocalPath(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", fmt.Errorf("file path cannot be empty")
	}
	if trimmed == "~" || strings.HasPrefix(trimmed, "~/") {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", fmt.Errorf("failed to resolve home directory: %w", err)
		}
		if trimmed == "~" {
			return home, nil
		}
		trimmed = filepath.Join(home, trimmed[2:])
	}
	abs, err := filepath.Abs(filepath.Clean(trimmed))
	if err != nil {
		return "", fmt.Errorf("failed to resolve absolute path for %q: %w", raw, err)
	}
	return abs, nil
}

func ResolveSystemDownloadsDir(baseOverride string, subparts ...string) (string, error) {
	var base string
	if strings.TrimSpace(baseOverride) != "" {
		resolved, err := ExpandLocalPath(baseOverride)
		if err != nil {
			return "", err
		}
		base = resolved
	} else if xdg := strings.TrimSpace(os.Getenv("XDG_DOWNLOAD_DIR")); xdg != "" {
		if strings.Contains(xdg, "$HOME") {
			if home, err := os.UserHomeDir(); err == nil {
				xdg = strings.ReplaceAll(xdg, "$HOME", home)
			}
		}
		resolved, err := ExpandLocalPath(xdg)
		if err == nil {
			base = resolved
		}
	}
	if base == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", fmt.Errorf("failed to resolve home directory for system Downloads: %w", err)
		}
		base = filepath.Join(home, "Downloads")
	}

	parts := append([]string{base}, subparts...)
	target := filepath.Join(parts...)
	if err := os.MkdirAll(target, 0755); err != nil {
		return "", fmt.Errorf("failed to create downloads directory %q: %w", target, err)
	}
	return target, nil
}

func SanitizeDownloadFilename(name, fallback string) string {
	cleaned := strings.ReplaceAll(strings.TrimSpace(name), "\\", "/")
	base := filepath.Base(cleaned)
	if base == "" || base == "." || base == ".." || base == "/" {
		return fallback
	}
	return strings.Map(func(r rune) rune {
		if r < 32 || r == 127 || r == '/' || r == '\\' {
			return '_'
		}
		return r
	}, base)
}

func ensureUniqueFilePath(candidate string) string {
	if _, err := os.Stat(candidate); os.IsNotExist(err) {
		return candidate
	}
	dir := filepath.Dir(candidate)
	base := filepath.Base(candidate)
	ext := filepath.Ext(base)
	stem := strings.TrimSuffix(base, ext)
	for i := 1; i < 10000; i++ {
		next := filepath.Join(dir, fmt.Sprintf("%s (%d)%s", stem, i, ext))
		if _, err := os.Stat(next); os.IsNotExist(err) {
			return next
		}
	}
	return candidate
}

// ResolveDestinationFilePath resolves a destination file path, applying collision-free naming
// whenever the target is a directory or the default download folder.

func ResolveDestinationFilePath(destPath, defaultDir, defaultFilename string) (string, error) {
	safeName := SanitizeDownloadFilename(defaultFilename, "downloaded_file")
	target := strings.TrimSpace(destPath)
	if target == "" {
		baseDir, err := ExpandLocalPath(defaultDir)
		if err != nil {
			return "", err
		}
		if err := os.MkdirAll(baseDir, 0755); err != nil {
			return "", fmt.Errorf("failed to create destination directory %q: %w", baseDir, err)
		}
		return ensureUniqueFilePath(filepath.Join(baseDir, safeName)), nil
	}

	expanded, err := ExpandLocalPath(target)
	if err != nil {
		return "", err
	}

	info, statErr := os.Stat(expanded)
	if (statErr == nil && info.IsDir()) || strings.HasSuffix(target, "/") || strings.HasSuffix(target, string(filepath.Separator)) {
		if err := os.MkdirAll(expanded, 0755); err != nil {
			return "", fmt.Errorf("failed to create destination directory %q: %w", expanded, err)
		}
		return ensureUniqueFilePath(filepath.Join(expanded, safeName)), nil
	}

	if err := os.MkdirAll(filepath.Dir(expanded), 0755); err != nil {
		return "", fmt.Errorf("failed to create parent directory for %q: %w", expanded, err)
	}
	return expanded, nil
}

func EnsureExtension(path, ext string, forceAppend bool) string {
	if ext == "" || strings.HasSuffix(strings.ToLower(path), strings.ToLower(ext)) {
		return path
	}
	if forceAppend || filepath.Ext(path) == "" {
		return path + ext
	}
	return path
}

func AtomicWriteFromReader(destPath string, src io.Reader) (int64, error) {
	dir := filepath.Dir(destPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return 0, fmt.Errorf("failed to create destination directory: %w", err)
	}

	tmp, err := os.CreateTemp(dir, ".tmp_ws_*")
	if err != nil {
		return 0, fmt.Errorf("failed to create temp file: %w", err)
	}
	tmpName := tmp.Name()
	defer func() {
		_ = os.Remove(tmpName)
	}()

	written, copyErr := io.Copy(tmp, src)
	closeErr := tmp.Close()
	if copyErr != nil {
		return 0, fmt.Errorf("failed writing downloaded data: %w", copyErr)
	}
	if closeErr != nil {
		return 0, fmt.Errorf("failed closing temp file: %w", closeErr)
	}
	if err := os.Rename(tmpName, destPath); err != nil {
		return 0, fmt.Errorf("failed finalizing file %q: %w", destPath, err)
	}
	return written, nil
}

func ReadAPIError(resp *http.Response, service string) string {
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 8192))
	return fmt.Sprintf("%s API error (%d): %s", service, resp.StatusCode, strings.TrimSpace(string(body)))
}

func FormatByteSize(sizeBytes int64) string {
	if sizeBytes < 0 {
		return "0 B"
	}
	val := float64(sizeBytes)
	units := []string{"B", "KB", "MB", "GB", "TB"}
	for _, unit := range units {
		if val < 1024.0 || unit == "TB" {
			if unit == "B" {
				return fmt.Sprintf("%d B", sizeBytes)
			}
			return fmt.Sprintf("%.2f %s", val, unit)
		}
		val /= 1024.0
	}
	return fmt.Sprintf("%d B", sizeBytes)
}

func DetectFileMimeType(path string, sample []byte) string {
	if extType := mime.TypeByExtension(filepath.Ext(path)); extType != "" {
		return extType
	}
	if len(sample) > 0 {
		return http.DetectContentType(sample)
	}
	return "application/octet-stream"
}

func FilterNonEmptyStrings(items []string) []string {
	var out []string
	for _, item := range items {
		if strings.TrimSpace(item) != "" {
			out = append(out, item)
		}
	}
	return out
}

// Int64Ptr returns a pointer to v.
func Int64Ptr(v int64) *int64 {
	return &v
}

// CollectUniqueIDs merges a single ID with a list, trimming and de-duplicating.
func CollectUniqueIDs(single string, many []string) []string {
	seen := make(map[string]bool)
	var ids []string
	add := func(raw string) {
		trimmed := strings.TrimSpace(raw)
		if trimmed != "" && !seen[trimmed] {
			seen[trimmed] = true
			ids = append(ids, trimmed)
		}
	}
	add(single)
	for _, id := range many {
		add(id)
	}
	return ids
}
