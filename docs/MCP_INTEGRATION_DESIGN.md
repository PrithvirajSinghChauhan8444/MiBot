# MCP Integration Design: Frictionless MCP Onboarding

**Status:** Proposal (no implementation yet)
**Scope:** Go MCP subsystem, Go↔Python bridge handshake, Layer 6 agent manifests
**Groundwork already landed:** `backend/src/mcp/connector.go` (pluggable transport connectors)

---

## 1. Problem

Integrating one MCP server into one agent requires editing three files and
duplicating information the MCP server already publishes:

| Step | File | What is duplicated |
|------|------|--------------------|
| 1 | `config/mcp_servers.json` (+ `config/.env`) | command, args, env |
| 2 | `backend/src/agents/<agent>/<agent>_config.json` → `tools[]` | name, description, risk, `required_capability` |
| 3 | `backend/src/agents/<agent>/tools.py` → `ToolDefinition` | name, description, hand-written JSON schema |

An MCP server advertises exactly these fields over `tools/list`
(`ToolInfo{Name, Description, InputSchema}` in `backend/src/mcp/protocol.go`),
and the Go Hub already reads them at startup (`Hub.StartAll` →
`NewMCPTool` in `backend/src/mcp/hub.go`). Asking a user to copy them by hand is
both error-prone and unnecessary.

A "normal user" today also has no way to check that an entry is valid before
starting the whole assistant, and no guidance on which env vars a server needs.

## 2. Goals

- Adding an MCP server and giving it to an agent is: one config entry (or one
  CLI command) plus one line in the agent manifest.
- No hand-written MCP schemas in `tools.py`.
- Invalid servers fail loudly at add time, not silently at startup.
- Explicit opt-in stays intact: an agent only sees MCP tools it asked for.

## 3. Non-Goals

- Auto-exposing every MCP tool to every agent. This would violate the
  "explicit tool resolution" invariant in `backend/src/agents/Base/base.py`.
- Hot-reloading MCP servers in a running process.
- Replacing the Manager/worker split or moving MCP logic into agents.

## 4. Target UX

```bash
assistant mcp add github            # preset; prompts for GITHUB_TOKEN
assistant mcp test github           # handshake + print discovered tools
assistant mcp list                 # configured servers and their tools
```

Then, in the agent manifest:

```json
{
  "agent_identifier": "research",
  "mcp_servers": ["github"]
}
```

The agent's `tools.py` and the `tools[]` array need no MCP entries at all.

## 5. Design

### Phase 1 — Preset catalog and CLI (Go only)

New file `config/mcp_catalog.json`:

```json
{
  "github": {
    "command": "npx",
    "args": ["-y", "@modelcontextprotocol/server-github"],
    "env": { "GITHUB_PERSONAL_ACCESS_TOKEN": "${GITHUB_TOKEN}" }
  },
  "fetch": {
    "command": "uvx",
    "args": ["mcp-server-fetch"]
  }
}
```

New CLI surface under `backend/src/app` (dispatched from
`backend/cmd/assistant/main.go`):

- `mcp add <name|preset>`: merge the preset with user flags, then validate.
- `mcp test <name>`: build the server through `ConnectorRegistry` (default
  registry), call `Start` + `ListTools`, print the tool table, close it.
- `mcp list`: read `config/mcp_servers.json` and report entries.

Validation reuses the existing `mcp.StdioServer` startup/retry logic, so
`mcp add` only writes the config when the server actually starts. Env values are
never printed; only whether each required var is set.

### Phase 2 — Declarative `mcp_servers` opt-in (the real fix)

**2a. Catalog over the bridge.** The Hub already holds every discovered tool as
an `MCPTool` with namespace, description, schema, and risk. Extend the Go→Python
handshake with a catalog payload:

```json
{
  "mcp_catalog": [
    {
      "server": "github",
      "name": "github__search_repositories",
      "description": "Search GitHub repositories",
      "input_schema": { "type": "object", "properties": {} },
      "risk": "LOW",
      "required_capability": "mcp:github"
    }
  ]
}
```

The exact frame shape must be agreed with `backend/src/bridge/protocol` and the
Python consumer in `backend/src/bridge/daemon/`. A separate frame is preferred
over bloating the ready handshake, so agents can be constructed after it.

**2b. Manifest field.** `backend/src/agents/manifest.py`:

```python
@dataclass
class AgentManifest:
    ...
    mcp_servers: List[str] = field(default_factory=list)
```

Parsed from `"mcp_servers"` in `<agent>_config.json`.

**2c. Expansion in Base.** `backend/src/agents/Base/base.py` resolves the
declared servers against the injected catalog before building
`ToolRegistry`:

```python
def _expand_mcp_tools(self, catalog: Sequence[MCPCatalogEntry]) -> List[ToolDefinition]:
    wanted = set(self.manifest.mcp_servers if self.manifest else [])
    return [entry.to_tool_definition() for entry in catalog if entry.server in wanted]
```

`MCPCatalogEntry.to_tool_definition()` sets `execution_domain=mcp_bridge` and
`required_capability=mcp:<server>`, matching what humans write today. The
catalog reaches the agent through the existing `mcp_client`/dispatcher wiring in
`backend/src/agents/factory.py`; alternatively extend `MCPClientProtocol`
(`backend/src/agents/engine/dispatcher/types.py`) with `list_tools()` so the
dispatcher remains the single MCP boundary.

### Phase 3 — Caching and sync

- Cache the last successful catalog to `<workspace>/mcp_catalog.cache.json`.
- `assistant mcp sync` writes a checked-in catalog for offline/static runs.
- If a server fails to start, agents fall back to the cached catalog and emit a
  warning instead of silently losing tools.

## 6. Security

- `mcp_servers` is a per-agent allowlist; nothing is exposed implicitly.
- `mcp test` shows the discovered tool names/schemas before `mcp add` writes
  config, keeping a human in the loop.
- Risk is classified by the existing `classifyRisk` in
  `backend/src/mcp/tool.go`; the catalog carries it into `ToolDefinition.risk`
  so the safety policy sees the same value as native tools.
- Third-party schemas are untrusted input: validate `inputSchema` is a JSON
  object before using it as `parameters`.

## 7. Backward Compatibility

- `mcp_servers` is optional; existing manifests with explicit `tools[]` and
  `tools.py` entries keep working unchanged.
- If both are present, explicit definitions win over catalog expansion for the
  same tool name (deduplicate by name).
- A server name in `mcp_servers` that is not in the catalog produces a startup
  warning, not a crash.

## 8. Testing

- Go: preset merge, CLI validation against a stub stdio server, catalog
  serialization.
- Python: manifest parsing, catalog expansion filtering, deduplication,
  cached-catalog fallback, and unchanged behavior for manifests without
  `mcp_servers`.
- Integration: a stub MCP server exposing one tool, added via preset, then
  asserted visible to an agent and executable through `MCPToolExecutor`.

## 9. Alternatives Considered

- **Fully dynamic discovery with no manifest entry.** Least friction, but an
  agent would gain tools implicitly, breaking explicit capability review.
- **Codegen only (`tools.py` snippets).** Removes schema typing but still leaves
  two files to edit and generated code to maintain.
- **Per-tool allowlist (`mcp_tools`) instead of per-server.** Finer control, but
  more config churn; can be added later as a filter on top of `mcp_servers`.

## 10. Open Questions

1. Should the catalog be pushed over the bridge or pulled by the Python side via
   a new `list_tools()` on `MCPClientProtocol`?
2. Do we allow `mcp_servers` at the agent *type* level only, or also per
   instance in `config/agents.json`?
3. Should `mcp add` edit the agent manifest automatically (`--agent research`)
   or stop after validating the server?
