package orchestrator

import (
	"errors"
	"fmt"

	appctx "assistant/src/context"
	"assistant/src/gateway"
	"assistant/src/orchestrator/controller"
	"assistant/src/orchestrator/planner"
	"assistant/src/orchestrator/safety"
	"assistant/src/orchestrator/session"
	"assistant/src/telemetry"
)

var (
	// ErrNilStore indicates the orchestrator was provided a nil session.Store.
	ErrNilStore = errors.New("session store cannot be nil")
	// ErrPendingApprovalNotFound is returned when no in-flight turn is awaiting the provided request ID.
	ErrPendingApprovalNotFound = gateway.ErrPendingApprovalNotFound
)

// Orchestrator is an alias for Host to maintain seamless compatibility.
type Orchestrator = Host

// Config holds configuration parameters for initializing the Layer 2 Host and Controller.
type Config struct {
	Store             session.Store
	Gatekeeper        *safety.Gatekeeper
	Manager           *planner.ManagerAgent
	PromptFilePath    string
	Executor          TurnExecutor
	ArtifactsDir      string
	AgentsConfigPath  string
	WorkspaceDir      string
	ContextConfigPath string
	Telemetry         telemetry.Recorder
}

// New creates and wires the Host (Part 1) with the Controller (Part 2).
func New(cfg Config) (*Host, error) {
	if cfg.Store == nil {
		return nil, ErrNilStore
	}

	ctxCfg, err := appctx.LoadConfig(cfg.ContextConfigPath)
	if err != nil {
		return nil, fmt.Errorf("load context config: %w", err)
	}
	spillDir := cfg.ArtifactsDir
	if spillDir == "" && cfg.WorkspaceDir != "" {
		spillDir = appctx.ResolveTemplatePath(ctxCfg.Spillover.ArtifactsDir, cfg.WorkspaceDir)
	}
	spill := appctx.NewSpiller(spillDir, ctxCfg.Spillover.ThresholdBytes, ctxCfg.Spillover.PreviewLines)
	exec := cfg.Executor
	if exec == nil {
		exec = NewStandaloneExecutor()
	}

	// Part 2: Real Orchestrator Controller (LLM, DAG, Safety, Workers)
	ctrl := controller.New(controller.Config{
		Manager:          cfg.Manager,
		Gatekeeper:       cfg.Gatekeeper,
		Executor:         exec,
		Spillover:        spill,
		PromptFilePath:   cfg.PromptFilePath,
		AgentsConfigPath: cfg.AgentsConfigPath,
		Telemetry:        cfg.Telemetry,
	})

	// Part 1: Host (SQLite Session Store, Message History, Checkpoints)
	host, err := NewHost(HostConfig{
		Store:             cfg.Store,
		Controller:        ctrl,
		ContextConfig:     &ctxCfg,
		ContextConfigPath: cfg.ContextConfigPath,
		WorkspaceDir:      cfg.WorkspaceDir,
	})
	if err != nil {
		return nil, err
	}

	return host, nil
}
