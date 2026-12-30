package browser

import (
	"encoding/json"
	"net"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

const assistantProfileDefault = "assistant-profile"

// normalizeViewportSize returns an empty string for auto/native modes so Playwright
// follows the real window size instead of emulating a fixed viewport.
func normalizeViewportSize(raw string) string {
	value := strings.ToLower(strings.TrimSpace(raw))
	switch value {
	case "", "auto", "native", "none", "window":
		return ""
	default:
		return strings.TrimSpace(raw)
	}
}

// browserConfigFile mirrors optional runtime settings in browser_config.json.
type browserConfigFile struct {
	Headless            *bool  `json:"headless"`
	ViewportSize        string `json:"viewport_size"`
	CDPURL              string `json:"cdp_url"`
	SlowMoMS            int    `json:"slow_mo_ms"`
	ActionTimeoutMS     int    `json:"action_timeout_ms"`
	NavigationTimeoutMS int    `json:"navigation_timeout_ms"`
	OutputMaxSizeBytes  int64  `json:"output_max_size_bytes"`
}

func loadBrowserConfigFile() browserConfigFile {
	candidates := []string{
		os.Getenv("BROWSER_CONFIG_PATH"),
		"src/agents/browser/browser_config.json",
		"backend/src/agents/browser/browser_config.json",
		"../src/agents/browser/browser_config.json",
		"../../src/agents/browser/browser_config.json",
	}
	var cfg browserConfigFile
	for _, path := range candidates {
		if strings.TrimSpace(path) == "" {
			continue
		}
		data, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		if err := json.Unmarshal(data, &cfg); err == nil {
			return cfg
		}
	}
	return cfg
}

// tryLoadDotEnv attempts to parse key-value pairs from .env files if not already exported.
func tryLoadDotEnv() {
	paths := []string{".env", "config/.env", "../config/.env", "../../config/.env"}
	for _, p := range paths {
		data, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		for _, line := range strings.Split(string(data), "\n") {
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			line = strings.TrimPrefix(line, "export ")
			parts := strings.SplitN(line, "=", 2)
			if len(parts) != 2 {
				continue
			}
			key := strings.TrimSpace(parts[0])
			val := strings.Trim(strings.TrimSpace(parts[1]), `"'`)
			if key != "" && os.Getenv(key) == "" {
				_ = os.Setenv(key, val)
			}
		}
		return
	}
}

var browserSearchCandidates = map[string][]string{
	"brave": {
		"brave",
		"brave-browser",
		"/usr/bin/brave",
		"/usr/bin/brave-browser",
		"/opt/brave.com/brave/brave-browser",
		"/snap/bin/brave",
	},
	"chrome": {
		"google-chrome-stable",
		"google-chrome",
		"chrome",
		"/usr/bin/google-chrome-stable",
		"/usr/bin/google-chrome",
		"/opt/google/chrome/google-chrome",
	},
	"chromium": {
		"chromium",
		"chromium-browser",
		"/usr/bin/chromium",
		"/usr/lib/chromium/chromium",
		"/usr/bin/chromium-browser",
		"/snap/bin/chromium",
	},
}

var browserPriority = []string{"brave", "chrome", "chromium"}

// resolveBrowser detects and validates executable paths for brave, chrome, or chromium.
// If the configured browser is missing, it falls back to the first installed browser.
func resolveBrowser(browserType string) (resolvedType string, executablePath string) {
	bType := strings.ToLower(strings.TrimSpace(browserType))
	if bType == "google-chrome" {
		bType = "chrome"
	}
	if bType != "" && bType != "auto" {
		if exe := findBrowserExe(browserSearchCandidates[bType]); exe != "" {
			return bType, exe
		}
	}
	for _, typ := range browserPriority {
		if exe := findBrowserExe(browserSearchCandidates[typ]); exe != "" {
			return typ, exe
		}
	}
	return "chromium", ""
}

func findBrowserExe(candidates []string) string {
	for _, cand := range candidates {
		if strings.Contains(cand, "/") {
			if info, err := os.Stat(cand); err == nil && !info.IsDir() && info.Mode()&0o111 != 0 {
				return cand
			}
			continue
		}
		if path, err := exec.LookPath(cand); err == nil {
			return path
		}
	}
	return ""
}

// resolveUserDataDir computes the persistent profile directory path for the assistant.
func resolveUserDataDir(browserType, profileName, explicitDir string) string {
	if strings.TrimSpace(explicitDir) != "" {
		return expandHome(strings.TrimSpace(explicitDir))
	}
	pName := strings.TrimSpace(profileName)
	if pName == "" {
		pName = assistantProfileDefault
	}
	home, err := os.UserHomeDir()
	if err != nil {
		home = "."
	}
	return filepath.Join(home, ".config", browserType+"-"+pName)
}

func resolveBrowserOutputDir(workspaceDir string) string {
	if explicit := strings.TrimSpace(os.Getenv("BROWSER_OUTPUT_DIR")); explicit != "" {
		return expandHome(explicit)
	}
	if ws := strings.TrimSpace(workspaceDir); ws != "" {
		return filepath.Join(expandHome(ws), "artifacts", "browser")
	}
	if cfgDir, err := os.UserConfigDir(); err == nil && cfgDir != "" {
		return filepath.Join(cfgDir, "ai_assistant", "browser")
	}
	return filepath.Join(os.TempDir(), "ai_assistant_browser")
}

func expandHome(path string) string {
	if strings.HasPrefix(path, "~/") {
		if home, err := os.UserHomeDir(); err == nil {
			return filepath.Join(home, strings.TrimPrefix(path, "~/"))
		}
	}
	return path
}

// isCDPOpen checks whether a Chrome DevTools Protocol endpoint accepts TCP connections.
func isCDPOpen(cdpURL string) bool {
	cdpURL = strings.TrimSpace(cdpURL)
	if cdpURL == "" {
		return false
	}
	hostPort := strings.TrimPrefix(strings.TrimPrefix(cdpURL, "http://"), "https://")
	if parsed, err := url.Parse(cdpURL); err == nil && parsed.Host != "" {
		hostPort = parsed.Host
	}
	hostPort = strings.TrimSuffix(hostPort, "/")
	if !strings.Contains(hostPort, ":") {
		hostPort += ":9222"
	}
	conn, err := net.DialTimeout("tcp", hostPort, 500*time.Millisecond)
	if err != nil {
		return false
	}
	_ = conn.Close()
	return true
}

func hasDisplay() bool {
	return strings.TrimSpace(os.Getenv("DISPLAY")) != "" || strings.TrimSpace(os.Getenv("WAYLAND_DISPLAY")) != ""
}

// resolveOutputFilename maps a model-supplied relative filename into the browser
// artifacts directory so explicit screenshots never write into the repo root.
func (c *PlaywrightMCPClient) resolveOutputFilename(name string) string {
	name = strings.TrimSpace(name)
	if name == "" {
		return ""
	}
	c.mu.Lock()
	dir := c.outputDir
	c.mu.Unlock()
	if dir == "" {
		dir = resolveBrowserOutputDir("")
	}
	expanded := expandHome(name)
	if filepath.IsAbs(expanded) {
		_ = os.MkdirAll(filepath.Dir(expanded), 0o755)
		return expanded
	}
	clean := filepath.Clean(expanded)
	if clean == ".." || strings.HasPrefix(clean, ".."+string(filepath.Separator)) {
		clean = filepath.Base(clean)
	}
	dest := filepath.Join(dir, clean)
	_ = os.MkdirAll(filepath.Dir(dest), 0o755)
	return dest
}
