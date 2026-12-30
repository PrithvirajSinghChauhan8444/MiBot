package gateway

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"assistant/src/orchestrator/manifest"
)

var (
	// ErrCannotDisableManager is returned when attempting to disable the core manager agent.
	ErrCannotDisableManager = errors.New("cannot disable manager: manager is a protected core agent")
	// ErrCannotDisableConfig is returned when attempting to disable the core config agent.
	ErrCannotDisableConfig = errors.New("cannot disable config: config is a protected core agent")
	// ErrAgentNotFound is returned when an agent is not registered in config/agents.json.
	ErrAgentNotFound = errors.New("agent not found in catalog")
)

var catalogMu sync.Mutex

// GetAgentCatalog reads config/agents.json and agent manifests to construct a runtime catalog snapshot.
func (g *Gateway) GetAgentCatalog() (*AgentCatalogSnapshot, error) {
	catalogMu.Lock()
	defer catalogMu.Unlock()

	cfgPath := manifest.ResolvePath("config/agents.json")
	agentsDir := manifest.ResolvePath("src/agents")

	data, err := os.ReadFile(cfgPath)
	if err != nil {
		return nil, fmt.Errorf("failed to read agents configuration %q: %w", cfgPath, err)
	}

	var rawRegistry map[string]map[string]interface{}
	if err := json.Unmarshal(data, &rawRegistry); err != nil {
		return nil, fmt.Errorf("failed to parse agents configuration: %w", err)
	}

	snapshot := &AgentCatalogSnapshot{
		TotalAgents: len(rawRegistry),
		Agents:      make(map[string]AgentStatusInfo),
	}

	for id, cfg := range rawRegistry {
		cleanID := strings.ToLower(id)
		enabled := true
		if val, ok := cfg["enabled"].(bool); ok {
			enabled = val
		}

		if enabled {
			snapshot.ActiveAgents++
		} else {
			snapshot.DisabledAgents++
		}

		isCore := cleanID == "manager" || cleanID == "config"
		agentType := cleanID
		if rawType, ok := cfg["type"].(string); ok && strings.TrimSpace(rawType) != "" {
			agentType = strings.ToLower(strings.TrimSpace(rawType))
		}
		configuredName := ""
		if rawName, ok := cfg["name"].(string); ok {
			configuredName = strings.TrimSpace(rawName)
		}
		displayName := strings.ToUpper(cleanID[:1]) + cleanID[1:]
		if configuredName != "" {
			displayName = configuredName
		}
		assignedModel := "default"
		if m, ok := cfg["model"].(string); ok && m != "" {
			assignedModel = m
		}

		var modelOverride *string
		if mo, ok := cfg["model_override"].(string); ok && mo != "" {
			modelOverride = &mo
			assignedModel = mo
		}

		cfgPathStr := ""
		if cp, ok := cfg["config_path"].(string); ok {
			cfgPathStr = cp
		}

		var aliases []string
		var capabilities []string
		var declaredTools []string

		manifestPath := resolveCatalogManifestPath(cfgPathStr, agentsDir, agentType)
		if manifestPath != "" {
			if m, err := manifest.LoadManifest(manifestPath); err == nil && m != nil {
				if configuredName == "" && m.DisplayName != "" {
					displayName = m.DisplayName
				}
				if m.Model.Default != "" && modelOverride == nil && assignedModel == "default" {
					assignedModel = m.Model.Default
				}
				if cleanID == agentType {
					aliases = append(aliases, m.AgentAliases...)
				}
				capabilities = append(capabilities, m.AgentAliases...)
				capabilities = append(capabilities, m.RoutingRules...)
				for _, t := range m.Tools {
					declaredTools = append(declaredTools, t.Name)
				}
			}
		}
		aliases = mergeUniqueAliases(aliases, cfg["aliases"])

		snapshot.Agents[cleanID] = AgentStatusInfo{
			Identifier:    cleanID,
			DisplayName:   displayName,
			AgentType:     agentType,
			Aliases:       aliases,
			Enabled:       enabled,
			IsCore:        isCore,
			AssignedModel: assignedModel,
			ModelOverride: modelOverride,
			Capabilities:  capabilities,
			DeclaredTools: declaredTools,
			ConfigPath:    cfgPathStr,
		}
	}

	return snapshot, nil
}

// ResolveAgentID resolves an agent id, nickname, or alias to its canonical id.
func (g *Gateway) ResolveAgentID(raw string) (string, error) {
	cleaned := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(raw), "@"))
	if cleaned == "" {
		return "", ErrAgentNotFound
	}
	if canonical, ok := canonicalAgentTarget(cleaned); ok {
		return canonical, nil
	}
	return "", ErrAgentNotFound
}

// fieldChange records one audited configuration field transition.
type fieldChange struct {
	field    string
	oldValue string
	newValue string
}

// SetAgentStatus enables or disables a specialist agent and persists the update atomically.
func (g *Gateway) SetAgentStatus(agentID string, enabled bool) error {
	return g.SetAgentStatusBy("user", agentID, enabled)
}

// SetAgentStatusBy is SetAgentStatus attributed to an explicit audit actor.
func (g *Gateway) SetAgentStatusBy(actor, agentID string, enabled bool) error {
	catalogMu.Lock()
	cfgPath := manifest.ResolvePath("config/agents.json")
	agentsDir := manifest.ResolvePath("src/agents")
	rawRegistry, err := readRawAgentRegistry(cfgPath)
	if err != nil {
		catalogMu.Unlock()
		return err
	}

	cleanID, exists := resolveCatalogEntryID(rawRegistry, agentsDir, agentID)
	if !exists {
		catalogMu.Unlock()
		return ErrAgentNotFound
	}
	if cleanID == "manager" && !enabled {
		catalogMu.Unlock()
		return ErrCannotDisableManager
	}
	if cleanID == "config" && !enabled {
		catalogMu.Unlock()
		return ErrCannotDisableConfig
	}

	entry := rawRegistry[cleanID]
	oldEnabled := true
	if val, ok := entry["enabled"].(bool); ok {
		oldEnabled = val
	}
	entry["enabled"] = enabled
	rawRegistry[cleanID] = entry

	if err := validateAndWriteRegistry(cfgPath, agentsDir, rawRegistry); err != nil {
		catalogMu.Unlock()
		return err
	}
	catalogMu.Unlock()

	g.logConfigChange(context.Background(), actor, cleanID, "enabled", fmt.Sprintf("%v", oldEnabled), fmt.Sprintf("%v", enabled))

	// Broadcast status change event to observers
	if g.hub != nil {
		g.hub.ProcessEvent(context.Background(), OutboundEvent{
			Type:      EventAgentStatusChanged,
			AgentName: cleanID,
			Timestamp: time.Now().UTC(),
			StatusMsg: fmt.Sprintf("Agent %q status changed to enabled=%v", cleanID, enabled),
		})
	}

	return nil
}

// RenameAgent updates an agent's unique human-facing name after validating registry uniqueness.
func (g *Gateway) RenameAgent(agentID string, newName string) error {
	return g.RenameAgentBy("user", agentID, newName)
}

// RenameAgentBy is RenameAgent attributed to an explicit audit actor.
func (g *Gateway) RenameAgentBy(actor, agentID, newName string) error {
	return g.UpdateAgentConfigBy(actor, agentID, AgentConfigUpdate{
		Name: &newName,
	})
}

// UpdateAgentConfig modifies runtime parameters such as name, model override, or temperature.
func (g *Gateway) UpdateAgentConfig(agentID string, update AgentConfigUpdate) error {
	return g.UpdateAgentConfigBy("user", agentID, update)
}

// UpdateAgentConfigBy is UpdateAgentConfig attributed to an explicit audit actor.
func (g *Gateway) UpdateAgentConfigBy(actor, agentID string, update AgentConfigUpdate) error {
	catalogMu.Lock()
	cfgPath := manifest.ResolvePath("config/agents.json")
	agentsDir := manifest.ResolvePath("src/agents")
	rawRegistry, err := readRawAgentRegistry(cfgPath)
	if err != nil {
		catalogMu.Unlock()
		return err
	}

	cleanID, exists := resolveCatalogEntryID(rawRegistry, agentsDir, agentID)
	if !exists {
		catalogMu.Unlock()
		return ErrAgentNotFound
	}

	entry := rawRegistry[cleanID]
	changes := make([]fieldChange, 0, 4)
	if update.Name != nil {
		trimmedName := strings.TrimSpace(*update.Name)
		if _, err := manifest.NormalizeAgentName(trimmedName); err != nil {
			catalogMu.Unlock()
			return err
		}
		changes = append(changes, fieldChange{"name", auditlogString(entry["name"]), trimmedName})
		entry["name"] = trimmedName
	}

	if update.ModelOverride != nil {
		modelField := "model_override"
		if cleanID == "manager" {
			modelField = "model"
		}
		changes = append(changes, fieldChange{modelField, auditlogString(entry[modelField]), *update.ModelOverride})
		entry[modelField] = *update.ModelOverride
	}

	if update.Temperature != nil {
		changes = append(changes, fieldChange{"temperature", auditlogString(entry["temperature"]), fmt.Sprintf("%v", *update.Temperature)})
		entry["temperature"] = *update.Temperature
	}

	if update.MaxIterations != nil {
		changes = append(changes, fieldChange{"max_iterations", auditlogString(entry["max_iterations"]), fmt.Sprintf("%d", *update.MaxIterations)})
		entry["max_iterations"] = *update.MaxIterations
	}

	rawRegistry[cleanID] = entry

	if err := validateAndWriteRegistry(cfgPath, agentsDir, rawRegistry); err != nil {
		catalogMu.Unlock()
		return err
	}
	catalogMu.Unlock()

	for _, change := range changes {
		g.logConfigChange(context.Background(), actor, cleanID, change.field, change.oldValue, change.newValue)
	}

	if g.hub != nil {
		g.hub.ProcessEvent(context.Background(), OutboundEvent{
			Type:      EventStatusUpdate,
			AgentName: cleanID,
			Timestamp: time.Now().UTC(),
			StatusMsg: fmt.Sprintf("Agent %q configuration updated", cleanID),
		})
	}

	return nil
}

func auditlogString(value interface{}) string {
	switch typed := value.(type) {
	case nil:
		return ""
	case string:
		return typed
	case bool:
		if typed {
			return "true"
		}
		return "false"
	default:
		return fmt.Sprintf("%v", typed)
	}
}

func resolveCatalogManifestPath(cfgPathStr, agentsDir, agentType string) string {
	if strings.TrimSpace(cfgPathStr) != "" {
		resolved := manifest.ResolvePath(cfgPathStr)
		if info, err := os.Stat(resolved); err == nil && !info.IsDir() {
			return resolved
		}
	}
	return manifest.FindAgentConfigFile(filepath.Join(agentsDir, agentType), agentType)
}

func mergeUniqueAliases(base []string, rawExtra interface{}) []string {
	seen := make(map[string]bool, len(base))
	out := make([]string, 0, len(base))
	add := func(item string) {
		trimmed := strings.TrimSpace(item)
		if trimmed == "" {
			return
		}
		key := strings.ToLower(trimmed)
		if seen[key] {
			return
		}
		seen[key] = true
		out = append(out, trimmed)
	}
	for _, a := range base {
		add(a)
	}
	if items, ok := rawExtra.([]interface{}); ok {
		for _, item := range items {
			if s, ok := item.(string); ok {
				add(s)
			}
		}
	}
	return out
}

func readRawAgentRegistry(cfgPath string) (map[string]map[string]interface{}, error) {
	data, err := os.ReadFile(cfgPath)
	if err != nil {
		return nil, fmt.Errorf("failed to read agents configuration %q: %w", cfgPath, err)
	}
	var rawRegistry map[string]map[string]interface{}
	if err := json.Unmarshal(data, &rawRegistry); err != nil {
		return nil, fmt.Errorf("failed to parse agents configuration: %w", err)
	}
	if rawRegistry == nil {
		rawRegistry = make(map[string]map[string]interface{})
	}
	return rawRegistry, nil
}

func resolveCatalogEntryID(rawRegistry map[string]map[string]interface{}, agentsDir, rawTarget string) (string, bool) {
	cleaned := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(rawTarget), "@"))
	if cleaned == "" {
		return "", false
	}
	lower := strings.ToLower(cleaned)
	if _, exists := rawRegistry[lower]; exists {
		return lower, true
	}
	encoded, err := json.Marshal(rawRegistry)
	if err == nil {
		if reg, err := manifest.ValidateAgentConfigJSON(encoded, agentsDir); err == nil {
			if identity, ok := reg.Resolve(cleaned); ok {
				if _, exists := rawRegistry[identity.ID]; exists {
					return identity.ID, true
				}
			}
		}
	}
	return "", false
}

func validateAndWriteRegistry(cfgPath, agentsDir string, rawRegistry map[string]map[string]interface{}) error {
	encoded, err := json.Marshal(rawRegistry)
	if err != nil {
		return fmt.Errorf("failed to serialize agents configuration: %w", err)
	}
	if _, err := manifest.ValidateAgentConfigJSON(encoded, agentsDir); err != nil {
		return err
	}
	return writeAtomicJSON(cfgPath, rawRegistry)
}

// UpdateAgentModel modifies the assigned model for a specific agent in config/agents.json.
func (g *Gateway) UpdateAgentModel(agentID string, modelName string) error {
	return g.UpdateAgentModelBy("user", agentID, modelName)
}

// UpdateAgentModelBy is UpdateAgentModel attributed to an explicit audit actor.
func (g *Gateway) UpdateAgentModelBy(actor, agentID string, modelName string) error {
	cleanModel, err := normalizeAgentModelName(modelName)
	if err != nil {
		return err
	}
	return g.UpdateAgentConfigBy(actor, agentID, AgentConfigUpdate{
		ModelOverride: &cleanModel,
	})
}

// UpdateAllAgentModels assigns the same model to every registered agent and persists atomically.
func (g *Gateway) UpdateAllAgentModels(modelName string) error {
	return g.UpdateAllAgentModelsBy("user", modelName)
}

// UpdateAllAgentModelsBy is UpdateAllAgentModels attributed to an explicit audit actor.
func (g *Gateway) UpdateAllAgentModelsBy(actor string, modelName string) error {
	cleanModel, err := normalizeAgentModelName(modelName)
	if err != nil {
		return err
	}

	catalogMu.Lock()
	cfgPath := manifest.ResolvePath("config/agents.json")
	agentsDir := manifest.ResolvePath("src/agents")
	rawRegistry, err := readRawAgentRegistry(cfgPath)
	if err != nil {
		catalogMu.Unlock()
		return err
	}

	changes := make(map[string]fieldChange, len(rawRegistry))
	for id, entry := range rawRegistry {
		modelField := "model_override"
		if strings.EqualFold(strings.TrimSpace(id), "manager") {
			modelField = "model"
		}
		changes[id] = fieldChange{modelField, auditlogString(entry[modelField]), cleanModel}
		entry[modelField] = cleanModel
		rawRegistry[id] = entry
	}

	if err := validateAndWriteRegistry(cfgPath, agentsDir, rawRegistry); err != nil {
		catalogMu.Unlock()
		return err
	}
	catalogMu.Unlock()

	for id, change := range changes {
		g.logConfigChange(context.Background(), actor, id, change.field, change.oldValue, change.newValue)
	}

	if g.hub != nil {
		g.hub.ProcessEvent(context.Background(), OutboundEvent{
			Type:      EventAgentStatusChanged,
			AgentName: "all",
			Timestamp: time.Now().UTC(),
			StatusMsg: fmt.Sprintf("All agent models updated to %q", cleanModel),
		})
	}
	return nil
}

func normalizeAgentModelName(modelName string) (string, error) {
	cleanModel := strings.TrimSpace(modelName)
	if cleanModel == "" {
		return "", errors.New("model name cannot be empty")
	}
	if !strings.Contains(cleanModel, ":") {
		cleanModel = "google:" + cleanModel
	}
	return cleanModel, nil
}

// writeAtomicJSON writes indented JSON data to a temporary file before atomically replacing target.
func writeAtomicJSON(targetPath string, data interface{}) error {
	bytes, err := json.MarshalIndent(data, "", "  ")
	if err != nil {
		return fmt.Errorf("failed to format JSON: %w", err)
	}
	bytes = append(bytes, '\n')

	tmpPath := targetPath + ".tmp"
	if err := os.WriteFile(tmpPath, bytes, 0644); err != nil {
		return fmt.Errorf("failed to write temporary file %q: %w", tmpPath, err)
	}

	if err := os.Rename(tmpPath, targetPath); err != nil {
		_ = os.Remove(tmpPath)
		return fmt.Errorf("failed to atomically update %q: %w", targetPath, err)
	}

	return nil
}
