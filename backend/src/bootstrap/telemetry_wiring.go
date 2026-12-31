package bootstrap

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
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
	MaxFileSizeMB int    `json:"max_file_size_mb,omitempty"`
	MaxFiles      int    `json:"max_files,omitempty"`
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
	if cfg.RetentionDays <= 0 {
		cfg.RetentionDays = 30
	}
	if cfg.MaxFileSizeMB <= 0 {
		cfg.MaxFileSizeMB = 10
	}
	if cfg.MaxFiles <= 0 {
		cfg.MaxFiles = telemetry.DefaultMaxTelemetryFiles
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
	Config     TelemetryConfig
	Recorder   telemetry.Recorder
	Query      telemetry.Query
	Live       *telemetry.LiveRegistry
	Sink       telemetry.Sink
	Operations *telemetry.OperationMetrics
}

// NewTelemetryRuntime constructs the concrete telemetry stack at the composition root.
func NewTelemetryRuntime(cfg Config) *TelemetryRuntime {
	tcfg := NormalizeTelemetryConfig(cfg.Telemetry, cfg.WorkspaceDir)
	clock := telemetry.SystemClock{}
	operations := telemetry.NewOperationMetrics(clock)
	if !tcfg.IsEnabled() {
		return &TelemetryRuntime{
			Config:     tcfg,
			Recorder:   telemetry.NoopRecorder{},
			Query:      telemetry.EmptyQuery{},
			Operations: operations,
		}
	}
	live := telemetry.NewLiveRegistry(tcfg.MaxLiveTurns, clock)
	pruneTelemetryFiles(tcfg.Dir, tcfg.RetentionDays, clock.Now())
	pruneExcessTelemetryFiles(tcfg.Dir, tcfg.MaxFiles, "")
	sink := telemetry.NewJSONLSinkWithLimits(
		tcfg.Dir,
		clock,
		int64(tcfg.MaxFileSizeMB)*1024*1024,
		tcfg.MaxFiles,
	)
	recorder := telemetry.NewTraceRecorder(sink, clock, live)
	recorder.SetOperationMetrics(operations)
	query := telemetry.NewCompositeQuery(live, tcfg.Dir, clock)
	query.SetOperationMetrics(operations)
	return &TelemetryRuntime{
		Config:     tcfg,
		Recorder:   recorder,
		Query:      query,
		Live:       live,
		Sink:       sink,
		Operations: operations,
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
		name := entry.Name()
		if len(name) < len("2006-01-02") {
			continue
		}
		fileDate, parseErr := time.Parse("2006-01-02", name[:len("2006-01-02")])
		if parseErr != nil || !fileDate.Before(cutoff) {
			continue
		}
		if removeErr := os.Remove(filepath.Join(dir, entry.Name())); removeErr != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to prune expired telemetry file: %v\n", removeErr)
		}
	}
}

func pruneExcessTelemetryFiles(dir string, maxFiles int, keepName string) {
	if maxFiles <= 0 || strings.TrimSpace(dir) == "" {
		return
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	type fileEntry struct {
		name    string
		modTime time.Time
	}
	files := make([]fileEntry, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".jsonl") {
			continue
		}
		info, infoErr := entry.Info()
		if infoErr != nil {
			continue
		}
		files = append(files, fileEntry{name: entry.Name(), modTime: info.ModTime()})
	}
	if len(files) <= maxFiles {
		return
	}
	sort.Slice(files, func(i, j int) bool {
		if files[i].modTime.Equal(files[j].modTime) {
			return files[i].name < files[j].name
		}
		return files[i].modTime.Before(files[j].modTime)
	})
	remaining := len(files) - maxFiles
	for _, file := range files {
		if remaining <= 0 {
			break
		}
		if file.name == keepName {
			continue
		}
		if err := os.Remove(filepath.Join(dir, file.name)); err != nil && !os.IsNotExist(err) {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to prune excess telemetry file: %v\n", err)
		}
		remaining--
	}
}
