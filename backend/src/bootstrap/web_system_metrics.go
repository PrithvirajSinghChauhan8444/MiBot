package bootstrap

import (
	"os"
	"runtime"
	"strconv"
	"strings"
	"time"

	"assistant/src/adapters/web"
)

var processStartTime = time.Now()

func collectWebSystemMetrics(stack *Stack) *web.WebEvalSystemMetrics {
	now := time.Now().UTC()
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	metrics := &web.WebEvalSystemMetrics{
		Scope:         "current_snapshot",
		CapturedAt:    now.Format(time.RFC3339),
		UptimeSeconds: int64(time.Since(processStartTime).Seconds()),
		GoVersion:     runtime.Version(),
		NumCPU:        runtime.NumCPU(),
		Goroutines:    runtime.NumGoroutine(),
		HeapAllocMB:   round2(float64(mem.HeapAlloc) / (1024 * 1024)),
		HeapInuseMB:   round2(float64(mem.HeapInuse) / (1024 * 1024)),
		HeapSysMB:     round2(float64(mem.HeapSys) / (1024 * 1024)),
		StackInuseMB:  round2(float64(mem.StackInuse) / (1024 * 1024)),
		GCCount:       mem.NumGC,
		GCPauseMs:     lastGCPauseMs(mem),
		ProcessRSSMB:  processRSSMB(),
		Daemons:       make([]web.WebEvalDaemonStatus, 0),
	}
	if metrics.UptimeSeconds < 0 {
		metrics.UptimeSeconds = 0
	}
	if stack == nil {
		return metrics
	}
	if stack.Gateway != nil {
		stats := stack.Gateway.QueueStats()
		metrics.ActiveTurns = stats.Active
		metrics.QueuePendingInteractive = stats.PendingInteractive
		metrics.QueuePendingAutonomous = stats.PendingAutonomous
		metrics.QueueActive = stats.Active
		metrics.QueueRejectedTotal = stats.RejectedInteractive + stats.RejectedAutonomous
	}
	if stack.Telemetry != nil {
		metrics.TelemetryDir = stack.Telemetry.Config.Dir
	}
	for _, daemon := range NewDaemonProvider(stack).ListDaemons() {
		metrics.Daemons = append(metrics.Daemons, web.WebEvalDaemonStatus{
			Name:   daemon.Name,
			State:  daemon.State,
			Detail: daemon.Detail,
			Active: daemon.Active,
		})
		if daemon.Active {
			metrics.DaemonsActive++
		}
	}
	metrics.DaemonsTotal = len(metrics.Daemons)
	return metrics
}

func lastGCPauseMs(mem runtime.MemStats) float64 {
	if mem.NumGC == 0 {
		return 0
	}
	last := mem.PauseNs[(mem.NumGC+255)%256]
	return round2(float64(last) / 1e6)
}

func processRSSMB() float64 {
	raw, err := os.ReadFile("/proc/self/statm")
	if err != nil {
		return 0
	}
	fields := strings.Fields(string(raw))
	if len(fields) < 2 {
		return 0
	}
	pages, err := strconv.ParseInt(fields[1], 10, 64)
	if err != nil || pages <= 0 {
		return 0
	}
	return round2(float64(pages) * float64(os.Getpagesize()) / (1024 * 1024))
}
