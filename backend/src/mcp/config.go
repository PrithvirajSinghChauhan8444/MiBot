package mcp

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// ServerConfig defines the execution parameters for an individual MCP server.
type ServerConfig struct {
	Transport      string            `json:"transport,omitempty"`
	Command        string            `json:"command"`
	Args           []string          `json:"args"`
	Env            map[string]string `json:"env"`
	Enabled        *bool             `json:"enabled,omitempty"`
	TimeoutSeconds int               `json:"timeout_seconds,omitempty"`
	RootDir        string            `json:"-"`
}

// IsEnabled returns true if the server is enabled or if enabled is not specified.
func (c *ServerConfig) IsEnabled() bool {
	if c.Enabled == nil {
		return true
	}
	return *c.Enabled
}

// TransportName returns the configured transport, defaulting to stdio.
func (c *ServerConfig) TransportName() string {
	if transport := strings.TrimSpace(c.Transport); transport != "" {
		return transport
	}
	return StdioTransport
}

// Config represents the root mcp_servers.json configuration file.
type Config struct {
	MCPServers map[string]ServerConfig `json:"mcpServers"`
}

// LoadConfigFile reads and parses an MCP configuration JSON file, expanding environment variables.
func LoadConfigFile(filePath string) (*Config, error) {
	data, err := os.ReadFile(filePath)
	if err != nil {
		return nil, fmt.Errorf("failed to read mcp configuration %q: %w", filePath, err)
	}

	var cfg Config
	if err := json.Unmarshal(data, &cfg); err != nil {
		return nil, fmt.Errorf("failed to parse mcp configuration: %w", err)
	}

	cfg.expandEnvironmentVariables(loadDotEnvValues(filepath.Join(filepath.Dir(filePath), ".env")))
	configDir := filepath.Dir(filePath)
	if abs, err := filepath.Abs(configDir); err == nil {
		configDir = abs
	}
	cfg.applyRootDir(resolveRepoRootFromConfig(configDir))
	return &cfg, nil
}

func (c *Config) applyRootDir(rootDir string) {
	if c == nil || strings.TrimSpace(rootDir) == "" {
		return
	}
	for name, srv := range c.MCPServers {
		if strings.TrimSpace(srv.RootDir) == "" {
			srv.RootDir = rootDir
		}
		c.MCPServers[name] = srv
	}
}

// SetDefaultEnv injects a runtime environment default into every configured server
// without overriding an explicit value in mcp_servers.json.
func (c *Config) SetDefaultEnv(key, value string) {
	if c == nil {
		return
	}
	key = strings.TrimSpace(key)
	value = strings.TrimSpace(value)
	if key == "" || value == "" {
		return
	}
	if abs, err := filepath.Abs(value); err == nil {
		value = abs
	}
	for name, srv := range c.MCPServers {
		if srv.Env == nil {
			srv.Env = make(map[string]string)
		}
		if _, exists := srv.Env[key]; !exists {
			srv.Env[key] = value
		}
		c.MCPServers[name] = srv
	}
}

// expandEnvironmentVariables resolves ${VAR} and $VAR placeholders in server configs.
func (c *Config) expandEnvironmentVariables(dotEnv map[string]string) {
	for name, srv := range c.MCPServers {
		srv.Command = expandConfigValue(srv.Command, dotEnv)

		for i, arg := range srv.Args {
			srv.Args[i] = expandConfigValue(arg, dotEnv)
		}

		for k, v := range srv.Env {
			srv.Env[k] = expandConfigValue(v, dotEnv)
		}

		c.MCPServers[name] = srv
	}
}

func expandConfigValue(value string, dotEnv map[string]string) string {
	return os.Expand(value, func(key string) string {
		if envVal := os.Getenv(key); envVal != "" {
			return envVal
		}
		return dotEnv[key]
	})
}

func loadDotEnvValues(path string) map[string]string {
	values := make(map[string]string)
	file, err := os.Open(path)
	if err != nil {
		return values
	}
	defer file.Close()

	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		key, rawValue, found := strings.Cut(line, "=")
		key = strings.TrimSpace(key)
		if !found || key == "" {
			continue
		}
		values[key] = strings.Trim(strings.TrimSpace(rawValue), `"'`)
	}
	return values
}
