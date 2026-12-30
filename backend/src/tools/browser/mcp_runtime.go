package browser

import (
	"io"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	maxMCPLineBytes       = 20 * 1024 * 1024
	defaultActionTimeout  = 15 * time.Second
	defaultCommandTimeout = 90 * time.Second
	startupTimeout        = 120 * time.Second
	gracefulStopTimeout   = 2 * time.Second
)

// PlaywrightMCPClient manages a single long-lived Playwright MCP stdio process.
// Requests are correlated by JSON-RPC id so server notifications and out-of-order
// responses can never desynchronize tool results.
type PlaywrightMCPClient struct {
	mu            sync.Mutex
	cmd           *exec.Cmd
	stdin         io.WriteCloser
	lines         chan []byte
	stderr        *boundedBuffer
	reqCounter    uint64
	started       bool
	timeoutStreak int

	browserType     string
	profileName     string
	executablePath  string
	userDataDir     string
	attachCDP       bool
	cdpURL          string
	viewportSize    string
	headless        bool
	isolated        bool
	outputDir       string
	noSandbox       bool
	actionTimeoutMS int
	navTimeoutMS    int
	outputMaxBytes  int64
}

var (
	defaultClient     *PlaywrightMCPClient
	defaultClientOnce sync.Once
)

// GetDefaultClient returns the singleton Playwright MCP client initialized from environment settings.
func GetDefaultClient() *PlaywrightMCPClient {
	defaultClientOnce.Do(func() {
		tryLoadDotEnv()
		cfg := loadBrowserConfigFile()

		resolvedType, autoExecPath := resolveBrowser(os.Getenv("BROWSER_TYPE"))
		execPath := strings.TrimSpace(os.Getenv("BROWSER_EXECUTABLE_PATH"))
		if execPath == "" {
			execPath = autoExecPath
		}
		if execPath != "" {
			execPath = expandHome(execPath)
		}

		profileName := strings.TrimSpace(os.Getenv("BROWSER_PROFILE_NAME"))
		if profileName == "" {
			profileName = assistantProfileDefault
		}
		userDir := resolveUserDataDir(resolvedType, profileName, os.Getenv("BROWSER_USER_DATA_DIR"))

		cdpURL := strings.TrimSpace(os.Getenv("BROWSER_CDP_URL"))
		if cdpURL == "" {
			cdpURL = strings.TrimSpace(cfg.CDPURL)
		}
		if cdpURL == "" {
			cdpURL = "http://localhost:9222"
		}

		viewport := strings.TrimSpace(os.Getenv("BROWSER_VIEWPORT"))
		if viewport == "" {
			viewport = strings.TrimSpace(cfg.ViewportSize)
		}
		viewport = normalizeViewportSize(viewport)

		headless := parseBoolEnv("BROWSER_HEADLESS", false)
		if _, explicit := os.LookupEnv("BROWSER_HEADLESS"); !explicit && cfg.Headless != nil {
			headless = *cfg.Headless
		}
		if !headless && !hasDisplay() {
			headless = true
		}

		actionTimeout := cfg.ActionTimeoutMS
		if actionTimeout <= 0 {
			actionTimeout = int(defaultActionTimeout / time.Millisecond)
		}
		navTimeout := cfg.NavigationTimeoutMS
		if navTimeout <= 0 {
			navTimeout = 60000
		}

		defaultClient = &PlaywrightMCPClient{
			browserType:     resolvedType,
			profileName:     profileName,
			executablePath:  execPath,
			userDataDir:     expandHome(userDir),
			attachCDP:       parseBoolEnv("BROWSER_ATTACH_CDP", false),
			cdpURL:          cdpURL,
			viewportSize:    viewport,
			headless:        headless,
			isolated:        parseBoolEnv("BROWSER_ISOLATED", false),
			outputDir:       resolveBrowserOutputDir(""),
			noSandbox:       parseBoolEnv("BROWSER_NO_SANDBOX", os.Geteuid() == 0),
			actionTimeoutMS: actionTimeout,
			navTimeoutMS:    navTimeout,
			outputMaxBytes:  cfg.OutputMaxSizeBytes,
		}
	})
	return defaultClient
}

func parseBoolEnv(key string, fallback bool) bool {
	raw, ok := os.LookupEnv(key)
	if !ok || strings.TrimSpace(raw) == "" {
		return fallback
	}
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return fallback
	}
}

// ConfigureWorkspaceDir anchors auto-named browser outputs under the workspace.
func (c *PlaywrightMCPClient) ConfigureWorkspaceDir(workspaceDir string) {
	if strings.TrimSpace(os.Getenv("BROWSER_OUTPUT_DIR")) != "" {
		return
	}
	target := resolveBrowserOutputDir(workspaceDir)
	c.mu.Lock()
	defer c.mu.Unlock()
	if target != "" && target != c.outputDir {
		if c.started {
			c.stopLocked()
		}
		c.outputDir = target
	}
}

func (c *PlaywrightMCPClient) buildArgs() []string {
	args := []string{"-y", "@playwright/mcp@latest"}
	if c.attachCDP && c.cdpURL != "" && isCDPOpen(c.cdpURL) {
		args = append(args, "--cdp-endpoint="+c.cdpURL)
	} else {
		if c.isolated {
			args = append(args, "--isolated")
		} else if c.userDataDir != "" {
			_ = os.MkdirAll(c.userDataDir, 0o755)
			args = append(args, "--user-data-dir="+c.userDataDir)
		}
		if c.executablePath != "" {
			if info, err := os.Stat(c.executablePath); err == nil && !info.IsDir() {
				args = append(args, "--executable-path="+c.executablePath)
			}
		}
		if c.viewportSize != "" {
			args = append(args, "--viewport-size="+c.viewportSize)
		}
		if c.headless {
			args = append(args, "--headless")
		}
	}
	if c.outputDir != "" {
		_ = os.MkdirAll(c.outputDir, 0o755)
		args = append(args, "--output-dir="+c.outputDir)
	}
	if c.outputMaxBytes > 0 {
		args = append(args, "--output-max-size="+strconv.FormatInt(c.outputMaxBytes, 10))
	}
	args = append(args, "--file-paths=absolute", "--snapshot-mode=none")
	if c.actionTimeoutMS > 0 {
		args = append(args, "--timeout-action="+strconv.Itoa(c.actionTimeoutMS))
	}
	if c.navTimeoutMS > 0 {
		args = append(args, "--timeout-navigation="+strconv.Itoa(c.navTimeoutMS))
	}
	if c.noSandbox {
		args = append(args, "--no-sandbox")
	}
	return args
}
