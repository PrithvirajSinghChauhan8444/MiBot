package web

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
)

var (
	mascotIDPattern    = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,47}$`)
	mascotColorPattern = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)

	validMascotShapes = map[string]struct{}{
		"circle":    {},
		"rectangle": {},
		"pill":      {},
		"wedge":     {},
		"hex":       {},
		"pebble":    {},
		"cloud":     {},
		"sprout":    {},
		"droplet":   {},
		"cat":       {},
		"star":      {},
		"twin":      {},
	}

	validMascotEyes = map[string]struct{}{
		"pill":   {},
		"dot":    {},
		"wide":   {},
		"squint": {},
		"star":   {},
		"visor":  {},
		"calm":   {},
	}

	builtInMascotPresetIDs = map[string]struct{}{
		"preset-dot":   {},
		"preset-ping":  {},
		"preset-band":  {},
		"preset-spark": {},
		"preset-loop":  {},
	}
)

// MascotDesign describes a user-saved mascot appearance preset (shape, color, eyes).
type MascotDesign struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Descriptor string `json:"descriptor,omitempty"`
	Shape      string `json:"shape"`
	Color      string `json:"color"`
	Eyes       string `json:"eyes"`
}

// MascotCatalogState stores user-created mascot designs and backend agent assignments
// separately from core agent runtime configuration (config/agents.json).
type MascotCatalogState struct {
	Designs     []MascotDesign    `json:"designs"`
	Assignments map[string]string `json:"assignments"`
}

// MascotService decouples web HTTP handlers from mascot config persistence.
type MascotService interface {
	GetMascots(ctx context.Context) (*MascotCatalogState, error)
	SaveMascots(ctx context.Context, state MascotCatalogState) (*MascotCatalogState, error)
}

// SetMascotService attaches a mascot persistence service to the web adapter.
func (a *WebAdapter) SetMascotService(svc MascotService) {
	a.mascotSvc = svc
}

func (a *WebAdapter) registerMascotRoutes() {
	a.mux.HandleFunc("GET /api/mascots", a.handleGetMascots)
	a.mux.HandleFunc("PUT /api/mascots", a.handleSaveMascots)
}

func (a *WebAdapter) handleGetMascots(w http.ResponseWriter, r *http.Request) {
	if a.mascotSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "mascots_unavailable", "mascot service not configured")
		return
	}
	state, err := a.mascotSvc.GetMascots(r.Context())
	if err != nil {
		writeConfigErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, ensureNonNilMascotState(state))
}

func (a *WebAdapter) handleSaveMascots(w http.ResponseWriter, r *http.Request) {
	if a.mascotSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "mascots_unavailable", "mascot service not configured")
		return
	}
	var payload MascotCatalogState
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	normalized, err := ValidateMascotCatalogState(payload)
	if err != nil {
		writeConfigErr(w, err)
		return
	}
	saved, err := a.mascotSvc.SaveMascots(r.Context(), normalized)
	if err != nil {
		writeConfigErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, ensureNonNilMascotState(saved))
}

// ValidateMascotCatalogState validates and normalizes mascot designs and agent assignments.
func ValidateMascotCatalogState(input MascotCatalogState) (MascotCatalogState, error) {
	designs, designIDs, err := validateMascotDesigns(input.Designs)
	if err != nil {
		return MascotCatalogState{}, err
	}
	assignments, err := validateMascotAssignments(input.Assignments, designIDs)
	if err != nil {
		return MascotCatalogState{}, err
	}
	return MascotCatalogState{
		Designs:     designs,
		Assignments: assignments,
	}, nil
}

// SanitizeMascotCatalogState loads valid designs and prunes invalid/dangling assignments.
func SanitizeMascotCatalogState(input MascotCatalogState) MascotCatalogState {
	designs := make([]MascotDesign, 0, len(input.Designs))
	seen := make(map[string]struct{}, len(input.Designs))
	for _, item := range input.Designs {
		normalized, err := normalizeMascotDesign(item)
		if err != nil {
			continue
		}
		if _, isPreset := builtInMascotPresetIDs[normalized.ID]; isPreset {
			continue
		}
		if _, dup := seen[normalized.ID]; dup {
			continue
		}
		seen[normalized.ID] = struct{}{}
		designs = append(designs, normalized)
	}

	assignments := make(map[string]string, len(input.Assignments))
	for agentID, designID := range input.Assignments {
		cleanAgent := strings.ToLower(strings.TrimSpace(agentID))
		cleanDesign := strings.ToLower(strings.TrimSpace(designID))
		if !mascotIDPattern.MatchString(cleanAgent) || cleanDesign == "" {
			continue
		}
		_, isBuiltIn := builtInMascotPresetIDs[cleanDesign]
		_, isCustom := seen[cleanDesign]
		if isBuiltIn || isCustom {
			assignments[cleanAgent] = cleanDesign
		}
	}

	return MascotCatalogState{
		Designs:     designs,
		Assignments: assignments,
	}
}

func validateMascotDesigns(raw []MascotDesign) ([]MascotDesign, map[string]struct{}, error) {
	designs := make([]MascotDesign, 0, len(raw))
	seen := make(map[string]struct{}, len(raw))

	for _, item := range raw {
		normalized, err := normalizeMascotDesign(item)
		if err != nil {
			return nil, nil, err
		}
		if _, isPreset := builtInMascotPresetIDs[normalized.ID]; isPreset {
			return nil, nil, fmt.Errorf("%w: design id %q is reserved for a built-in preset", ErrInvalidConfigValue, normalized.ID)
		}
		if _, dup := seen[normalized.ID]; dup {
			return nil, nil, fmt.Errorf("%w: duplicate design id %q", ErrInvalidConfigValue, normalized.ID)
		}
		seen[normalized.ID] = struct{}{}
		designs = append(designs, normalized)
	}
	return designs, seen, nil
}

func normalizeMascotDesign(item MascotDesign) (MascotDesign, error) {
	id := strings.ToLower(strings.TrimSpace(item.ID))
	if !mascotIDPattern.MatchString(id) {
		return MascotDesign{}, fmt.Errorf("%w: invalid design id %q", ErrInvalidConfigValue, item.ID)
	}
	name := strings.TrimSpace(item.Name)
	if name == "" || len([]rune(name)) > 48 {
		return MascotDesign{}, fmt.Errorf("%w: design name must be 1-48 characters", ErrInvalidConfigValue)
	}
	shape := strings.ToLower(strings.TrimSpace(item.Shape))
	if _, ok := validMascotShapes[shape]; !ok {
		return MascotDesign{}, fmt.Errorf("%w: unsupported mascot shape %q", ErrInvalidConfigValue, item.Shape)
	}
	eyes := strings.ToLower(strings.TrimSpace(item.Eyes))
	if eyes == "" {
		eyes = "pill"
	}
	if _, ok := validMascotEyes[eyes]; !ok {
		return MascotDesign{}, fmt.Errorf("%w: unsupported mascot eyes %q", ErrInvalidConfigValue, item.Eyes)
	}
	color := strings.ToUpper(strings.TrimSpace(item.Color))
	if !mascotColorPattern.MatchString(color) {
		return MascotDesign{}, fmt.Errorf("%w: invalid hex color %q", ErrInvalidConfigValue, item.Color)
	}
	descriptor := strings.TrimSpace(item.Descriptor)
	if len([]rune(descriptor)) > 96 {
		descriptor = string([]rune(descriptor)[:96])
	}
	return MascotDesign{
		ID:         id,
		Name:       name,
		Descriptor: descriptor,
		Shape:      shape,
		Color:      color,
		Eyes:       eyes,
	}, nil
}

func validateMascotAssignments(raw map[string]string, customIDs map[string]struct{}) (map[string]string, error) {
	out := make(map[string]string, len(raw))
	for agentID, designID := range raw {
		cleanAgent := strings.ToLower(strings.TrimSpace(agentID))
		if !mascotIDPattern.MatchString(cleanAgent) {
			return nil, fmt.Errorf("%w: invalid agent id %q", ErrInvalidConfigValue, agentID)
		}
		cleanDesign := strings.ToLower(strings.TrimSpace(designID))
		if cleanDesign == "" {
			continue
		}
		_, isBuiltIn := builtInMascotPresetIDs[cleanDesign]
		_, isCustom := customIDs[cleanDesign]
		if !isBuiltIn && !isCustom {
			return nil, fmt.Errorf("%w: assignment for %q references unknown design %q", ErrInvalidConfigValue, cleanAgent, cleanDesign)
		}
		out[cleanAgent] = cleanDesign
	}
	return out, nil
}

func ensureNonNilMascotState(state *MascotCatalogState) *MascotCatalogState {
	if state == nil {
		return &MascotCatalogState{
			Designs:     []MascotDesign{},
			Assignments: map[string]string{},
		}
	}
	out := *state
	if out.Designs == nil {
		out.Designs = []MascotDesign{}
	}
	if out.Assignments == nil {
		out.Assignments = map[string]string{}
	}
	return &out
}

// Keep errors package referenced cleanly if extended later.
var _ = errors.Is
