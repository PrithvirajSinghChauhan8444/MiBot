package planner

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"assistant/src/orchestrator/manifest"
)

//go:embed manager_prompt.md
var defaultPromptTemplate string

// DefaultWorkerCapabilities defines the available downstream specialist workers.
var DefaultWorkerCapabilities = []WorkerCapability{
	{
		Name:        "system",
		Description: "Local Linux OS operations: file reading/writing/deletion, shell execution, process monitoring, and git version control.",
		RoutingRules: []string{
			"Assign when inspecting local files, directory trees, terminal scripts, or git repositories.",
		},
	},
	{
		Name:        "browser",
		Description: "Interactive web browser automation: navigating URLs, clicking elements, reading dynamic web pages, and taking screenshots via Playwright.",
		RoutingRules: []string{
			"Assign when a task requires rendering modern JavaScript websites, logging into web dashboards, or visual UI verification.",
		},
	},
	{
		Name:        "research",
		Description: "Deep research, web searching, summarizing articles/papers, fact-checking, and long-term memory retrieval.",
		RoutingRules: []string{
			"Assign when looking up public facts, searching the web, or synthesizing multiple information sources.",
		},
	},
	{
		Name:        "productivity",
		Description: "Personal communication, cloud storage, scheduling, alarms/routines, and coursework: Gmail (reading, drafting/sending with attachments, downloading attachments), Google Drive (listing, uploading, downloading, folders), Google Calendar, Google Tasks, Google Classroom, and persistent alarms, schedules, smart routines, and desktop notifications.",
		RoutingRules: []string{
			"Assign for all email (Gmail) inquiries, attachments, Google Drive file uploads/downloads/management, calendar events, tasks, and Google Classroom coursework, materials, or submissions.",
			"Assign when creating, listing, updating, snoozing, dismissing, or deleting alarms, reminders, recurring schedules, or smart routines (morning briefing, assignment radar, inbox digest, break coach).",
		},
	},
	{
		Name:        "memory",
		Description: "Personal memory curation and recall: managing core user identity, preferences, rules, and searching/storing long-term episodic facts.",
		RoutingRules: []string{
			"Assign when the user asks to recall personal preferences, update user rules/profile, remember specific facts, or delete outdated memories.",
		},
	},
	{
		Name:        "curiosity",
		Description: "Read-only system discovery, directory & app auditing, keybinding parsing (Hyprland/DMS/Zsh/Kitty), device ecosystem inventory, tech preferences, user calibration questions, and tailored PC workflow suggestions persisted into the Memory Vault.",
		RoutingRules: []string{
			"Assign when the user triggers curiosity mode, audit mode, system onboarding, asks what the assistant is curious about, or shares other devices, tech preferences, or workflow habits.",
		},
	},
	{
		Name:        "config",
		Description: "Assistant self-configuration and control plane: inspecting and enabling/disabling specialist agents, changing agent LLM models/parameters, toggling registered tools, and inspecting or updating safe runtime settings in config/system.json.",
		RoutingRules: []string{
			"Assign when the user asks to enable/disable an agent or worker, list agents or models, change an agent's model/temperature, toggle a tool on/off, or inspect/change assistant runtime configuration (timezone, log_level, mail watcher, default model).",
		},
	},
	{
		Name:        "github",
		Description: "GitHub account management, repository exploration, branch & commit inspection, file/directory content retrieval, recent activity tracking, and remote code search.",
		RoutingRules: []string{
			"Assign when the user asks about GitHub profiles, repositories, branches, commits, recent GitHub activity, reading files/directories in a GitHub repo, or searching code on GitHub.",
		},
	},
	{
		Name:        "computer_use",
		Description: "Native Linux desktop control through the agent-desktop MCP server and local Hyprland uinput fallback: inspects accessibility trees and screenshots, clicks/types/scrolls in GUI apps, launches apps with accessibility flags, and falls back to Hyprland window/pointer/keyboard tools.",
		RoutingRules: []string{
			"Assign when the user asks to control or inspect the native desktop screen, click/type/scroll in a GUI app, launch an app, or operate an application through its accessibility interface.",
			"Prefer Browser Agent for browser-only web automation unless native screen control is explicitly required.",
		},
	},
	{
		Name:        "telegram_personal",
		Description: "Personal Telegram account specialist (separate from the Telegram bot gateway used to chat with Me2) backed by the telegram-mcp server: lists accounts, chats, folders, and contacts, searches chat history and global messages, reads unread chats, pinned messages, message context, and saved drafts, transcribes voice notes, saves reply drafts for manual review, and supports optional user-enabled sending and mark-as-read permissions.",
		RoutingRules: []string{
			"Assign when the user asks about their personal Telegram account (not the Telegram bot gateway): unread chats, chat/group/channel history, searching Telegram messages, pinned posts, contacts, folders, voice-note transcription, drafting or sending Telegram replies, or marking Telegram chats/messages as read.",
			"Telegram replies are draft-first by default: save drafts for user review unless the user explicitly asks to send and sending is enabled in Connections → Telegram Personal Account → Configure. Never claim a message was sent or mark a chat read unless the corresponding tool is enabled and called.",
		},
	},
}

// DiscoverAndLoadActiveWorkers loads worker capabilities from the agent identity registry.
func DiscoverAndLoadActiveWorkers(configPath, agentsDir string) []WorkerCapability {
	if configPath == "" {
		configPath = filepath.Join("config", "agents.json")
	}
	if agentsDir == "" {
		agentsDir = filepath.Join("src", "agents")
	}

	registry, err := manifest.LoadAgentRegistry(configPath, agentsDir)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[planner] agent registry unavailable (%v); using static worker capabilities\n", err)
		return append([]WorkerCapability(nil), DefaultWorkerCapabilities...)
	}

	defaults := make(map[string]WorkerCapability, len(DefaultWorkerCapabilities))
	for _, capability := range DefaultWorkerCapabilities {
		defaults[strings.ToLower(capability.Name)] = capability
	}

	var active []WorkerCapability
	for _, identity := range registry.Active() {
		if identity.ID == "manager" {
			continue
		}
		capability := WorkerCapability{
			ID:           identity.ID,
			Name:         identity.Name,
			Type:         identity.Type,
			Aliases:      append([]string(nil), identity.Aliases...),
			Description:  identity.Description,
			RoutingRules: append([]string(nil), identity.RoutingRules...),
			Fallback:     identity.Fallback,
		}
		if fallback, exists := defaults[identity.Type]; exists {
			if capability.Description == "" {
				capability.Description = fallback.Description
			}
			if len(capability.RoutingRules) == 0 {
				capability.RoutingRules = fallback.RoutingRules
			}
		}
		if capability.Description == "" {
			capability.Description = fmt.Sprintf("Specialist worker in %s operations.", identity.Type)
		}
		active = append(active, capability)
	}
	return active
}

// BuildPlannerSystemPrompt formats the system prompt markdown file with available workers.
func BuildPlannerSystemPrompt(workers []WorkerCapability, promptFilePath string) string {
	template := defaultPromptTemplate

	// If a custom prompt markdown file is specified and exists, load it from disk
	if promptFilePath != "" {
		if content, err := os.ReadFile(promptFilePath); err == nil && len(content) > 0 {
			template = string(content)
		}
	} else {
		// Try default location on disk for live editing
		candidates := []string{
			"src/orchestrator/planner/manager_prompt.md",
			"config/prompts/manager_prompt.md",
		}
		for _, c := range candidates {
			if content, err := os.ReadFile(c); err == nil && len(content) > 0 {
				template = string(content)
				break
			}
		}
	}

	var workerBullets strings.Builder
	if len(workers) == 0 {
		workerBullets.WriteString("(NONE - All specialist worker agents are currently disabled in config/agents.json)\n")
	} else {
		for _, w := range workers {
			if strings.ToLower(w.Name) == "summarizer" {
				// Summarizer is a terminal gateway pipeline agent, never scheduled by manager
				continue
			}
			workerBullets.WriteString(fmt.Sprintf("- %s: %s\n", w.Name, w.Description))
			for _, r := range w.RoutingRules {
				workerBullets.WriteString(fmt.Sprintf("  • %s\n", r))
			}
			if w.Fallback != "" {
				workerBullets.WriteString(fmt.Sprintf("  • Fallback agent: %s\n", w.Fallback))
			}
		}
	}

	wsDir, artDir := systemConfigPaths()

	managerName := "Manager"
	if registry, err := manifest.LoadAgentRegistry("", ""); err == nil {
		if manager, ok := registry.Manager(); ok && strings.TrimSpace(manager.Name) != "" {
			managerName = manager.Name
		}
	}

	res := strings.Replace(template, "{{AVAILABLE_WORKERS}}", strings.TrimSpace(workerBullets.String()), 1)
	res = strings.Replace(res, "{{MANAGER_NAME}}", managerName, -1)
	res = strings.Replace(res, "{{WORKSPACE_DIR}}", wsDir, -1)
	res = strings.Replace(res, "{{ARTIFACTS_DIR}}", artDir, -1)
	return res
}

// systemConfigPaths resolves workspace/artifacts dirs from config/system.json,
// defaulting to ~/.config/ai_assistant. Shared by prompt formatting and the
// context layer's core-profile grounding.
func systemConfigPaths() (workspaceDir, artifactsDir string) {
	workspaceDir = filepath.Join(".config", "ai_assistant")
	if home, err := os.UserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
		workspaceDir = filepath.Join(home, ".config", "ai_assistant")
	}
	artifactsDir = filepath.Join(workspaceDir, "artifacts")
	configPath := filepath.Join("config", "system.json")
	if cfgDir := strings.TrimSpace(os.Getenv("AI_ASSISTANT_CONFIG_DIR")); cfgDir != "" {
		configPath = filepath.Join(cfgDir, "system.json")
	}
	if sysData, err := os.ReadFile(configPath); err == nil {
		var sysCfg struct {
			WorkspaceDir string `json:"workspace_dir"`
			ArtifactsDir string `json:"artifacts_dir"`
		}
		if err := json.Unmarshal(sysData, &sysCfg); err == nil {
			if sysCfg.WorkspaceDir != "" {
				workspaceDir = sysCfg.WorkspaceDir
				if sysCfg.ArtifactsDir == "" {
					artifactsDir = filepath.Join(workspaceDir, "artifacts")
				}
			}
			if sysCfg.ArtifactsDir != "" {
				artifactsDir = sysCfg.ArtifactsDir
			}
		}
	}
	return workspaceDir, artifactsDir
}

// workspaceDirFromSystemConfig resolves only the workspace dir (see systemConfigPaths).
func workspaceDirFromSystemConfig() string {
	workspaceDir, _ := systemConfigPaths()
	return workspaceDir
}
