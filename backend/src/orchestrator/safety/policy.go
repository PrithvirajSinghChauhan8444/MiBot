package safety

import (
	"encoding/json"
	"fmt"
	"os"
	"sort"
	"strings"
	"sync"

	"assistant/src/gateway"
	"assistant/src/orchestrator/manifest"
)

// SafetyMode defines global execution autonomy for the Safety Gatekeeper.
type SafetyMode string

const (
	ModeSupervised SafetyMode = "supervised"
	ModeReadOnly   SafetyMode = "read_only"
	ModeTrusted    SafetyMode = "trusted"
)

// RiskLevel defines the risk tier of a system or external action.
type RiskLevel string

const (
	RiskLow    RiskLevel = "LOW"    // Read-only tools (fs_read, net_fetch, git_status, gmail_list)
	RiskMedium RiskLevel = "MEDIUM" // Modifying non-critical files, draft creation (fs_write, draft)
	RiskHigh   RiskLevel = "HIGH"   // Destructive tools (fs_delete, sys_exec, sys_kill, git_commit)
)

// ToolPolicy defines execution permissions and risk constraints for a single tool.
type ToolPolicy struct {
	ToolName            string    `json:"tool_name"`
	Risk                RiskLevel `json:"risk"`
	RequiresInteractive bool      `json:"requires_interactive"` // If true, forbidden in AUTONOMOUS mode
	RequiresHITL        *bool     `json:"requires_hitl,omitempty"`
	RequiredCapability  string    `json:"required_capability"` // Matches gateway.AllowedCapabilities
}

// EvaluationResult contains the safety verdict for a tool invocation.
type EvaluationResult struct {
	Allowed      bool      `json:"allowed"`
	RequiresHITL bool      `json:"requires_hitl"`
	Risk         RiskLevel `json:"risk"`
	Reason       string    `json:"reason"`
}

// Gatekeeper verifies tool action requests against safety policies and trigger modes.
type Gatekeeper struct {
	mu       sync.RWMutex
	mode     SafetyMode
	policies map[string]ToolPolicy
}

// NewGatekeeper initializes a Gatekeeper populated with default standard tool policies.
func NewGatekeeper() *Gatekeeper {
	gk := &Gatekeeper{
		mode:     ModeSupervised,
		policies: make(map[string]ToolPolicy),
	}
	gk.registerDefaults()
	return gk
}

// Mode returns the current global safety mode.
func (g *Gatekeeper) Mode() SafetyMode {
	g.mu.RLock()
	defer g.mu.RUnlock()
	if g.mode == "" {
		return ModeSupervised
	}
	return g.mode
}

// SetMode updates the global safety mode deterministically.
func (g *Gatekeeper) SetMode(mode SafetyMode) error {
	normalized := SafetyMode(strings.ToLower(strings.TrimSpace(string(mode))))
	switch normalized {
	case ModeSupervised, ModeReadOnly, ModeTrusted:
		g.mu.Lock()
		g.mode = normalized
		g.mu.Unlock()
		return nil
	default:
		return fmt.Errorf("unsupported safety mode %q", mode)
	}
}

// ListPolicies returns a sorted snapshot of registered tool policies.
func (g *Gatekeeper) ListPolicies() []ToolPolicy {
	g.mu.RLock()
	defer g.mu.RUnlock()
	out := make([]ToolPolicy, 0, len(g.policies))
	for _, p := range g.policies {
		out = append(out, p)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].ToolName < out[j].ToolName
	})
	return out
}

// SetToolHITL toggles explicit HITL requirement for a tool policy.
func (g *Gatekeeper) SetToolHITL(toolName string, requireApproval bool) {
	key := strings.ToLower(strings.TrimSpace(toolName))
	g.mu.Lock()
	defer g.mu.Unlock()
	p, ok := g.policies[key]
	if !ok {
		p = ToolPolicy{
			ToolName:            key,
			Risk:                RiskMedium,
			RequiresInteractive: requireApproval,
		}
	}
	val := requireApproval
	p.RequiresHITL = &val
	g.policies[key] = p
}

// GetPolicy returns the registered policy for a tool name, if present.
func (g *Gatekeeper) GetPolicy(toolName string) (ToolPolicy, bool) {
	key := strings.ToLower(strings.TrimSpace(toolName))
	g.mu.RLock()
	defer g.mu.RUnlock()
	p, ok := g.policies[key]
	return p, ok
}

// RegisterPolicy registers or overrides a policy for a specific tool.
func (g *Gatekeeper) RegisterPolicy(policy ToolPolicy) {
	key := strings.ToLower(strings.TrimSpace(policy.ToolName))
	if key == "" {
		return
	}
	policy.ToolName = key
	g.mu.Lock()
	defer g.mu.Unlock()
	if !isValidRiskLevel(policy.Risk) {
		if existing, ok := g.policies[key]; ok && isValidRiskLevel(existing.Risk) {
			policy.Risk = existing.Risk
		} else {
			policy.Risk = RiskMedium
		}
	}
	g.policies[key] = policy
}

type safetyPolicyFileEntry struct {
	Name                string    `json:"name"`
	ToolName            string    `json:"tool_name"`
	Risk                RiskLevel `json:"risk"`
	RequiresInteractive *bool     `json:"requires_interactive"`
	RequiresHITL        *bool     `json:"requires_hitl"`
	RequiredCapability  string    `json:"required_capability"`
}

func (e safetyPolicyFileEntry) canonicalName() string {
	if name := strings.TrimSpace(e.Name); name != "" {
		return strings.ToLower(name)
	}
	return strings.ToLower(strings.TrimSpace(e.ToolName))
}

func isValidRiskLevel(risk RiskLevel) bool {
	switch risk {
	case RiskLow, RiskMedium, RiskHigh:
		return true
	default:
		return false
	}
}

type safetyPolicyConfigFile struct {
	DefaultUnknownToolRisk RiskLevel               `json:"default_unknown_tool_risk"`
	Tools                  []safetyPolicyFileEntry `json:"tools"`
}

// LoadPoliciesFromFile loads and overrides tool safety policies from a JSON configuration file.
func (g *Gatekeeper) LoadPoliciesFromFile(path string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return fmt.Errorf("failed to read policy config %q: %w", path, err)
	}

	var cfg safetyPolicyConfigFile
	if err := json.Unmarshal(data, &cfg); err != nil {
		return fmt.Errorf("failed to parse policy config %q: %w", path, err)
	}

	for _, entry := range cfg.Tools {
		if policy, ok := g.buildPolicyFromFileEntry(entry); ok {
			g.RegisterPolicy(policy)
		}
	}
	return nil
}

func (g *Gatekeeper) buildPolicyFromFileEntry(entry safetyPolicyFileEntry) (ToolPolicy, bool) {
	key := entry.canonicalName()
	if key == "" {
		return ToolPolicy{}, false
	}
	existing, hasExisting := g.GetPolicy(key)
	risk := resolveEntryRisk(entry.Risk, existing, hasExisting)
	reqInteractive := existing.RequiresInteractive
	if entry.RequiresInteractive != nil {
		reqInteractive = *entry.RequiresInteractive
	}
	reqCap := strings.TrimSpace(entry.RequiredCapability)
	if reqCap == "" && hasExisting {
		reqCap = existing.RequiredCapability
	}
	reqHITL := entry.RequiresHITL
	if reqHITL == nil && hasExisting {
		reqHITL = existing.RequiresHITL
	}
	return ToolPolicy{
		ToolName:            key,
		Risk:                risk,
		RequiresInteractive: reqInteractive,
		RequiresHITL:        reqHITL,
		RequiredCapability:  reqCap,
	}, true
}

func resolveEntryRisk(raw RiskLevel, existing ToolPolicy, hasExisting bool) RiskLevel {
	risk := RiskLevel(strings.ToUpper(strings.TrimSpace(string(raw))))
	if isValidRiskLevel(risk) {
		return risk
	}
	if hasExisting && isValidRiskLevel(existing.Risk) {
		return existing.Risk
	}
	return RiskMedium
}

// RegisterManifestPolicies registers tool policies and risk levels declared in agent manifests.
func (g *Gatekeeper) RegisterManifestPolicies(manifests []*manifest.AgentManifest) {
	for _, m := range manifests {
		if m.AgentIdentifier != "" {
			g.RegisterPolicy(ToolPolicy{
				ToolName:            strings.ToLower(m.AgentIdentifier),
				Risk:                RiskLow,
				RequiresInteractive: false,
				RequiredCapability:  strings.ToLower(m.AgentIdentifier),
			})
		}
		for _, tool := range m.Tools {
			risk := RiskLevel(strings.ToUpper(tool.Risk))
			if risk != RiskLow && risk != RiskMedium && risk != RiskHigh {
				risk = RiskLow
			}
			g.RegisterPolicy(ToolPolicy{
				ToolName:            strings.ToLower(tool.Name),
				Risk:                risk,
				RequiresInteractive: risk == RiskHigh,
				RequiredCapability:  tool.RequiredCapability,
			})
		}
	}
}

// LoadPoliciesFromManifests loads and registers tool policies from active agent manifests.
func (g *Gatekeeper) LoadPoliciesFromManifests(configPath, agentsDir string) error {
	manifests, err := manifest.LoadActiveManifests(configPath, agentsDir)
	if err != nil {
		return err
	}
	manifestList := make([]*manifest.AgentManifest, 0, len(manifests))
	for _, m := range manifests {
		manifestList = append(manifestList, m)
	}
	g.RegisterManifestPolicies(manifestList)
	return nil
}

// Evaluate evaluates whether a tool is permitted to run under the active session constraints.
func (g *Gatekeeper) Evaluate(toolName string, trigger gateway.TriggerType, allowedCapabilities []string) EvaluationResult {
	canonicalName := strings.ToLower(strings.TrimSpace(toolName))
	g.mu.RLock()
	policy, found := g.policies[canonicalName]
	mode := g.mode
	g.mu.RUnlock()
	if mode == "" {
		mode = ModeSupervised
	}

	// Unknown tools default conservatively to high risk requiring interactive human presence
	if !found {
		policy = ToolPolicy{
			ToolName:            canonicalName,
			Risk:                RiskHigh,
			RequiresInteractive: true,
			RequiredCapability:  "system_exec",
		}
	}

	// Rule 0: Read-only mode blocks all non-LOW risk (mutating/destructive) tools
	if mode == ModeReadOnly && policy.Risk != RiskLow {
		return EvaluationResult{
			Allowed:      false,
			RequiresHITL: false,
			Risk:         policy.Risk,
			Reason:       fmt.Sprintf("tool %q (%s risk) is blocked in read_only safety mode", toolName, policy.Risk),
		}
	}

	// Rule 1: Check autonomous mode restriction
	if trigger == gateway.TriggerAutonomous && policy.RequiresInteractive {
		return EvaluationResult{
			Allowed:      false,
			RequiresHITL: false,
			Risk:         policy.Risk,
			Reason:       fmt.Sprintf("tool %q requires interactive user mode and is forbidden in autonomous trigger mode", toolName),
		}
	}

	// Rule 2: Check required capability scope (if capabilities are specified)
	if policy.RequiredCapability != "" && len(allowedCapabilities) > 0 {
		if !hasCapability(allowedCapabilities, policy.RequiredCapability) {
			return EvaluationResult{
				Allowed:      false,
				RequiresHITL: false,
				Risk:         policy.Risk,
				Reason:       fmt.Sprintf("tool %q requires capability %q which is not granted in allowed scope", toolName, policy.RequiredCapability),
			}
		}
	}

	// Rule 3: Explicit per-tool HITL override (when not in trusted mode for non-high tools)
	if policy.RequiresHITL != nil {
		if *policy.RequiresHITL || (policy.Risk == RiskHigh && mode != ModeTrusted) {
			if *policy.RequiresHITL {
				return EvaluationResult{
					Allowed:      true,
					RequiresHITL: true,
					Risk:         policy.Risk,
					Reason:       fmt.Sprintf("tool %q requires user approval by policy rule", toolName),
				}
			}
		}
		if policy.Risk != RiskHigh {
			return EvaluationResult{
				Allowed:      true,
				RequiresHITL: false,
				Risk:         policy.Risk,
				Reason:       "action conforms to safety policies",
			}
		}
	}

	// Rule 4: High risk tools in interactive mode require Human-In-The-Loop clearance
	if policy.Risk == RiskHigh {
		return EvaluationResult{
			Allowed:      true,
			RequiresHITL: true,
			Risk:         RiskHigh,
			Reason:       fmt.Sprintf("tool %q is classified as HIGH risk and requires user approval", toolName),
		}
	}

	// Safe to execute immediately
	return EvaluationResult{
		Allowed:      true,
		RequiresHITL: false,
		Risk:         policy.Risk,
		Reason:       "action conforms to safety policies",
	}
}

func (g *Gatekeeper) registerDefaults() {
	// Low Risk (Read-only)
	lowRiskTools := []struct {
		name string
		cap  string
	}{
		{"fs_read", "fs_read"},
		{"fs_list", "fs_read"},
		{"fs_ripgrep", "fs_read"},
		{"git_status", "git"},
		{"git_diff", "git"},
		{"net_search", "network"},
		{"net_fetch", "network"},
		{"gmail_list", "email"},
		{"gmail_read", "email"},
		{"gmail_labels_list", "email"},
		{"calendar_list", "calendar"},
		{"calendar_list_colors", "calendar"},
		{"classroom_list_courses", "classroom"},
		{"classroom_list_posts", "classroom"},
		{"classroom_list_assignments", "classroom"},
		{"classroom_get_assignment", "classroom"},
		{"classroom_list_announcements", "classroom"},
		{"memory_search", "memory"},
		{"memory_read", "memory"},
		{"consult_memory", "memory"},
		{"curiosity_scan_system", "curiosity"},
		{"curiosity_scan_directories", "curiosity"},
		{"curiosity_scan_apps", "curiosity"},
		{"curiosity_scan_bindings", "curiosity"},
		{"curiosity_save_audit", "memory"},
		{"curiosity_profile_gap_check", "memory"},
		{"curiosity_get_questions", "curiosity"},
		{"curiosity_ask_question", "curiosity"},
		{"curiosity_remember_fact", "memory"},
		{"config_list_agents", "config"},
		{"config_list_models", "config"},
		{"config_list_tools", "config"},
		{"config_get_system", "config"},
		{"config_list_personas", "config"},
		{"config_get_speech", "config"},
		{"audio_speak", "system:hardware"},
		{"github_auth_status", "github:read"},
		{"github_get_profile", "github:read"},
		{"github_list_repos", "github:read"},
		{"github_get_recent_activity", "github:read"},
		{"github_get_contribution_calendar", "github:read"},
		{"github_list_commits", "github:read"},
		{"github_list_branches", "github:read"},
		{"github_get_file_content", "github:read"},
		{"github_search_code", "github:read"},
		{"sys_notify", "notify"},
		{"sys_alarm_ring", "notify"},
		{"schedule_list", "scheduler"},
		{"schedule_history", "scheduler"},
		{"schedule_presets", "scheduler"},
		{"schedule_snooze", "scheduler"},
		{"schedule_dismiss", "scheduler"},
	}
	for _, t := range lowRiskTools {
		g.RegisterPolicy(ToolPolicy{
			ToolName:            t.name,
			Risk:                RiskLow,
			RequiresInteractive: false,
			RequiredCapability:  t.cap,
		})
	}

	// Medium Risk (Non-destructive modifications)
	mediumRiskTools := []struct {
		name string
		cap  string
	}{
		{"fs_write", "fs_write"},
		{"gmail_send_draft", "email"},
		{"gmail_label_create", "email"},
		{"gmail_label_edit", "email"},
		{"gmail_message_labels", "email"},
		{"calendar_set_event_color", "calendar"},
		{"memory_store_fact", "memory"},
		{"memory_update_profile", "memory"},
		{"memory_update_account", "memory"},
		{"memory_add", "memory"},
		{"memory_create", "memory"},
		{"memory_remove", "memory"},
		{"config_set_agent_status", "config"},
		{"config_set_agent_name", "config"},
		{"config_set_agent_model", "config"},
		{"config_set_tool_status", "config"},
		{"config_set_system", "config"},
		{"config_set_persona", "config"},
		{"config_set_speech", "config"},
		{"schedule_create", "scheduler"},
		{"schedule_update", "scheduler"},
		{"schedule_delete", "scheduler"},
		{"schedule_trigger_now", "scheduler"},
	}
	for _, t := range mediumRiskTools {
		g.RegisterPolicy(ToolPolicy{
			ToolName:            t.name,
			Risk:                RiskMedium,
			RequiresInteractive: false,
			RequiredCapability:  t.cap,
		})
	}

	// Standard specialist worker agents
	workerAgents := []struct {
		name string
		cap  string
	}{
		{"system", "system"},
		{"browser", "browser"},
		{"research", "research"},
		{"productivity", "productivity"},
		{"memory", "memory"},
		{"curiosity", "curiosity"},
		{"config", "config"},
		{"manager", "manager"},
		{"summarizer", "summarizer"},
	}
	for _, w := range workerAgents {
		g.RegisterPolicy(ToolPolicy{
			ToolName:            w.name,
			Risk:                RiskLow,
			RequiresInteractive: false,
			RequiredCapability:  w.cap,
		})
	}

	// High Risk (Destructive actions & shell execution)
	highRiskTools := []struct {
		name string
		cap  string
	}{
		{"sys_exec", "system_exec"},
		{"sys_kill", "system_kill"},
		{"fs_delete", "fs_delete"},
		{"git_commit", "git"},
		{"git_push", "git"},
		{"memory_delete", "memory"},
		{"gmail_label_delete", "email"},
	}
	for _, t := range highRiskTools {
		g.RegisterPolicy(ToolPolicy{
			ToolName:            t.name,
			Risk:                RiskHigh,
			RequiresInteractive: true,
			RequiredCapability:  t.cap,
		})
	}
}

func hasCapability(caps []string, required string) bool {
	for _, c := range caps {
		if c == "*" || strings.EqualFold(c, required) {
			return true
		}
	}
	return false
}
