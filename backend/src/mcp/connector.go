package mcp

import (
	"fmt"
	"sort"
	"strings"
	"sync"
)

// Connector builds a Server for one MCP transport type. Implementations are
// registered in a ConnectorRegistry so new transports can be added without
// touching the Hub.
type Connector interface {
	// Transport is the config value that selects this connector (e.g. "stdio").
	Transport() string
	// Connect builds a Server for the named MCP server configuration.
	Connect(name string, cfg ServerConfig) (Server, error)
}

// ConnectorRegistry maps transport names from mcp_servers.json to connectors.
type ConnectorRegistry struct {
	mu          sync.RWMutex
	byTransport map[string]Connector
}

// NewConnectorRegistry creates an empty connector registry.
func NewConnectorRegistry() *ConnectorRegistry {
	return &ConnectorRegistry{byTransport: make(map[string]Connector)}
}

// Register adds a connector. It rejects nil connectors, blank transport names,
// and two connectors claiming the same transport.
func (r *ConnectorRegistry) Register(connector Connector) error {
	if connector == nil {
		return fmt.Errorf("mcp: cannot register nil connector")
	}
	transport := strings.TrimSpace(connector.Transport())
	if transport == "" {
		return fmt.Errorf("mcp: connector %T has an empty transport name", connector)
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	if existing, found := r.byTransport[transport]; found {
		return fmt.Errorf("mcp: transport %q already registered by %T", transport, existing)
	}
	r.byTransport[transport] = connector
	return nil
}

// Connect builds a server using the connector selected by cfg's transport.
func (r *ConnectorRegistry) Connect(name string, cfg ServerConfig) (Server, error) {
	transport := cfg.TransportName()

	r.mu.RLock()
	connector, found := r.byTransport[transport]
	r.mu.RUnlock()

	if !found {
		available := r.Transports()
		if len(available) == 0 {
			return nil, fmt.Errorf("mcp server %q: unsupported transport %q (no transports registered)", name, transport)
		}
		return nil, fmt.Errorf("mcp server %q: unsupported transport %q (available: %s)",
			name, transport, strings.Join(available, ", "))
	}
	return connector.Connect(name, cfg)
}

// Transports returns the registered transport names in sorted order.
func (r *ConnectorRegistry) Transports() []string {
	r.mu.RLock()
	defer r.mu.RUnlock()

	transports := make([]string, 0, len(r.byTransport))
	for transport := range r.byTransport {
		transports = append(transports, transport)
	}
	sort.Strings(transports)
	return transports
}

// DefaultConnectorRegistry returns a registry with the built-in transports.
// Only stdio is built in; other transports register their connectors here.
func DefaultConnectorRegistry() *ConnectorRegistry {
	registry := NewConnectorRegistry()
	registry.byTransport[StdioTransport] = NewStdioConnector()
	return registry
}
