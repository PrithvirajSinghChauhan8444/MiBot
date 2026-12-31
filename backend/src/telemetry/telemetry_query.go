package telemetry

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// Query is the narrow read interface consumed by web metrics endpoints and reporting.
type Query interface {
	LiveTurns() []LiveTurnMetrics
	RecentTurns(limit int) ([]TurnSummary, error)
}

// CompositeQuery serves live turns from the registry and recent turns from JSONL files,
// falling back to the registry when no files exist yet.
type CompositeQuery struct {
	registry   *LiveRegistry
	dir        string
	clock      Clock
	operations *OperationMetrics
}

// NewCompositeQuery constructs a metrics query backed by a live registry and JSONL directory.
func NewCompositeQuery(registry *LiveRegistry, dir string, clock Clock) *CompositeQuery {
	if clock == nil {
		clock = SystemClock{}
	}
	return &CompositeQuery{registry: registry, dir: dir, clock: clock}
}

// SetOperationMetrics attaches the live operation metrics registry to the query.
func (q *CompositeQuery) SetOperationMetrics(operations *OperationMetrics) {
	if q == nil {
		return
	}
	q.operations = operations
}

// Operations returns a point-in-time live operation metrics snapshot.
func (q *CompositeQuery) Operations() OperationsSnapshot {
	if q == nil || q.operations == nil {
		empty := NewOperationMetrics(SystemClock{})
		return empty.Snapshot()
	}
	return q.operations.Snapshot()
}

// EmptyQuery returns empty results for disabled telemetry.
type EmptyQuery struct{}

// LiveTurns returns no active turns.
func (EmptyQuery) LiveTurns() []LiveTurnMetrics { return []LiveTurnMetrics{} }

// RecentTurns returns no completed turns.
func (EmptyQuery) RecentTurns(int) ([]TurnSummary, error) { return []TurnSummary{}, nil }

// LiveTurns returns currently active turn metrics.
func (q *CompositeQuery) LiveTurns() []LiveTurnMetrics {
	if q == nil || q.registry == nil {
		return []LiveTurnMetrics{}
	}
	return q.registry.ActiveTurns()
}

// RecentTurns reads recent turn_summary records newest-first from daily JSONL files.
func (q *CompositeQuery) RecentTurns(limit int) ([]TurnSummary, error) {
	if limit <= 0 {
		limit = 50
	}
	if q == nil {
		return []TurnSummary{}, nil
	}
	summaries, err := ReadRecentSummaries(q.dir, limit)
	if err != nil {
		return nil, err
	}
	if len(summaries) == 0 && q.registry != nil {
		summaries = q.registry.RecentTurns(limit)
	}
	return summaries, nil
}

// ReadRecentSummaries reads turn_summary lines from files in dir, newest first.
// A missing directory is treated as an empty telemetry history.
func ReadRecentSummaries(dir string, limit int) ([]TurnSummary, error) {
	if strings.TrimSpace(dir) == "" {
		return []TurnSummary{}, nil
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return []TurnSummary{}, nil
		}
		return nil, fmt.Errorf("read telemetry directory %q: %w", dir, err)
	}
	files := make([]string, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".jsonl") {
			continue
		}
		files = append(files, filepath.Join(dir, entry.Name()))
	}
	sort.Sort(sort.Reverse(sort.StringSlice(files)))

	capacity := limit
	if capacity <= 0 {
		capacity = 0
	}
	out := make([]TurnSummary, 0, capacity)
	for _, path := range files {
		fileSummaries, readErr := readSummariesFromFile(path)
		if readErr != nil {
			return nil, readErr
		}
		for i := len(fileSummaries) - 1; i >= 0; i-- {
			out = append(out, fileSummaries[i])
			if limit > 0 && len(out) >= limit {
				return out, nil
			}
		}
	}
	return out, nil
}

func readSummariesFromFile(path string) ([]TurnSummary, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("open telemetry file %q: %w", path, err)
	}
	defer file.Close()

	var out []TurnSummary
	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var envelope struct {
			RecordType string `json:"record_type"`
		}
		if err := json.Unmarshal([]byte(line), &envelope); err != nil {
			return nil, fmt.Errorf("parse telemetry line in %q: %w", path, err)
		}
		if envelope.RecordType != RecordTypeTurnSummary {
			continue
		}
		var summary TurnSummary
		if err := json.Unmarshal([]byte(line), &summary); err != nil {
			return nil, fmt.Errorf("parse turn summary in %q: %w", path, err)
		}
		out = append(out, summary)
	}
	if err := scanner.Err(); err != nil {
		return nil, fmt.Errorf("scan telemetry file %q: %w", path, err)
	}
	return out, nil
}

// FilterSummariesSince keeps summaries at or after a cutoff timestamp.
func FilterSummariesSince(items []TurnSummary, cutoff time.Time) []TurnSummary {
	if cutoff.IsZero() {
		return items
	}
	out := make([]TurnSummary, 0, len(items))
	for _, item := range items {
		if !item.FinishedAt.Before(cutoff) {
			out = append(out, item)
		}
	}
	return out
}
