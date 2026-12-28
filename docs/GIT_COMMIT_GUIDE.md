# Git Commit & Push Guide for Coding Agents

Every agent creating or rewriting commits in this repository MUST follow this checklist.

---

## 1. Pre-Commit Verification Gate

Before staging or committing, run the checks covering the areas you modified:

- **Go (`backend/`):**
  ```bash
  cd backend && go test ./src/... && go build -o /dev/null ./cmd/assistant
  ```
- **Python (`backend/`):**
  ```bash
  cd backend && ../.venv/bin/pytest -q
  ```
- **Frontend (`apps/web/`):**
  ```bash
  cd apps/web && npm run build
  ```

Do **not** commit if any check fails, unless the user explicitly asks to save work-in-progress.

---

## 2. Safety & Exclusion Rules

Inspect `git status --short` and `git diff` before staging. **Never commit:**
- Secrets or local runtime configs: `config/.env`, `config/token*.json`, `config/credentials.json`, `config/system.json`, `config/mascots.json`, `config/accounts.md`, `config/google_accounts.json`, `config/gmail_watcher.json`
- Local-only directories: `not_comit/`, `reference/`, `workspace/`, `*.log`
- Unreferenced design/scratch assets (e.g. `apps/web/Reference/`, unreferenced raw images in `apps/web/public/icons/`)
- Unrelated in-progress edits from another active session/editor—leave them unstaged (or stash and restore them if rewriting history).

---

## 3. Logical Commit Grouping & Message Format

Group changes into small, cohesive, domain-scoped commits rather than one giant commit:
- **Repo / ignore / docs:** `chore(gitignore): ...`, `docs(...): ...`
- **Tools, MCP & connectors:** `feat(tools,mcp,connectors): ...`
- **Agents, orchestrator, gateway, models & config:** `feat(agents,orchestrator,gateway): ...`
- **Frontend:** `feat(web): ...`

Use **Conventional Commits**:
```text
<type>(<scope>): <short imperative summary>
```
Common types: `feat`, `fix`, `refactor`, `chore`, `docs`, `test`.

---

## 4. Changelog-Aligned Commit Timestamps

When committing work documented in `not_comit/changelog/YYYY-MM-DD_HH-MM_<slug>.md`:

1. Match each commit's date and time to its corresponding changelog (`YYYY-MM-DD` and `HH-MM`).
2. If changes span multiple days (e.g., `2026-12-27` and `2026-12-28`), split them into separate chronological commits per day/feature rather than stamping everything with the current time.
3. Set **both** `GIT_AUTHOR_DATE` and `GIT_COMMITTER_DATE` using ISO-8601 format with timezone offset:
   ```bash
   GIT_AUTHOR_DATE="2026-12-27T16:04:00+05:30" \
   GIT_COMMITTER_DATE="2026-12-27T16:04:00+05:30" \
   git commit -m "feat(tools,mcp): add hyprland input tools and MCP media support"
   ```

---

## 5. Branch, Push & History Rules

- Check `git status -sb` and `git log @{u}..HEAD --oneline` after committing to confirm what is ready to push.
- Do **not** force-push (`git push --force-with-lease`) or merge/fast-forward into `master` unless the user asks for it.
- Remember that GitHub's contribution graph only counts commits on the repository's default branch (`origin/HEAD`, currently `master`) and dated on or before the current real-world date.
- Always record completed work in `not_comit/changelog/YYYY-MM-DD_HH-MM_<feature-slug>.md` per `AGENTS.md`.
