package bootstrap

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"assistant/src/telemetry"
)

// TelemetryConfig configures the neutral telemetry recorder, sink, and live registry.
type TelemetryConfig struct {
	Enabled       *bool  `json:"enabled,omitempty"`
	Dir           string `json:"dir,omitempty"`
	MaxLiveTurns  int    `json:"max_live_turns,omitempty"`
	RetentionDays int    `json:"retention_days,omitempty"`
}

// IsEnabled reports whether telemetry is enabled (default true when unset).
func (c TelemetryConfig) IsEnabled() bool {
	if c.Enabled == nil {
		return true
	}
	return *c.Enabled
}

// NormalizeTelemetryConfig applies safe defaults and resolves the output directory.
func NormalizeTelemetryConfig(cfg TelemetryConfig, workspaceDir string) TelemetryConfig {
	if cfg.MaxLiveTurns <= 0 {
		cfg.MaxLiveTurns = telemetry.DefaultLiveCapacity
	}
	if cfg.RetentionDays < 0 {
		cfg.RetentionDays = 0
	}
	dir := strings.TrimSpace(cfg.Dir)
	if dir == "" {
		if workspaceDir == "" {
			dir = filepath.Join("logs", "telemetry")
		} else {
			dir = filepath.Join(workspaceDir, "logs", "telemetry")
		}
	} else if !filepath.IsAbs(dir) && workspaceDir != "" {
		dir = filepath.Join(workspaceDir, dir)
	}
	cfg.Dir = filepath.Clean(dir)
	return cfg
}

// TelemetryRuntime groups the wired telemetry dependencies owned by the stack.
type TelemetryRuntime struct {
	Config   TelemetryConfig
	Recorder telemetry.Recorder
	Query    telemetry.Query
	Live     *telemetry.LiveRegistry
	Sink     telemetry.Sink
}

// NewTelemetryRuntime constructs the concrete telemetry stack at the composition root.
func NewTelemetryRuntime(cfg Config) *TelemetryRuntime {
	tcfg := NormalizeTelemetryConfig(cfg.Telemetry, cfg.WorkspaceDir)
	if !tcfg.IsEnabled() {
		return &TelemetryRuntime{
			Config:   tcfg,
			Recorder: telemetry.NoopRecorder{},
			Query:    telemetry.EmptyQuery{},
		}
	}
	clock := telemetry.SystemClock{}
	live := telemetry.NewLiveRegistry(tcfg.MaxLiveTurns, clock)
	pruneTelemetryFiles(tcfg.Dir, tcfg.RetentionDays, clock.Now())
	sink := telemetry.NewJSONLSink(tcfg.Dir, clock)
	recorder := telemetry.NewTraceRecorder(sink, clock, live)
	query := telemetry.NewCompositeQuery(live, tcfg.Dir, clock)
	return &TelemetryRuntime{
		Config:   tcfg,
		Recorder: recorder,
		Query:    query,
		Live:     live,
		Sink:     sink,
	}
}

// Close flushes and closes the telemetry sink when enabled.
func (r *TelemetryRuntime) Close() error {
	if r == nil || r.Sink == nil {
		return nil
	}
	return r.Sink.Close()
}

func pruneTelemetryFiles(dir string, retentionDays int, now time.Time) {
	if retentionDays <= 0 || strings.TrimSpace(dir) == "" {
		return
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		if !os.IsNotExist(err) {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to read telemetry directory for retention: %v\n", err)
		}
		return
	}
	cutoff := now.AddDate(0, 0, -retentionDays)
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".jsonl") {
			continue
		}
		datePart := strings.TrimSuffix(entry.Name(), ".jsonl")
		fileDate, parseErr := time.Parse("2006-01-02", datePart)
		if parseErr != nil || !fileDate.Before(cutoff) {
			continue
		}
		if removeErr := os.Remove(filepath.Join(dir, entry.Name())); removeErr != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to prune expired telemetry file: %v\n", removeErr)
		}
	}
}
