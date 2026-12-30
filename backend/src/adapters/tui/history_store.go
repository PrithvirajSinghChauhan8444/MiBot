package tui

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const maxPersistedHistory = 200

// loadHistory returns persisted prompt history for a session, if any.
func loadHistory(sessionID string) []string {
	store, err := readHistoryStore()
	if err != nil {
		return nil
	}
	return append([]string(nil), store[sessionID]...)
}

// saveHistory persists prompt history for a session on a best-effort basis.
func saveHistory(sessionID string, history []string) error {
	if strings.TrimSpace(sessionID) == "" {
		return nil
	}
	store, err := readHistoryStore()
	if err != nil {
		return err
	}
	trimmed := history
	if len(trimmed) > maxPersistedHistory {
		trimmed = trimmed[len(trimmed)-maxPersistedHistory:]
	}
	store[sessionID] = append([]string(nil), trimmed...)
	path, err := historyStorePath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return fmt.Errorf("create history dir: %w", err)
	}
	data, err := json.Marshal(store)
	if err != nil {
		return fmt.Errorf("encode history: %w", err)
	}
	if err := os.WriteFile(path, data, 0o600); err != nil {
		return fmt.Errorf("write history: %w", err)
	}
	return nil
}

func readHistoryStore() (map[string][]string, error) {
	path, err := historyStorePath()
	if err != nil {
		return map[string][]string{}, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return map[string][]string{}, nil
		}
		return nil, err
	}
	store := map[string][]string{}
	if err := json.Unmarshal(data, &store); err != nil {
		return map[string][]string{}, nil
	}
	return store, nil
}

func historyStorePath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("resolve user config dir: %w", err)
	}
	return filepath.Join(dir, "assistant", "tui_history.json"), nil
}
