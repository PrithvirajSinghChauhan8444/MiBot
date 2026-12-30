package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	"assistant/src/adapters/cli"
	"assistant/src/adapters/web"
	"assistant/src/bootstrap/workspacesync"
	"assistant/src/gateway"
	"assistant/src/notify"
	"assistant/src/scheduler"
	"assistant/src/skills"
	"assistant/src/tools"
	"assistant/src/tools/fs"
)

// NewWebAdapter constructs a WebAdapter wired to the Stack's gateway, notifier, scheduler, and daemons.
func NewWebAdapter(stack *Stack) *web.WebAdapter {
	adapter := web.NewWebAdapter(stack.Gateway)
	if stack != nil {
		adapter.SetAuditLogger(stack.AuditLog)
		adapter.SetTTSTool(fs.NewAudioSpeakToolWithConfig(stack.Config.ConfigDir))
		adapter.SetSTTTool(fs.NewAudioTranscribeTool())
	}
	if stack.Notifier != nil {
		adapter.SetNotifyService(stack.Notifier)
	}
	if stack.Scheduler != nil {
		adapter.SetScheduleService(stack.Scheduler)
	}
	if stack.Signals != nil {
		adapter.SetSignalService(stack.Signals)
	}
	adapter.SetDaemonService(newWebDaemonService(NewDaemonProvider(stack)))
	adapter.SetSkillCatalogService(newSkillCatalogAdapter(stack.Config.ConfigDir))
	configService := newWebConfigService(stack)
	adapter.SetConfigService(configService)
	adapter.SetTelegramSetupService(configService)
	adapter.SetMascotService(newWebMascotsService(stack))
	adapter.SetMemoryService(newWebMemoryService(stack))
	adapter.SetArtifactsService(newWebArtifactsService(stack))
	adapter.SetAttachmentService(newWebAttachmentsService(stack))
	adapter.SetEvalService(newWebEvalsService(stack))
	if stack != nil {
		adapter.SetWorkspaceSyncService(workspacesync.NewService(stack.Config.ConfigDir))
		if stack.Telemetry != nil && stack.Telemetry.Query != nil {
			adapter.SetMetricsService(stack.Telemetry.Query)
		}
	}

	webCfg := NormalizeWebConfig(stack.Config.Web)
	token, _ := ValidateWebConfig(webCfg)
	adapter.ConfigureSecurity(web.SecurityConfig{
		AllowedOrigins: webCfg.AllowedOrigins,
		AuthRequired:   webCfg.AuthRequired,
		AuthToken:      token,
		EnableWS:       webCfg.EnableWS,
		ServeStatic:    webCfg.ServeStatic,
		StaticDir:      webCfg.StaticDir,
	})
	return adapter
}

// NewConfiguredWebAdapter validates WebConfig (with optional addr override) and returns a configured WebAdapter.
func NewConfiguredWebAdapter(stack *Stack, addrOverride string) (*web.WebAdapter, string, error) {
	webCfg := NormalizeWebConfig(stack.Config.Web)
	if strings.TrimSpace(addrOverride) != "" {
		webCfg.Addr = strings.TrimSpace(addrOverride)
	}
	if _, err := ValidateWebConfig(webCfg); err != nil {
		return nil, "", err
	}
	stack.Config.Web = webCfg
	return NewWebAdapter(stack), webCfg.Addr, nil
}

type webDaemonServiceAdapter struct {
	provider cli.DaemonProvider
}

func newWebDaemonService(provider cli.DaemonProvider) web.DaemonService {
	if provider == nil {
		return nil
	}
	return &webDaemonServiceAdapter{provider: provider}
}

func (a *webDaemonServiceAdapter) ListDaemons() []web.DaemonStatus {
	list := a.provider.ListDaemons()
	out := make([]web.DaemonStatus, 0, len(list))
	for _, d := range list {
		out = append(out, web.DaemonStatus{
			Name:         d.Name,
			State:        d.State,
			Detail:       d.Detail,
			Active:       d.Active,
			Controllable: d.Controllable,
		})
	}
	return out
}

func (a *webDaemonServiceAdapter) StartDaemon(ctx context.Context, name string) error {
	return a.provider.StartDaemon(ctx, name)
}

func (a *webDaemonServiceAdapter) StopDaemon(ctx context.Context, name string) error {
	return a.provider.StopDaemon(ctx, name)
}

func (a *webDaemonServiceAdapter) RestartDaemon(ctx context.Context, name string) error {
	return a.provider.RestartDaemon(ctx, name)
}

type schedulerGatewayAdapter struct {
	gw *gateway.Gateway
}

func newSchedulerGatewayAdapter(gw *gateway.Gateway) *schedulerGatewayAdapter {
	return &schedulerGatewayAdapter{gw: gw}
}

func (a *schedulerGatewayAdapter) DispatchTurn(ctx context.Context, req scheduler.TurnDispatchRequest) (scheduler.TurnDispatchResult, error) {
	if a.gw == nil {
		return scheduler.TurnDispatchResult{}, errors.New("gateway is not initialized")
	}

	turnCtx, cancel := context.WithTimeout(ctx, 4*time.Minute)
	defer cancel()

	inbound := gateway.InboundTurnRequest{
		SessionID:           req.SessionID,
		UserID:              "scheduler:daemon",
		Channel:             gateway.ClientTypeInternal,
		Trigger:             gateway.TriggerAutonomous,
		TargetAgent:         req.TargetAgent,
		AllowedCapabilities: req.AllowedCapabilities,
		Prompt:              req.Prompt,
	}

	eventCh, normalized, err := a.gw.SubmitTurn(turnCtx, inbound)
	if err != nil {
		return scheduler.TurnDispatchResult{}, err
	}

	var answer strings.Builder
	var finalChunk string
	var turnID string
	var turnErr error

	for ev := range eventCh {
		if ev.TurnID != "" {
			turnID = ev.TurnID
		}
		switch ev.Type {
		case gateway.EventTokenChunk:
			answer.WriteString(ev.TextDelta)
		case gateway.EventTurnComplete:
			if ev.TextDelta != "" {
				finalChunk = ev.TextDelta
			}
		case gateway.EventTurnError:
			if ev.Error != "" {
				turnErr = errors.New(ev.Error)
			}
		}
	}

	if turnErr != nil {
		return scheduler.TurnDispatchResult{SessionID: normalized.SessionID, TurnID: turnID}, turnErr
	}

	output := strings.TrimSpace(answer.String())
	if output == "" {
		output = strings.TrimSpace(finalChunk)
	}
	return scheduler.TurnDispatchResult{
		SessionID: normalized.SessionID,
		TurnID:    turnID,
		Output:    output,
	}, nil
}

func (a *schedulerGatewayAdapter) PublishSchedulerEvent(ctx context.Context, ev scheduler.SchedulerEvent) {
	if a.gw == nil || a.gw.ObserverHub() == nil {
		return
	}
	ts := ev.Timestamp
	if ts.IsZero() {
		ts = time.Now().UTC()
	}
	a.gw.ObserverHub().ProcessEvent(ctx, gateway.OutboundEvent{
		SessionID: fmt.Sprintf("scheduler_%s", ev.ItemID),
		Type:      gateway.EventSystemLog,
		Timestamp: ts,
		AgentName: "SchedulerDaemon",
		Log: &gateway.LogEntry{
			Timestamp: ts,
			Severity:  gateway.LogSeverityInfo,
			Component: "scheduler",
			Message:   fmt.Sprintf("[%s] %s (%s): %s", ev.Type, ev.ItemName, ev.Kind, ev.Message),
		},
	})
}

func newAudioSpeakFunc(configDir string) notify.SpeakFunc {
	ttsTool := fs.NewAudioSpeakToolWithConfig(configDir)
	return func(ctx context.Context, text string) error {
		payload, err := json.Marshal(map[string]interface{}{
			"text": text,
			"play": true,
		})
		if err != nil {
			return err
		}
		res, err := ttsTool.Execute(ctx, string(payload))
		if err != nil {
			return err
		}
		if res != nil && res.IsError {
			return errors.New(strings.TrimSpace(res.Stderr))
		}
		return nil
	}
}

type schedulerToolInvoker struct {
	registry *tools.ToolRegistry
}

func newSchedulerToolInvoker(registry *tools.ToolRegistry) *schedulerToolInvoker {
	if registry == nil {
		return nil
	}
	return &schedulerToolInvoker{registry: registry}
}

func (i *schedulerToolInvoker) InvokeTool(ctx context.Context, name string, argsJSON string) (string, error) {
	if i == nil || i.registry == nil {
		return "", errors.New("tool registry is not initialized")
	}
	res, err := i.registry.Execute(ctx, name, argsJSON)
	if err != nil {
		return "", err
	}
	if res == nil {
		return "", nil
	}
	if res.IsError {
		errMsg := strings.TrimSpace(res.Stderr)
		if errMsg == "" {
			errMsg = strings.TrimSpace(res.Stdout)
		}
		return "", fmt.Errorf("tool %q failed: %s", name, errMsg)
	}
	return strings.TrimSpace(res.Stdout), nil
}

type skillCatalogAdapter struct {
	registry *skills.Registry
}

func newSkillCatalogAdapter(configDir string) *skillCatalogAdapter {
	skillsCfg := filepath.Join(configDir, "skills.json")
	systemCfg := filepath.Join(configDir, "system.json")
	return &skillCatalogAdapter{
		registry: skills.NewRegistryWithPaths(skillsCfg, systemCfg),
	}
}

func (a *skillCatalogAdapter) DiscoverSkills() ([]web.SkillMetadata, error) {
	list, err := a.registry.Load()
	if err != nil {
		return nil, err
	}
	out := make([]web.SkillMetadata, 0, len(list))
	for _, s := range list {
		out = append(out, web.SkillMetadata{
			Name:        s.Name,
			Description: s.Description,
			Source:      s.Source,
		})
	}
	return out, nil
}
