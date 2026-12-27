package manifest

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// MaxAgentNameLength bounds normalized identity keys.
const MaxAgentNameLength = 64

var (
	// ErrInvalidAgentName reports names that cannot become identity keys.
	ErrInvalidAgentName = errors.New("invalid agent name")
	// ErrAgentNameConflict reports two agents claiming the same identity key.
	ErrAgentNameConflict = errors.New("agent name conflict")

	agentKeyPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9 _-]*$`)
	wordSplit       = regexp.MustCompile(`[ _-]+`)
	reservedKeys    = map[string]bool{"auto": true, "all": true}
)

// AgentIdentity is the resolved identity of one configured agent instance.
type AgentIdentity struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Type         string   `json:"type"`
	Aliases      []string `json:"aliases,omitempty"`
	Enabled      bool     `json:"enabled"`
	Description  string   `json:"description,omitempty"`
	RoutingRules []string `json:"routing_rules,omitempty"`
	Fallback     string   `json:"fallback,omitempty"`
}

// NormalizeAgentName collapses an id, name, or alias into its canonical key.
// It mirrors the Python registry: trim, collapse whitespace, reject non-ASCII,
// lowercase, then require [a-z0-9][a-z0-9 _-]*.
func NormalizeAgentName(raw string) (string, error) {
	text := strings.Join(strings.Fields(raw), " ")
	if text == "" {
		return "", fmt.Errorf("%w: name must not be empty", ErrInvalidAgentName)
	}
	for _, r := range text {
		if r > 127 {
			return "", fmt.Errorf("%w: %q must be ASCII", ErrInvalidAgentName, raw)
		}
	}
	key := strings.ToLower(text)
	if len(key) > MaxAgentNameLength {
		return "", fmt.Errorf("%w: %q exceeds %d characters", ErrInvalidAgentName, raw, MaxAgentNameLength)
	}
	if !agentKeyPattern.MatchString(key) {
		return "", fmt.Errorf("%w: %q must start with a letter or digit and contain only letters, digits, spaces, '_' or '-'", ErrInvalidAgentName, raw)
	}
	if reservedKeys[key] {
		return "", fmt.Errorf("%w: %q is reserved", ErrInvalidAgentName, raw)
	}
	return key, nil
}

// DefaultAgentName title-cases an agent id when no name is configured.
func DefaultAgentName(agentID string) string {
	parts := wordSplit.Split(strings.TrimSpace(agentID), -1)
	words := make([]string, 0, len(parts))
	for _, part := range parts {
		if part == "" {
			continue
		}
		words = append(words, strings.ToUpper(part[:1])+strings.ToLower(part[1:]))
	}
	return strings.Join(words, " ")
}

// NameKey returns the normalized display name.
func (a AgentIdentity) NameKey() string {
	key, err := NormalizeAgentName(a.Name)
	if err != nil {
		return ""
	}
	return key
}

// IdentityKeys are the globally unique keys owned by this agent (id, name, aliases).
func (a AgentIdentity) IdentityKeys() []string {
	keys := []string{a.ID, a.NameKey()}
	for _, alias := range a.Aliases {
		if strings.TrimSpace(alias) == "" {
			continue
		}
		if key, err := NormalizeAgentName(alias); err == nil {
			keys = append(keys, key)
		}
	}
	return dedupeStrings(keys)
}

// MatchingNames are all normalized strings that may refer to this agent.
func (a AgentIdentity) MatchingNames() []string {
	return dedupeStrings(append(a.IdentityKeys(), a.Type))
}

// AgentRegistry is a validated collection of identities with unambiguous lookup.
type AgentRegistry struct {
	byID  map[string]AgentIdentity
	byKey map[string]string
	order []string
}

// LoadAgentRegistry builds the registry from config/agents.json plus agent manifests.
func LoadAgentRegistry(configPath, agentsDir string) (*AgentRegistry, error) {
	if configPath == "" {
		configPath = filepath.Join("config", "agents.json")
	}
	if agentsDir == "" {
		agentsDir = filepath.Join("src", "agents")
	}
	configPath = ResolvePath(configPath)
	agentsDir = ResolvePath(agentsDir)

	data, err := os.ReadFile(configPath)
	if err != nil {
		return nil, fmt.Errorf("read agent control registry %q: %w", configPath, err)
	}
	return ValidateAgentConfigJSON(data, agentsDir)
}

// ValidateAgentConfigJSON parses and validates raw agents.json bytes into a registry.
func ValidateAgentConfigJSON(data []byte, agentsDir string) (*AgentRegistry, error) {
	if agentsDir == "" {
		agentsDir = ResolvePath(filepath.Join("src", "agents"))
	}
	registry := map[string]AgentControlEntry{}
	if len(strings.TrimSpace(string(data))) > 0 {
		if err := json.Unmarshal(data, &registry); err != nil {
			return nil, fmt.Errorf("parse agent control registry: %w", err)
		}
	}
	return BuildAgentRegistry(registry, agentsDir)
}

// BuildAgentRegistry validates and constructs a registry from parsed control entries.
func BuildAgentRegistry(registry map[string]AgentControlEntry, agentsDir string) (*AgentRegistry, error) {
	ids := make([]string, 0, len(registry))
	for id := range registry {
		ids = append(ids, id)
	}
	sort.Strings(ids)

	identities := make([]AgentIdentity, 0, len(ids)+1)
	for _, rawID := range ids {
		identity, err := identityFromEntry(rawID, registry[rawID], agentsDir)
		if err != nil {
			return nil, err
		}
		identities = append(identities, identity)
	}
	if _, exists := registry["manager"]; !exists {
		identities = append(identities, AgentIdentity{
			ID: "manager", Name: "Manager", Type: "manager", Enabled: true,
			Description: "Layer 2 cognitive planner.",
		})
	}
	sort.Slice(identities, func(i, j int) bool { return identities[i].ID < identities[j].ID })

	if err := validateUniqueKeys(identities); err != nil {
		return nil, err
	}
	return newAgentRegistry(identities), nil
}

func newAgentRegistry(identities []AgentIdentity) *AgentRegistry {
	reg := &AgentRegistry{
		byID:  make(map[string]AgentIdentity, len(identities)),
		byKey: make(map[string]string),
		order: make([]string, 0, len(identities)),
	}
	typeOwners := map[string]map[string]bool{}
	for _, identity := range identities {
		reg.byID[identity.ID] = identity
		reg.order = append(reg.order, identity.ID)
		for _, key := range identity.IdentityKeys() {
			if _, exists := reg.byKey[key]; !exists {
				reg.byKey[key] = identity.ID
			}
		}
		if typeOwners[identity.Type] == nil {
			typeOwners[identity.Type] = map[string]bool{}
		}
		typeOwners[identity.Type][identity.ID] = true
	}
	for agentType, owners := range typeOwners {
		if len(owners) != 1 {
			continue
		}
		if _, exists := reg.byKey[agentType]; !exists {
			for id := range owners {
				reg.byKey[agentType] = id
			}
		}
	}
	return reg
}

// Resolve maps an id, name, alias, or unambiguous type to its identity.
func (r *AgentRegistry) Resolve(raw string) (AgentIdentity, bool) {
	key, err := NormalizeAgentName(raw)
	if err != nil {
		return AgentIdentity{}, false
	}
	id, exists := r.byKey[key]
	if !exists {
		return AgentIdentity{}, false
	}
	identity, exists := r.byID[id]
	return identity, exists
}

// Get returns an identity by its stable id.
func (r *AgentRegistry) Get(agentID string) (AgentIdentity, bool) {
	key, err := NormalizeAgentName(agentID)
	if err != nil {
		return AgentIdentity{}, false
	}
	if identity, exists := r.byID[key]; exists {
		return identity, true
	}
	return r.Resolve(key)
}

// Identities returns all configured identities in stable id order.
func (r *AgentRegistry) Identities() []AgentIdentity {
	identities := make([]AgentIdentity, 0, len(r.order))
	for _, id := range r.order {
		identities = append(identities, r.byID[id])
	}
	return identities
}

// Active returns enabled identities in stable id order.
func (r *AgentRegistry) Active() []AgentIdentity {
	active := make([]AgentIdentity, 0, len(r.order))
	for _, id := range r.order {
		if identity := r.byID[id]; identity.Enabled {
			active = append(active, identity)
		}
	}
	return active
}

// Manager returns the manager identity when configured.
func (r *AgentRegistry) Manager() (AgentIdentity, bool) {
	identity, exists := r.byID["manager"]
	return identity, exists
}

// MatchingNames returns every normalized name for an agent, for skills filtering.
func (r *AgentRegistry) MatchingNames(raw string) []string {
	identity, exists := r.Resolve(raw)
	if !exists {
		return nil
	}
	return identity.MatchingNames()
}

func identityFromEntry(rawID string, entry AgentControlEntry, agentsDir string) (AgentIdentity, error) {
	id, err := NormalizeAgentName(rawID)
	if err != nil {
		return AgentIdentity{}, fmt.Errorf("agent id %q: %w", rawID, err)
	}
	agentType := id
	if strings.TrimSpace(entry.Type) != "" {
		if agentType, err = NormalizeAgentName(entry.Type); err != nil {
			return AgentIdentity{}, fmt.Errorf("agent %q type: %w", rawID, err)
		}
	}

	manifestSpec := loadEntryManifest(entry, agentType, agentsDir)
	aliases := entryAliases(entry)
	// Manifest aliases describe the specialist template; they only belong to
	// the primary instance (id == type). Extra instances must declare aliases.
	if manifestSpec != nil && id == agentType {
		aliases = append(manifestSpec.AgentAliases, aliases...)
	}

	name := strings.TrimSpace(entry.Name)
	if name == "" {
		name = DefaultAgentName(id)
	}
	if _, err := NormalizeAgentName(name); err != nil {
		return AgentIdentity{}, fmt.Errorf("agent %q name %q: %w", rawID, name, err)
	}
	for _, alias := range aliases {
		if strings.TrimSpace(alias) == "" {
			continue
		}
		if _, err := NormalizeAgentName(alias); err != nil {
			return AgentIdentity{}, fmt.Errorf("agent %q alias %q: %w", rawID, alias, err)
		}
	}

	identity := AgentIdentity{
		ID:      id,
		Name:    name,
		Type:    agentType,
		Aliases: aliases,
		Enabled: entry.Enabled == nil || *entry.Enabled,
	}
	if manifestSpec != nil {
		identity.Description = manifestSpec.Description
		identity.RoutingRules = manifestSpec.RoutingRules
		identity.Fallback = manifestSpec.FallbackCapability
	}
	if entry.Description != "" {
		identity.Description = entry.Description
	}
	if len(entry.RoutingRules) > 0 {
		identity.RoutingRules = entry.RoutingRules
	}
	return identity, nil
}

func loadEntryManifest(entry AgentControlEntry, agentType, agentsDir string) *AgentManifest {
	target := entry.ConfigPath
	if target == "" {
		target = entry.ManifestPath
	}
	if target != "" {
		// Config paths like "src/agents/research/research_config.json" are
		// relative to the backend root, not necessarily the process CWD.
		resolved := ResolvePath(target)
		if manifestSpec, err := LoadManifest(resolved); err == nil {
			return manifestSpec
		}
	}
	fallback := FindAgentConfigFile(filepath.Join(agentsDir, agentType), agentType)
	if fallback == "" {
		return nil
	}
	manifestSpec, err := LoadManifest(fallback)
	if err != nil {
		return nil
	}
	return manifestSpec
}

func entryAliases(entry AgentControlEntry) []string {
	return append([]string(nil), entry.Aliases...)
}

func validateUniqueKeys(identities []AgentIdentity) error {
	type claim struct{ id, kind string }
	claims := map[string]claim{}
	for _, identity := range identities {
		keys := []struct{ kind, key string }{{"id", identity.ID}, {"name", identity.NameKey()}}
		for _, alias := range identity.Aliases {
			if strings.TrimSpace(alias) == "" {
				continue
			}
			key, err := NormalizeAgentName(alias)
			if err != nil {
				return fmt.Errorf("agent %q alias %q: %w", identity.ID, alias, err)
			}
			keys = append(keys, struct{ kind, key string }{"alias", key})
		}
		for _, item := range keys {
			if item.key == "" {
				return fmt.Errorf("agent %q: %w: empty name", identity.ID, ErrInvalidAgentName)
			}
			if owner, exists := claims[item.key]; exists && owner.id != identity.ID {
				return fmt.Errorf("%w: key %q is claimed by both %q (as %s) and %q (as %s)",
					ErrAgentNameConflict, item.key, owner.id, owner.kind, identity.ID, item.kind)
			}
			claims[item.key] = claim{id: identity.ID, kind: item.kind}
		}
	}
	return nil
}

func dedupeStrings(values []string) []string {
	seen := make(map[string]bool, len(values))
	result := make([]string, 0, len(values))
	for _, value := range values {
		if value == "" || seen[value] {
			continue
		}
		seen[value] = true
		result = append(result, value)
	}
	return result
}

func pickUniqueAutoIdentity(rawEntries map[string]interface{}, agentType, agentsDir string) (string, string) {
	baseID := agentType
	baseName := DefaultAgentName(agentType)
	if baseName == "" {
		baseName = agentType
	}
	encoded, err := json.Marshal(rawEntries)
	if err != nil {
		return baseID, baseName
	}
	reg, err := ValidateAgentConfigJSON(encoded, agentsDir)
	if err != nil {
		return baseID, baseName
	}
	id := baseID
	if _, taken := reg.Resolve(id); taken {
		for idx := 2; idx < 1000; idx++ {
			candidate := fmt.Sprintf("%s_%d", baseID, idx)
			if _, used := reg.Resolve(candidate); !used {
				id = candidate
				break
			}
		}
	}
	name := baseName
	if _, taken := reg.Resolve(name); taken || strings.EqualFold(name, id) {
		for idx := 2; idx < 1000; idx++ {
			candidate := fmt.Sprintf("%s %d", baseName, idx)
			if _, used := reg.Resolve(candidate); !used && !strings.EqualFold(candidate, id) {
				name = candidate
				break
			}
		}
	}
	return id, name
}
