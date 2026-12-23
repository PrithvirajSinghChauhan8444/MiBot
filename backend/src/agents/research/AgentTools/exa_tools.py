"""Exa MCP tool contracts for ResearchAgent.

Execution is handled by the Go MCP Hub through the ``exa`` MCP server configured
in ``config/mcp_servers.json``. These definitions expose the server's tools to
the research model without calling the Exa API directly from Python.
"""

from __future__ import annotations

from src.agents.research.AgentTools.registry import register_research_tool


register_research_tool(
    name="exa__web_search_exa",
    category="mcp",
    description=(
        "Default semantic web search using Exa that returns clean, ready-to-use content. "
        "Use as the first search choice for research queries."
    ),
    risk="LOW",
    prompt_usage_tip=(
        "Default search for quick, standard, and deep research; fall back to net_search "
        "only if Exa is unavailable, errors, is rate-limited, or for trivial keyword checks."
    ),
    parameters={
        "type": "object",
        "properties": {
            "query": {
                "type": "string",
                "minLength": 1,
                "description": "Natural-language description of the ideal page, not just keywords.",
            },
            "numResults": {
                "type": "number",
                "description": "Number of search results to return (default: 10).",
            },
        },
        "required": ["query"],
    },
    execution_domain="mcp_bridge",
    required_capability="mcp:exa",
)()


register_research_tool(
    name="exa__web_search_advanced_exa",
    category="mcp",
    description=(
        "Advanced Exa web search with domain, date, category, text, highlight, "
        "summary, freshness, and subpage controls."
    ),
    risk="LOW",
    prompt_usage_tip=(
        "Use as the default Exa search when filters, date ranges, domain restrictions, "
        "highlights/summaries, or query expansion are needed; use exa__web_search_exa "
        "for simpler semantic queries and net_search only as a fallback."
    ),
    parameters={
        "type": "object",
        "properties": {
            "query": {"type": "string", "minLength": 1, "description": "Search query."},
            "numResults": {"type": "number", "description": "Number of results (1-100, default: 10)."},
            "type": {
                "type": "string",
                "enum": ["auto", "lite", "fast", "instant"],
                "description": "Search type; use auto for full controls, lite for low-cost cached results.",
            },
            "category": {
                "type": "string",
                "enum": [
                    "company",
                    "publication",
                    "news",
                    "pdf",
                    "github",
                    "personal site",
                    "people",
                    "financial report",
                ],
                "description": "Optional result category filter.",
            },
            "includeDomains": {"type": "array", "items": {"type": "string"}},
            "excludeDomains": {"type": "array", "items": {"type": "string"}},
            "startPublishedDate": {"type": "string", "description": "ISO date YYYY-MM-DD."},
            "endPublishedDate": {"type": "string", "description": "ISO date YYYY-MM-DD."},
            "startCrawlDate": {"type": "string", "description": "ISO date YYYY-MM-DD."},
            "endCrawlDate": {"type": "string", "description": "ISO date YYYY-MM-DD."},
            "includeText": {"type": "array", "items": {"type": "string"}},
            "excludeText": {"type": "array", "items": {"type": "string"}},
            "userLocation": {"type": "string", "description": "ISO country code for geo-targeting."},
            "moderation": {"type": "boolean"},
            "additionalQueries": {"type": "array", "items": {"type": "string"}},
            "textMaxCharacters": {"type": "number", "minimum": 1},
            "contextMaxCharacters": {"type": "number", "minimum": 1},
            "enableSummary": {"type": "boolean"},
            "summaryQuery": {"type": "string"},
            "enableHighlights": {"type": "boolean"},
            "highlightsMaxCharacters": {"type": "number"},
            "highlightsNumSentences": {"type": "number"},
            "highlightsQuery": {"type": "string"},
            "maxAgeHours": {"type": "number", "description": "0 forces live content; omit for cached with fallback."},
            "livecrawlTimeout": {"type": "number"},
            "subpages": {"type": "number", "description": "Subpages to crawl per result (1-10)."},
            "subpageTarget": {"type": "array", "items": {"type": "string"}},
        },
        "required": ["query"],
    },
    execution_domain="mcp_bridge",
    required_capability="mcp:exa",
)()


register_research_tool(
    name="exa__web_fetch_exa",
    category="mcp",
    description=(
        "Reads one or more known URLs as clean markdown using Exa. "
        "Use after Exa search when snippets/highlights are insufficient."
    ),
    risk="LOW",
    prompt_usage_tip="Use to batch-read source pages in clean markdown during research.",
    parameters={
        "type": "object",
        "properties": {
            "urls": {
                "type": "array",
                "items": {"type": "string"},
                "description": "URLs to read; batch multiple URLs in one call.",
            },
            "maxCharacters": {
                "type": "number",
                "minimum": 1,
                "description": "Maximum characters to extract per page (default: 3000).",
            },
        },
        "required": ["urls"],
    },
    execution_domain="mcp_bridge",
    required_capability="mcp:exa",
)()
