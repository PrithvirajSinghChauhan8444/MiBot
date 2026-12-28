package github

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

const defaultAPIBaseURL = "https://api.github.com"

// Client handles authenticated HTTP requests to the GitHub REST API and local git fallbacks.
type Client struct {
	BaseURL         string
	HTTPClient      *http.Client
	Token           string
	TokenSource     string
	Username        string
	RepoDir         string
	FallbackTokenFn func(ctx context.Context) string
}

// NewClient constructs a GitHub API client authenticated via `gh auth token`.
func NewClient(configDir string) *Client {
	loadEnvFallback(configDir)
	token := readGHCLIToken(context.Background())
	source := "none"
	if token != "" {
		source = "gh_cli"
	}
	return &Client{
		BaseURL:         defaultAPIBaseURL,
		HTTPClient:      &http.Client{Timeout: 20 * time.Second},
		Token:           token,
		TokenSource:     source,
		Username:        strings.TrimSpace(os.Getenv("GITHUB_USERNAME")),
		RepoDir:         ".",
		FallbackTokenFn: readGHCLIToken,
	}
}

func readGHCLIToken(ctx context.Context) string {
	if _, err := exec.LookPath("gh"); err != nil {
		return ""
	}
	cmd := exec.CommandContext(ctx, "gh", "auth", "token")
	out, err := cmd.Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

func loadEnvFallback(configDir string) {
	candidates := []string{".env", filepath.Join("config", ".env")}
	if configDir != "" {
		candidates = append([]string{filepath.Join(configDir, ".env")}, candidates...)
	}
	for _, path := range candidates {
		f, err := os.Open(path)
		if err != nil {
			continue
		}
		scanner := bufio.NewScanner(f)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			idx := strings.IndexByte(line, '=')
			if idx <= 0 {
				continue
			}
			key := strings.TrimSpace(line[:idx])
			val := strings.Trim(strings.TrimSpace(line[idx+1:]), `"'`)
			if key == "GITHUB_USERNAME" && os.Getenv(key) == "" {
				_ = os.Setenv(key, val)
			}
		}
		_ = f.Close()
	}
}

func (c *Client) baseURL() string {
	if c.BaseURL != "" {
		return strings.TrimRight(c.BaseURL, "/")
	}
	return defaultAPIBaseURL
}

func (c *Client) httpClient() *http.Client {
	if c.HTTPClient != nil {
		return c.HTTPClient
	}
	return &http.Client{Timeout: 20 * time.Second}
}

func (c *Client) doGet(ctx context.Context, path string) (int, []byte, error) {
	status, body, _, err := c.doGetWithHeaders(ctx, path)
	return status, body, err
}

func (c *Client) doGetWithHeaders(ctx context.Context, path string) (int, []byte, http.Header, error) {
	if c.Token == "" && c.FallbackTokenFn != nil {
		if tok := strings.TrimSpace(c.FallbackTokenFn(ctx)); tok != "" {
			c.Token = tok
			c.TokenSource = "gh_cli"
		}
	}
	status, body, headers, err := c.executeGet(ctx, path, c.Token)
	if err == nil && status == http.StatusUnauthorized && c.FallbackTokenFn != nil {
		if refreshed := strings.TrimSpace(c.FallbackTokenFn(ctx)); refreshed != "" && refreshed != c.Token {
			c.Token = refreshed
			c.TokenSource = "gh_cli"
			return c.executeGet(ctx, path, refreshed)
		}
	}
	return status, body, headers, err
}

func (c *Client) executeGet(ctx context.Context, path, token string) (int, []byte, http.Header, error) {
	url := c.baseURL() + path
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return 0, nil, nil, fmt.Errorf("create request: %w", err)
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "AI-Personal-Assistant")
	if token != "" {
		req.Header.Set("Authorization", "token "+token)
	}

	resp, err := c.httpClient().Do(req)
	if err != nil {
		return 0, nil, nil, fmt.Errorf("execute request: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	if err != nil {
		return resp.StatusCode, nil, resp.Header, fmt.Errorf("read response: %w", err)
	}
	return resp.StatusCode, body, resp.Header, nil
}

// localGitInfo extracts (owner, repo) from the local git remote.origin.url if available.
func (c *Client) localGitInfo(ctx context.Context) (string, string) {
	dir := c.RepoDir
	if dir == "" {
		dir = "."
	}
	cmd := exec.CommandContext(ctx, "git", "config", "--get", "remote.origin.url")
	cmd.Dir = dir
	out, err := cmd.Output()
	if err != nil {
		return "", ""
	}
	raw := strings.TrimSpace(string(out))
	if !strings.Contains(raw, "github.com") {
		return "", ""
	}
	var path string
	if strings.HasPrefix(raw, "git@") {
		parts := strings.SplitN(raw, "github.com:", 2)
		if len(parts) == 2 {
			path = parts[1]
		}
	} else {
		parts := strings.SplitN(raw, "github.com/", 2)
		if len(parts) == 2 {
			path = parts[1]
		}
	}
	path = strings.TrimSuffix(path, ".git")
	segs := strings.Split(path, "/")
	if len(segs) >= 2 {
		return segs[0], segs[1]
	}
	return "", ""
}

// resolveOwnerAndRepo splits "owner/repo" if given, otherwise falls back to username -> GITHUB_USERNAME -> local git -> /user.
func (c *Client) resolveOwnerAndRepo(ctx context.Context, explicitUsername, repoArg string) (string, string) {
	owner := strings.TrimSpace(explicitUsername)
	repo := strings.TrimSpace(repoArg)
	if strings.Contains(repo, "/") {
		parts := strings.SplitN(repo, "/", 2)
		if owner == "" {
			owner = strings.TrimSpace(parts[0])
		}
		repo = strings.TrimSpace(parts[1])
	}
	if owner == "" {
		owner = c.Username
	}
	if owner == "" {
		localOwner, _ := c.localGitInfo(ctx)
		owner = localOwner
	}
	if owner == "" && c.Token != "" {
		owner = c.fetchAuthenticatedLogin(ctx)
	}
	return owner, repo
}

func (c *Client) resolveUsername(ctx context.Context, explicitUsername string) string {
	if u := strings.TrimSpace(explicitUsername); u != "" {
		return u
	}
	if c.Username != "" {
		return c.Username
	}
	localOwner, _ := c.localGitInfo(ctx)
	if localOwner != "" {
		return localOwner
	}
	if c.Token != "" {
		return c.fetchAuthenticatedLogin(ctx)
	}
	return ""
}

func (c *Client) fetchAuthenticatedLogin(ctx context.Context) string {
	status, body, err := c.doGet(ctx, "/user")
	if err != nil || status != http.StatusOK {
		return ""
	}
	var payload struct {
		Login string `json:"login"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return ""
	}
	return payload.Login
}

func (c *Client) isLocalRepo(ctx context.Context, repoName string) bool {
	_, localRepo := c.localGitInfo(ctx)
	if localRepo == "" || repoName == "" {
		return false
	}
	cleanArg := strings.TrimSuffix(strings.ToLower(repoName), ".git")
	cleanLocal := strings.TrimSuffix(strings.ToLower(localRepo), ".git")
	return cleanArg == cleanLocal
}

func (c *Client) ensureToken(ctx context.Context) {
	if c.Token == "" && c.FallbackTokenFn != nil {
		if tok := strings.TrimSpace(c.FallbackTokenFn(ctx)); tok != "" {
			c.Token = tok
			c.TokenSource = "gh_cli"
		}
	}
}

func (c *Client) doGraphQL(ctx context.Context, query string, variables map[string]interface{}, out interface{}) error {
	c.ensureToken(ctx)
	if c.Token == "" {
		return fmt.Errorf("GitHub token required for GraphQL API; run `gh auth login`")
	}
	payload, err := json.Marshal(map[string]interface{}{
		"query":     query,
		"variables": variables,
	})
	if err != nil {
		return fmt.Errorf("marshal graphql request: %w", err)
	}
	status, body, err := c.executePost(ctx, "/graphql", payload, c.Token)
	if err == nil && status == http.StatusUnauthorized && c.FallbackTokenFn != nil {
		if refreshed := strings.TrimSpace(c.FallbackTokenFn(ctx)); refreshed != "" && refreshed != c.Token {
			c.Token = refreshed
			c.TokenSource = "gh_cli"
			status, body, err = c.executePost(ctx, "/graphql", payload, refreshed)
		}
	}
	if err != nil {
		return err
	}
	if status != http.StatusOK {
		return fmt.Errorf("graphql status %d: %s", status, strings.TrimSpace(string(body)))
	}
	var envelope struct {
		Data   json.RawMessage `json:"data"`
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
	}
	if err := json.Unmarshal(body, &envelope); err != nil {
		return fmt.Errorf("invalid graphql response: %w", err)
	}
	if len(envelope.Errors) > 0 {
		msgs := make([]string, 0, len(envelope.Errors))
		for _, e := range envelope.Errors {
			msgs = append(msgs, e.Message)
		}
		return fmt.Errorf("graphql error: %s", strings.Join(msgs, "; "))
	}
	if err := json.Unmarshal(envelope.Data, out); err != nil {
		return fmt.Errorf("decode graphql data: %w", err)
	}
	return nil
}

func (c *Client) executePost(ctx context.Context, path string, bodyBytes []byte, token string) (int, []byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL()+path, bytes.NewReader(bodyBytes))
	if err != nil {
		return 0, nil, fmt.Errorf("create request: %w", err)
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "AI-Personal-Assistant")
	if token != "" {
		req.Header.Set("Authorization", "token "+token)
	}
	resp, err := c.httpClient().Do(req)
	if err != nil {
		return 0, nil, fmt.Errorf("execute request: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	if err != nil {
		return resp.StatusCode, nil, fmt.Errorf("read response: %w", err)
	}
	return resp.StatusCode, respBody, nil
}

// parseDateBound parses YYYY-MM-DD or RFC3339 timestamps. For date-only inputs,
// endOfDay=false normalizes to 00:00:00Z and endOfDay=true normalizes to 23:59:59Z.
func parseDateBound(raw string, endOfDay bool) (time.Time, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return time.Time{}, nil
	}
	if t, err := time.Parse("2006-01-02", trimmed); err == nil {
		if endOfDay {
			return time.Date(t.Year(), t.Month(), t.Day(), 23, 59, 59, 0, time.UTC), nil
		}
		return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC), nil
	}
	if t, err := time.Parse(time.RFC3339, trimmed); err == nil {
		return t.UTC(), nil
	}
	return time.Time{}, fmt.Errorf("invalid date %q: expected YYYY-MM-DD or RFC3339", raw)
}
