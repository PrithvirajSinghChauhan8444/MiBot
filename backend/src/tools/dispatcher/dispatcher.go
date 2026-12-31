package dispatcher

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	researchtools "assistant/src/agents/research/AgentTools"
	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/auth"
	"assistant/src/connectors/google_connector/calendar"
	"assistant/src/connectors/google_connector/classroom"
	"assistant/src/connectors/google_connector/drive"
	"assistant/src/connectors/google_connector/gmail"
	"assistant/src/connectors/google_connector/tasks"
	"assistant/src/mcp"
	"assistant/src/tools"
	"assistant/src/tools/browser"
	configtools "assistant/src/tools/config"
	"assistant/src/tools/fs"
	"assistant/src/tools/git"
	"assistant/src/tools/github"
	"assistant/src/tools/hyprland"
	logtools "assistant/src/tools/logs"
	"assistant/src/tools/mobile"
	notifytools "assistant/src/tools/notify"
	schedulertools "assistant/src/tools/scheduler"
	signaltools "assistant/src/tools/signals"
	"assistant/src/tools/sys"
	"assistant/src/tools/workspace"
)

// RegisterAllTools instantiates and registers all canonical system, filesystem, git, net, workspace, and MCP tools.
// An optional workspaceDir anchors relative/default paths in fs, sys, and git tools away from the repo CWD.
func RegisterAllTools(registry *tools.ToolRegistry, configDir string, workspaceDirs ...string) error {
	if registry == nil {
		return fmt.Errorf("registry cannot be nil")
	}

	workspaceDir := ""
	if len(workspaceDirs) > 0 {
		workspaceDir = strings.TrimSpace(workspaceDirs[0])
	}

	googleClient := googleconnector.NewGoogleClient(configDir)
	gmailSvc := gmail.New(googleClient)
	calendarSvc := calendar.New(googleClient)
	tasksSvc := tasks.New(googleClient)
	driveSvc := drive.New(googleClient)
	classroomSvc := classroom.New(googleClient, driveSvc)

	allTools := []tools.Tool{
		// System Category
		sys.NewSysExecTool(workspaceDir),
		sys.NewSysProcessTool(),
		sys.NewSysPsTool(),
		sys.NewSysKillTool(),
		sys.NewSysVolumeGetTool(),
		sys.NewSysVolumeSetTool(),
		sys.NewSysVolumeMuteTool(),
		sys.NewSysBrightnessGetTool(),
		sys.NewSysBrightnessSetTool(),
		sys.NewSysLockTool(),
		sys.NewSysSuspendTool(),
		sys.NewSysHealthTool(),
		sys.NewSysClipboardCopyTool(),
		sys.NewSysClipboardPasteTool(),
		sys.NewSysLaunchAppTool(),
		sys.NewSysGetTimeTool(),
		sys.NewSysExecPythonTool(workspaceDir),

		// Filesystem Category
		fs.NewFsReadTool(workspaceDir),
		fs.NewFsWriteTool(workspaceDir),
		fs.NewFsDeleteTool(workspaceDir),
		fs.NewFsListTool(workspaceDir),
		fs.NewFsRipgrepTool(workspaceDir),
		fs.NewFsShareFileTool(workspaceDir),
		fs.NewDocParseTool(workspaceDir),
		fs.NewMediaReadTool(workspaceDir),
		fs.NewAudioTranscribeTool(workspaceDir),
		fs.NewAudioSpeakToolWithConfig(configDir, workspaceDir),

		// Git Category
		git.NewGitStatusTool(workspaceDir),
		git.NewGitDiffTool(workspaceDir),
		git.NewGitCommitTool(workspaceDir),

		// Workspace Category
		workspace.NewGmailListTool(gmailSvc),
		workspace.NewGmailReadTool(gmailSvc),
		workspace.NewGmailDownloadAttachmentTool(gmailSvc),
		workspace.NewGmailSendDraftTool(gmailSvc),
		workspace.NewGmailSendTool(gmailSvc),
		workspace.NewGmailReplyTool(gmailSvc),
		workspace.NewGmailCheckUnreadTool(gmailSvc),
		workspace.NewGmailLabelsListTool(gmailSvc),
		workspace.NewGmailLabelCreateTool(gmailSvc),
		workspace.NewGmailLabelEditTool(gmailSvc),
		workspace.NewGmailLabelDeleteTool(gmailSvc),
		workspace.NewGmailMessageLabelsTool(gmailSvc),
		workspace.NewCalendarListTool(calendarSvc),
		workspace.NewCalendarCreateEventTool(calendarSvc),
		workspace.NewCalendarEditEventTool(calendarSvc),
		workspace.NewCalendarDeleteEventTool(calendarSvc),
		workspace.NewCalendarListColorsTool(calendarSvc),
		workspace.NewCalendarSetEventColorTool(calendarSvc),
		workspace.NewTasksListTool(tasksSvc),
		workspace.NewTasksCreateTool(tasksSvc),
		workspace.NewTasksUpdateTool(tasksSvc),
		workspace.NewTasksDeleteTool(tasksSvc),
		workspace.NewDriveListTool(driveSvc),
		workspace.NewDriveDownloadTool(driveSvc),
		workspace.NewDriveUploadTool(driveSvc),
		workspace.NewDriveCreateFolderTool(driveSvc),
		workspace.NewDriveDeleteTool(driveSvc),
		workspace.NewDriveGetAboutTool(driveSvc),
		workspace.NewClassroomListCoursesTool(classroomSvc),
		workspace.NewClassroomListPostsTool(classroomSvc),
		workspace.NewClassroomListAssignmentsTool(classroomSvc),
		workspace.NewClassroomGetAssignmentTool(classroomSvc),
		workspace.NewClassroomListAnnouncementsTool(classroomSvc),
		workspace.NewClassroomDownloadMaterialsTool(classroomSvc),
		workspace.NewClassroomSubmitAssignmentTool(classroomSvc),
		workspace.NewGoogleAuthLoginTool(auth.New(googleClient)),
	}

	// Research Agent Tools (from AgentTools/tools.go)
	allTools = append(allTools, researchtools.GetAllTools()...)
	allTools = append(allTools, browser.GetAllBrowserTools(nil, workspaceDir)...)
	allTools = append(allTools, hyprland.GetAllHyprlandTools()...)
	allTools = append(allTools, mobile.GetAllMobileTools()...)
	allTools = append(allTools, github.GetAllTools(configDir)...)

	return registerToolSlice(registry, allTools)
}

// RegisterConfigTools registers self-configuration tools bound to the live control plane.
func RegisterConfigTools(registry *tools.ToolRegistry, deps configtools.Dependencies) error {
	if registry == nil {
		return fmt.Errorf("registry cannot be nil")
	}
	return registerToolSlice(registry, configtools.GetAllConfigTools(deps))
}

// RegisterNotifyTools registers OS desktop notification and alarm ring tools bound to svc.
func RegisterNotifyTools(registry *tools.ToolRegistry, svc notifytools.NotifyService) error {
	if registry == nil {
		return fmt.Errorf("registry cannot be nil")
	}
	return registerToolSlice(registry, notifytools.GetAllNotifyTools(svc))
}

// RegisterSchedulerTools registers scheduling, alarm, and smart routine tools bound to svc.
func RegisterSchedulerTools(registry *tools.ToolRegistry, svc schedulertools.ScheduleService) error {
	if registry == nil {
		return fmt.Errorf("registry cannot be nil")
	}
	return registerToolSlice(registry, schedulertools.GetAllSchedulerTools(svc))
}

// RegisterSignalTools registers signal-driven task assignment tools bound to svc.
func RegisterSignalTools(registry *tools.ToolRegistry, svc signaltools.SignalService) error {
	if registry == nil {
		return fmt.Errorf("registry cannot be nil")
	}
	return registerToolSlice(registry, signaltools.GetAllSignalTools(svc))
}

// RegisterLogTools registers self-diagnostic log inspection tools bound to logsDir and obs.
func RegisterLogTools(registry *tools.ToolRegistry, logsDir string, obs logtools.LogObserverService) error {
	if registry == nil {
		return fmt.Errorf("registry cannot be nil")
	}
	return registerToolSlice(registry, logtools.GetAllLogTools(logsDir, obs))
}

func registerToolSlice(registry *tools.ToolRegistry, toolList []tools.Tool) error {
	for _, t := range toolList {
		if err := registry.Register(t); err != nil {
			return fmt.Errorf("failed to register tool %q: %w", t.Metadata().Name, err)
		}
	}
	return nil
}

// MCPRuntimeOptions carries runtime workspace paths that MCP subprocesses need.
type MCPRuntimeOptions struct {
	WorkspaceDir string
	ArtifactsDir string
}

// RegisterMCPTools initializes the MCP Hub from mcp_servers.json (if present) and registers its tools.
func RegisterMCPTools(ctx context.Context, registry *tools.ToolRegistry, configDir string) (*mcp.Hub, error) {
	return RegisterMCPToolsWithOptions(ctx, registry, configDir, MCPRuntimeOptions{})
}

// RegisterMCPToolsWithOptions initializes the MCP Hub and exposes runtime workspace
// paths to MCP server processes through environment variables.
func RegisterMCPToolsWithOptions(ctx context.Context, registry *tools.ToolRegistry, configDir string, opts MCPRuntimeOptions) (*mcp.Hub, error) {
	if registry == nil {
		return nil, fmt.Errorf("registry cannot be nil")
	}

	mcpPath := filepath.Join(configDir, "mcp_servers.json")
	if _, err := os.Stat(mcpPath); os.IsNotExist(err) {
		return nil, nil
	}

	cfg, err := mcp.LoadConfigFile(mcpPath)
	if err != nil {
		return nil, fmt.Errorf("failed to load mcp config: %w", err)
	}
	cfg.SetDefaultEnv("AI_ASSISTANT_CONFIG_DIR", configDir)
	cfg.SetDefaultEnv("AI_ASSISTANT_WORKSPACE_DIR", opts.WorkspaceDir)
	cfg.SetDefaultEnv("AI_ASSISTANT_ARTIFACTS_DIR", opts.ArtifactsDir)

	hub := mcp.NewHub(cfg)
	if err := hub.StartAll(ctx); err != nil {
		return hub, fmt.Errorf("error starting mcp hub servers: %w", err)
	}

	if err := hub.RegisterAllTools(registry); err != nil {
		return hub, fmt.Errorf("error registering mcp tools: %w", err)
	}

	return hub, nil
}
