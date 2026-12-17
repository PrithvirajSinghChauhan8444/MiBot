package context

import (
	"fmt"
	"sort"
	"strings"
)

// This file holds the Go-plane prompt packaging helpers that take plain
// primitives only, so the controller can call them without this package
// importing planner/scheduler types (which would create import cycles).
// The Python planner/worker packers live in context_packer.py.

// BuildWorkerContext assembles a subtask prompt: the description, the
// original user request when distinct, and direct dependency outputs.
// Dependency blocks are emitted in sorted ID order for determinism
// (the old controller iterated a map, so order was nondeterministic).
func BuildWorkerContext(subtaskDesc, userGoal string, depOutputs map[string]string) string {
	var builder strings.Builder
	builder.WriteString(subtaskDesc)
	if goal := strings.TrimSpace(userGoal); goal != "" && !strings.EqualFold(goal, strings.TrimSpace(subtaskDesc)) {
		builder.WriteString(fmt.Sprintf("\n\nOriginal User Request: %s", goal))
	}
	if len(depOutputs) > 0 {
		builder.WriteString("\n\n--- Input from Prerequisite Subtasks ---")
		for _, depID := range sortedKeys(depOutputs) {
			builder.WriteString(fmt.Sprintf("\n[%s Result]:\n%s", depID, depOutputs[depID]))
		}
	}
	return builder.String()
}

func sortedKeys(values map[string]string) []string {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

// SummarizerSubtask is the plain summary of one subtask consumed by
// BuildSummarizerPrompt (neutral twin of planner.SubTask fields).
type SummarizerSubtask struct {
	ID          string
	Worker      string
	Description string
	Status      string
	Output      string
	Error       string
}

// BuildSummarizerPrompt constructs the terminal synthesis prompt from the
// user goal and every non-summarizer subtask's status/output/error.
// Output/Error lines appear only when non-empty (matching the old
// controller prompt); the raw fallback applies only with no subtasks.
func BuildSummarizerPrompt(userGoal string, subtasks []SummarizerSubtask, rawAccumulated string) string {
	var builder strings.Builder
	builder.WriteString(fmt.Sprintf("User Primary Goal:\n%s\n\nExecution Results:\n", userGoal))
	if len(subtasks) == 0 {
		if strings.TrimSpace(rawAccumulated) != "" {
			builder.WriteString(rawAccumulated)
			builder.WriteString("\n")
			return builder.String()
		}
		builder.WriteString("Tasks executed successfully with no textual output.\n")
		return builder.String()
	}
	for _, subtask := range subtasks {
		if strings.EqualFold(subtask.Worker, "summarizer") {
			continue
		}
		builder.WriteString(fmt.Sprintf("- Subtask %s (@%s): %s\n", subtask.ID, subtask.Worker, subtask.Description))
		builder.WriteString(fmt.Sprintf("  Status: %s\n", subtask.Status))
		if subtask.Output != "" {
			builder.WriteString(fmt.Sprintf("  Output: %s\n", subtask.Output))
		}
		if subtask.Error != "" {
			builder.WriteString(fmt.Sprintf("  Error: %s\n", subtask.Error))
		}
	}
	return builder.String()
}
