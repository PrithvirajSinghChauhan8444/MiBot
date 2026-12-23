package mcp

import (
	"fmt"
	"strings"
)

// StdioTransport identifies MCP servers launched as local subprocesses.
const StdioTransport = "stdio"

// StdioConnector launches MCP servers as subprocesses speaking JSON-RPC over
// stdin/stdout.
type StdioConnector struct{}

// NewStdioConnector creates a stdio connector.
func NewStdioConnector() *StdioConnector {
	return &StdioConnector{}
}

// Transport returns the stdio transport name.
func (c *StdioConnector) Transport() string {
	return StdioTransport
}

// Connect validates the process command and builds a StdioServer.
func (c *StdioConnector) Connect(name string, cfg ServerConfig) (Server, error) {
	if strings.TrimSpace(cfg.Command) == "" {
		return nil, fmt.Errorf("mcp server %q: stdio transport requires a command", name)
	}
	return NewStdioServer(name, cfg), nil
}
