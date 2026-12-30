package planner

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"

	"assistant/src/telemetry"
)

// SubTaskStatus represents the lifecycle state of an individual step in the DAG.
type SubTaskStatus string

const (
	StatusPending    SubTaskStatus = "PENDING"
	StatusInProgress SubTaskStatus = "IN_PROGRESS"
	StatusCompleted  SubTaskStatus = "COMPLETED"
	StatusFailed     SubTaskStatus = "FAILED"
	StatusAborted    SubTaskStatus = "ABORTED"
)

// SubTask represents an atomic unit of execution assigned to a specialist worker.
type SubTask struct {
	ID               string                 `json:"id"`
	Description      string                 `json:"description"`
	AssignedWorker   string                 `json:"assigned_worker"`
	AssignedAgent    string                 `json:"assigned_agent,omitempty"` // Alias support
	DependsOn        []string               `json:"depends_on"`
	ConfidenceScore  float64                `json:"confidence_score,omitempty"`
	ConfidenceReason string                 `json:"confidence_reason,omitempty"`
	EntityReference  *EntityReference       `json:"entity_reference,omitempty"`
	InputContext     map[string]interface{} `json:"input_context,omitempty"`
	Status           SubTaskStatus          `json:"status"`
	Output           string                 `json:"output,omitempty"`
	Error            string                 `json:"error,omitempty"`
}

// GetWorker returns the canonical target worker name.
func (st *SubTask) GetWorker() string {
	if st.AssignedWorker != "" {
		return st.AssignedWorker
	}
	return st.AssignedAgent
}

// TaskPlan represents the full execution plan DAG produced by the Manager Agent.
type TaskPlan struct {
	PlanID      string    `json:"plan_id,omitempty"`
	PrimaryGoal string    `json:"primary_goal"`
	SubTasks    []SubTask `json:"subtasks"`
	// Telemetry carries manager subprocess model-call measurements; never serialized.
	Telemetry []telemetry.ModelCallRecord `json:"-"`
}

// EntityReference accepts a JSON string, a JSON array of strings, or null.
type EntityReference struct {
	Values []string
}

// UnmarshalJSON decodes either a single string or an array of strings.
func (e *EntityReference) UnmarshalJSON(data []byte) error {
	trimmed := bytes.TrimSpace(data)
	if bytes.Equal(trimmed, []byte("null")) {
		e.Values = nil
		return nil
	}

	var single string
	if err := json.Unmarshal(trimmed, &single); err == nil {
		e.Values = []string{single}
		return nil
	}

	var many []string
	if err := json.Unmarshal(trimmed, &many); err == nil {
		e.Values = many
		return nil
	}

	return fmt.Errorf("entity_reference must be a string or array of strings")
}

// MarshalJSON encodes a single value as a string and multiple values as an array.
func (e EntityReference) MarshalJSON() ([]byte, error) {
	if len(e.Values) == 0 {
		return []byte("null"), nil
	}
	if len(e.Values) == 1 {
		return json.Marshal(e.Values[0])
	}
	return json.Marshal(e.Values)
}

// String returns the referenced entities joined by ", ".
func (e *EntityReference) String() string {
	if e == nil || len(e.Values) == 0 {
		return ""
	}
	return strings.Join(e.Values, ", ")
}

// WorkerCapability describes an external specialist worker available for task assignment.
type WorkerCapability struct {
	ID           string   `json:"id,omitempty"`   // Stable identity key persisted in plans
	Name         string   `json:"name"`           // Unique human-facing name shown to the manager
	Type         string   `json:"type,omitempty"` // Specialist template (research, browser, ...)
	Aliases      []string `json:"aliases,omitempty"`
	Description  string   `json:"description"`
	RoutingRules []string `json:"routing_rules,omitempty"`
	Fallback     string   `json:"fallback,omitempty"`
}
