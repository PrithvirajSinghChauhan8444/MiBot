package web

import (
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strings"

	"assistant/src/gateway"
	"assistant/src/orchestrator/manifest"
)

// SkillMetadata describes a discovered SKILL.md entry for web UI display.
type SkillMetadata struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Source      string `json:"source"`
}

// SkillCatalogService discovers available skills without coupling web adapter to disk scanning.
type SkillCatalogService interface {
	DiscoverSkills() ([]SkillMetadata, error)
}

// SetSkillCatalogService attaches a skill catalog service to the web adapter.
func (a *WebAdapter) SetSkillCatalogService(svc SkillCatalogService) {
	a.skillSvc = svc
}

func (a *WebAdapter) registerHelperRoutes() {
	a.mux.HandleFunc("GET /api/helpers", a.handleHelpersCatalog)
	a.mux.HandleFunc("GET /api/agents", a.handleHelpersCatalog)
	a.mux.HandleFunc("PATCH /api/agents/{id}", a.handleRenameAgent)
	a.mux.HandleFunc("GET /api/skills", a.handleSkillsCatalog)
}

type renameAgentPayload struct {
	Name string `json:"name"`
}

func (a *WebAdapter) handleRenameAgent(w http.ResponseWriter, r *http.Request) {
	agentID := strings.TrimSpace(r.PathValue("id"))
	var payload renameAgentPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	name := strings.TrimSpace(payload.Name)
	if err := a.gw.RenameAgent(agentID, name); err != nil {
		switch {
		case errors.Is(err, gateway.ErrAgentNotFound):
			writeAPIError(w, http.StatusNotFound, "agent_not_found", err.Error())
		case errors.Is(err, manifest.ErrInvalidAgentName):
			writeAPIError(w, http.StatusBadRequest, "invalid_agent_name", err.Error())
		case errors.Is(err, manifest.ErrAgentNameConflict):
			writeAPIError(w, http.StatusConflict, "agent_name_conflict", err.Error())
		default:
			writeAPIError(w, http.StatusInternalServerError, "agent_rename_error", err.Error())
		}
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"identifier":   strings.ToLower(agentID),
		"display_name": name,
	})
}

func (a *WebAdapter) handleHelpersCatalog(w http.ResponseWriter, _ *http.Request) {
	catalog, err := a.gw.GetAgentCatalog()
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "catalog_error", err.Error())
		return
	}

	helpers := sortedAgentsList(catalog)
	skillsList := a.discoverSkillsSafe()

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"total_agents":    catalog.TotalAgents,
		"active_agents":   catalog.ActiveAgents,
		"disabled_agents": catalog.DisabledAgents,
		"helpers":         helpers,
		"agents":          catalog.Agents,
		"skills":          skillsList,
	})
}

func (a *WebAdapter) handleSkillsCatalog(w http.ResponseWriter, _ *http.Request) {
	if a.skillSvc == nil {
		writeJSON(w, http.StatusOK, map[string]interface{}{"skills": []SkillMetadata{}})
		return
	}
	list, err := a.skillSvc.DiscoverSkills()
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "skills_error", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"skills": list,
	})
}

func (a *WebAdapter) discoverSkillsSafe() []SkillMetadata {
	if a.skillSvc == nil {
		return []SkillMetadata{}
	}
	list, err := a.skillSvc.DiscoverSkills()
	if err != nil {
		return []SkillMetadata{}
	}
	return list
}

func sortedAgentsList(catalog *gateway.AgentCatalogSnapshot) []gateway.AgentStatusInfo {
	if catalog == nil {
		return nil
	}
	list := make([]gateway.AgentStatusInfo, 0, len(catalog.Agents))
	for _, ag := range catalog.Agents {
		list = append(list, ag)
	}
	sort.Slice(list, func(i, j int) bool {
		return list[i].Identifier < list[j].Identifier
	})
	return list
}
