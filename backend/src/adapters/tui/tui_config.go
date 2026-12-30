package tui

import (
	"encoding/json"
	"fmt"
	"os"
)

// Config holds user-tunable TUI settings loaded from config/tui.json.
type Config struct {
	Theme      string `json:"theme"`
	AltScreen  *bool  `json:"alt_screen,omitempty"`
	Animations *bool  `json:"animations,omitempty"`
}

// DefaultConfig returns the default TUI configuration.
func DefaultConfig() Config {
	return Config{Theme: "dark"}
}

// AltScreenEnabled reports whether the TUI should use the alternate screen buffer.
func (c Config) AltScreenEnabled() bool {
	if c.AltScreen == nil {
		return true
	}
	return *c.AltScreen
}

// AnimationsEnabled reports whether spinner/animation tickers should run.
func (c Config) AnimationsEnabled() bool {
	if c.Animations == nil {
		return true
	}
	return *c.Animations
}

// LoadConfig reads config/tui.json when present and falls back to defaults.
func LoadConfig() (Config, error) {
	cfg := DefaultConfig()
	path, ok := resolveTUIConfigPath()
	if !ok {
		return cfg, nil
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return cfg, fmt.Errorf("read %s: %w", path, err)
	}
	if err := json.Unmarshal(data, &cfg); err != nil {
		return cfg, fmt.Errorf("parse %s: %w", path, err)
	}
	if cfg.Theme == "" {
		cfg.Theme = "dark"
	}
	return cfg, nil
}

func resolveTUIConfigPath() (string, bool) {
	candidates := []string{
		"config/tui.json",
		"backend/config/tui.json",
		"../config/tui.json",
		"../../config/tui.json",
		"../../../config/tui.json",
		"../../../../config/tui.json",
	}
	for _, cand := range candidates {
		if info, err := os.Stat(cand); err == nil && !info.IsDir() {
			return cand, true
		}
	}
	return "", false
}
