// Command bench/turns runs the deterministic fixed-latency end-to-end turn benchmark.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"assistant/internal/turnbench"
)

func main() {
	latencyMs := flag.Int("latency-ms", 25, "fixed mock-provider latency per worker call (planning uses half)")
	turns := flag.Int("turns", 32, "turns per concurrency level")
	levels := flag.String("levels", "1,4,16,32", "comma-separated concurrency levels")
	workers := flag.Int("workers", 4, "interactive queue worker count")
	timeoutMs := flag.Int("turn-timeout-ms", 30000, "per-turn timeout")
	outPath := flag.String("out", "", "optional JSON report output path")
	flag.Parse()

	parsedLevels, err := parseLevels(*levels)
	if err != nil {
		fmt.Fprintf(os.Stderr, "invalid -levels: %v\n", err)
		os.Exit(2)
	}
	cfg := turnbench.DefaultConfig()
	cfg.WorkerLatencyMs = *latencyMs
	if *latencyMs > 1 {
		cfg.PlanningLatencyMs = *latencyMs / 2
	}
	cfg.TurnsPerLevel = *turns
	cfg.ConcurrencyLevels = parsedLevels
	cfg.InteractiveWorkers = *workers
	cfg.PerTurnTimeoutMs = *timeoutMs

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	report, err := turnbench.Run(ctx, cfg)
	if err != nil {
		fmt.Fprintf(os.Stderr, "turn benchmark failed: %v\n", err)
		os.Exit(1)
	}
	encoded, err := json.MarshalIndent(report, "", "  ")
	if err != nil {
		fmt.Fprintf(os.Stderr, "encode report: %v\n", err)
		os.Exit(1)
	}
	encoded = append(encoded, '\n')
	if *outPath != "" {
		if err := os.MkdirAll(filepath.Dir(*outPath), 0o755); err != nil {
			fmt.Fprintf(os.Stderr, "create output dir: %v\n", err)
			os.Exit(1)
		}
		if err := os.WriteFile(*outPath, encoded, 0o644); err != nil {
			fmt.Fprintf(os.Stderr, "write report: %v\n", err)
			os.Exit(1)
		}
	}
	fmt.Print(string(encoded))
}

func parseLevels(raw string) ([]int, error) {
	parts := strings.Split(raw, ",")
	levels := make([]int, 0, len(parts))
	for _, part := range parts {
		trimmed := strings.TrimSpace(part)
		if trimmed == "" {
			continue
		}
		value, err := strconv.Atoi(trimmed)
		if err != nil || value < 1 {
			return nil, fmt.Errorf("invalid level %q", part)
		}
		levels = append(levels, value)
	}
	if len(levels) == 0 {
		return nil, fmt.Errorf("at least one level required")
	}
	return levels, nil
}
