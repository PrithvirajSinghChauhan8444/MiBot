"""Tool definitions for GithubAgent."""

from typing import List

from src.agents.contracts import ToolDefinition, ToolExecutionDomain

GITHUB_TOOLS: List[ToolDefinition] = [
    ToolDefinition(
        name="github_auth_status",
        category="github",
        description="Checks whether GitHub authorization is active and valid, reporting the authenticated login, token source (env or gh_cli), and granted OAuth scopes.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        required_capability="github:read",
        prompt_usage_tip="Call when troubleshooting GitHub authentication or verifying which account and scopes are active.",
        parameters={"type": "object", "properties": {}},
    ),
    ToolDefinition(
        name="github_get_profile",
        category="github",
        description="Fetches GitHub profile details (login, name, bio, public_repos, followers, following, company, location, html_url). Defaults to the authenticated user if username is omitted.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        required_capability="github:read",
        prompt_usage_tip="Omit username to inspect the user's own authenticated GitHub profile.",
        parameters={
            "type": "object",
            "properties": {
                "username": {
                    "type": "string",
                    "description": "Target GitHub username (optional; defaults to authenticated account)",
                },
            },
        },
    ),
    ToolDefinition(
        name="github_list_repos",
        category="github",
        description="Lists GitHub repositories sorted by recent update, creation, or name with multi-page pagination. Defaults to the authenticated user's public and private repositories.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        required_capability="github:read",
        prompt_usage_tip="Omit username to list the user's own public and private repositories; pass count > 100 to paginate automatically.",
        parameters={
            "type": "object",
            "properties": {
                "username": {
                    "type": "string",
                    "description": "Target GitHub username (optional; defaults to authenticated account)",
                },
                "sort": {
                    "type": "string",
                    "description": "Sort order: updated, created, pushed, or full_name (default: updated)",
                    "default": "updated",
                },
                "page": {
                    "type": "integer",
                    "description": "Starting page number (default: 1)",
                    "default": 1,
                },
                "count": {
                    "type": "integer",
                    "description": "Maximum repositories to return (default: 10, max: 500)",
                    "default": 10,
                },
            },
        },
    ),
    ToolDefinition(
        name="github_get_recent_activity",
        category="github",
        description="Retrieves GitHub activity events (pushes, issues, PRs, stars, repo creations) with optional since/until date filtering and pagination (up to GitHub's 300-event window), including private activity when authenticated.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        required_capability="github:read",
        prompt_usage_tip="Use include_private=true (default) for the authenticated user's full activity; pass since/until to filter by date.",
        parameters={
            "type": "object",
            "properties": {
                "username": {
                    "type": "string",
                    "description": "Target GitHub username (optional; defaults to authenticated account)",
                },
                "since": {
                    "type": "string",
                    "description": "Only events on or after this date/time in YYYY-MM-DD or RFC3339 format (optional)",
                },
                "until": {
                    "type": "string",
                    "description": "Only events on or before this date/time in YYYY-MM-DD or RFC3339 format (optional)",
                },
                "page": {
                    "type": "integer",
                    "description": "Starting page number (default: 1)",
                    "default": 1,
                },
                "count": {
                    "type": "integer",
                    "description": "Maximum events to return (default: 10, or 300 when since/until is specified; max: 300)",
                    "default": 10,
                },
                "include_private": {
                    "type": "boolean",
                    "description": "Include private events if authenticated (default: true)",
                    "default": True,
                },
            },
        },
    ),
    ToolDefinition(
        name="github_get_contribution_calendar",
        category="github",
        description="Fetches exact daily GitHub contribution counts (commits, PRs, issues, reviews, and private/restricted contributions) over a date range up to 1 year using GitHub's GraphQL contribution calendar.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        required_capability="github:read",
        prompt_usage_tip="Use for any date-range, monthly, daily, or streak question (e.g. which days in December had commits vs. no commits).",
        parameters={
            "type": "object",
            "properties": {
                "username": {
                    "type": "string",
                    "description": "Target GitHub username (optional; defaults to authenticated account)",
                },
                "from": {
                    "type": "string",
                    "description": "Start date in YYYY-MM-DD or RFC3339 format (e.g. '2026-12-01'). Defaults to 30 days before 'to'.",
                },
                "to": {
                    "type": "string",
                    "description": "End date in YYYY-MM-DD or RFC3339 format (e.g. '2026-12-31'). Defaults to today (UTC).",
                },
                "include_days": {
                    "type": "boolean",
                    "description": "Include per-day breakdown and lists of dates with/without contributions (default: true)",
                    "default": True,
                },
            },
        },
    ),
    ToolDefinition(
        name="github_list_commits",
        category="github",
        description="Lists commits for a GitHub repository with optional branch, author, date-range (since/until), and multi-page pagination (supports local git fallback).",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        required_capability="github:read",
        prompt_usage_tip="Specify repo_name; pass since/until (YYYY-MM-DD) to fetch all commits in a date range across pages.",
        parameters={
            "type": "object",
            "properties": {
                "repo_name": {
                    "type": "string",
                    "description": "Repository name (e.g. 'my-app' or 'owner/my-app')",
                },
                "username": {
                    "type": "string",
                    "description": "Repository owner/username (optional)",
                },
                "branch": {
                    "type": "string",
                    "description": "Branch name or SHA (optional)",
                },
                "author": {
                    "type": "string",
                    "description": "Filter by commit author GitHub login or email (optional)",
                },
                "since": {
                    "type": "string",
                    "description": "Only commits on or after this date/time in YYYY-MM-DD or RFC3339 format (optional)",
                },
                "until": {
                    "type": "string",
                    "description": "Only commits on or before this date/time in YYYY-MM-DD or RFC3339 format (optional)",
                },
                "page": {
                    "type": "integer",
                    "description": "Starting page number (default: 1)",
                    "default": 1,
                },
                "count": {
                    "type": "integer",
                    "description": "Maximum commits to return (default: 5, or 500 when since/until is specified; max: 1000)",
                    "default": 5,
                },
            },
            "required": ["repo_name"],
        },
    ),
    ToolDefinition(
        name="github_list_branches",
        category="github",
        description="Lists all branches for a GitHub repository (merges or falls back to local branches when matching the current workspace repo).",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        required_capability="github:read",
        prompt_usage_tip="Specify repo_name; omit username for your own repository.",
        parameters={
            "type": "object",
            "properties": {
                "repo_name": {
                    "type": "string",
                    "description": "Repository name (e.g. 'my-app' or 'owner/my-app')",
                },
                "username": {
                    "type": "string",
                    "description": "Repository owner/username (optional)",
                },
            },
            "required": ["repo_name"],
        },
    ),
    ToolDefinition(
        name="github_get_file_content",
        category="github",
        description="Fetches the decoded contents of a file or lists items in a directory from a GitHub repository.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        required_capability="github:read",
        prompt_usage_tip="Pass path='README.md' for files or path='src/' for directory listings.",
        parameters={
            "type": "object",
            "properties": {
                "repo_name": {
                    "type": "string",
                    "description": "Repository name (e.g. 'my-app' or 'owner/my-app')",
                },
                "path": {
                    "type": "string",
                    "description": "Path to file or directory inside the repository (use '' or '.' for root)",
                },
                "username": {
                    "type": "string",
                    "description": "Repository owner/username (optional)",
                },
                "branch": {
                    "type": "string",
                    "description": "Branch name, tag, or commit SHA (optional)",
                },
            },
            "required": ["repo_name", "path"],
        },
    ),
    ToolDefinition(
        name="github_search_code",
        category="github",
        description="Searches for code inside GitHub repositories using the GitHub Search Code API.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        required_capability="github:read",
        prompt_usage_tip="Use repo_name to narrow results to a specific repository.",
        parameters={
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Search query string (e.g. 'get_user' or 'def main')",
                },
                "username": {
                    "type": "string",
                    "description": "Target GitHub owner/username (optional)",
                },
                "repo_name": {
                    "type": "string",
                    "description": "Restrict search to a specific repository name (optional)",
                },
                "page": {
                    "type": "integer",
                    "description": "Result page number (default: 1)",
                    "default": 1,
                },
                "count": {
                    "type": "integer",
                    "description": "Results per page (default: 10)",
                    "default": 10,
                },
            },
            "required": ["query"],
        },
    ),
]
