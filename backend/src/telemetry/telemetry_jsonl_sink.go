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
	"sync"
	"sync/atomic"
	"time"
)

const (
	// DefaultMaxFileSizeBytes bounds each daily JSONL segment (10 MiB).
	DefaultMaxFileSizeBytes int64 = 10 * 1024 * 1024
	// DefaultMaxTelemetryFiles bounds total retained JSONL segments to avoid unbounded growth.
	DefaultMaxTelemetryFiles = 60
)

// SinkStats reports measured telemetry storage and sink health counters.
type SinkStats struct {
	FileCount    int   `json:"file_count"`
	TotalBytes   int64 `json:"total_bytes"`
	ActiveBytes  int64 `json:"active_bytes"`
	Rotations    int64 `json:"rotations"`
	DroppedLines int64 `json:"dropped_lines"`
	SinkErrors   int64 `json:"sink_errors"`
	MaxFileBytes int64 `json:"max_file_bytes"`
	MaxFiles     int   `json:"max_files"`
}

// JSONLSink appends versioned JSONL records to daily files under a directory.
type JSONLSink struct {
	mu          sync.Mutex
	dir         string
	clock       Clock
	file        *os.File
	writer      *bufio.Writer
	fileDate    string
	fileSize    int64
	closed      bool
	maxFileSize int64
	maxFiles    int
	rotations   atomic.Int64
	dropped     atomic.Int64
	sinkErrors  atomic.Int64
}

// NewJSONLSink creates a daily-JSONL sink with bounded default size/rotation limits.
func NewJSONLSink(dir string, clock Clock) *JSONLSink {
	return NewJSONLSinkWithLimits(dir, clock, DefaultMaxFileSizeBytes, DefaultMaxTelemetryFiles)
}

// NewJSONLSinkWithLimits creates a JSONL sink with explicit per-file size and total file caps.
func NewJSONLSinkWithLimits(dir string, clock Clock, maxFileBytes int64, maxFiles int) *JSONLSink {
	if clock == nil {
		clock = SystemClock{}
	}
	if maxFileBytes <= 0 {
		maxFileBytes = DefaultMaxFileSizeBytes
	}
	if maxFiles <= 0 {
		maxFiles = DefaultMaxTelemetryFiles
	}
	return &JSONLSink{
		dir:         dir,
		clock:       clock,
		maxFileSize: maxFileBytes,
		maxFiles:    maxFiles,
	}
}

// Dir returns the configured output directory.
func (s *JSONLSink) Dir() string {
	return s.dir
}

// WriteSpan encodes one span line into the current daily file.
func (s *JSONLSink) WriteSpan(span Span) error {
	if span.SchemaVersion == 0 {
		span.SchemaVersion = SchemaVersion
	}
	if span.RecordType == "" {
		span.RecordType = RecordTypeSpan
	}
	return s.writeRecord(span, s.clock.Now())
}

// WriteTurn encodes one turn_summary line into the current daily file.
func (s *JSONLSink) WriteTurn(summary TurnSummary) error {
	if summary.SchemaVersion == 0 {
		summary.SchemaVersion = SchemaVersion
	}
	if summary.RecordType == "" {
		summary.RecordType = RecordTypeTurnSummary
	}
	return s.writeRecord(summary, s.clock.Now())
}

func (s *JSONLSink) writeRecord(record any, now time.Time) error {
	if strings.TrimSpace(s.dir) == "" {
		s.sinkErrors.Add(1)
		return errors.New("telemetry jsonl sink directory is empty")
	}
	line, err := json.Marshal(record)
	if err != nil {
		s.sinkErrors.Add(1)
		return fmt.Errorf("marshal telemetry record: %w", err)
	}
	line = append(line, '\n')

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		s.sinkErrors.Add(1)
		return errors.New("telemetry jsonl sink is closed")
	}
	if err := s.ensureFileLocked(now, int64(len(line))); err != nil {
		s.sinkErrors.Add(1)
		return err
	}
	if _, err := s.writer.Write(line); err != nil {
		s.sinkErrors.Add(1)
		return fmt.Errorf("write telemetry record: %w", err)
	}
	s.fileSize += int64(len(line))
	return nil
}

func (s *JSONLSink) ensureFileLocked(now time.Time, incomingBytes int64) error {
	dateKey := now.UTC().Format("2006-01-02")
	if s.file != nil && s.fileDate == dateKey && s.fileSize+incomingBytes <= s.maxFileSize {
		return nil
	}
	if s.file != nil {
		if err := s.writer.Flush(); err != nil {
			return fmt.Errorf("flush previous telemetry file: %w", err)
		}
		if err := s.file.Close(); err != nil {
			return fmt.Errorf("close previous telemetry file: %w", err)
		}
		s.file = nil
		s.writer = nil
		s.fileSize = 0
		if s.fileDate == dateKey {
			if err := s.rotateActiveFileLocked(dateKey); err != nil {
				return err
			}
		}
	}
	if err := os.MkdirAll(s.dir, 0o755); err != nil {
		return fmt.Errorf("create telemetry directory %q: %w", s.dir, err)
	}
	path := filepath.Join(s.dir, dateKey+".jsonl")
	file, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return fmt.Errorf("open telemetry file %q: %w", path, err)
	}
	info, statErr := file.Stat()
	if statErr != nil {
		_ = file.Close()
		return fmt.Errorf("stat telemetry file %q: %w", path, statErr)
	}
	s.file = file
	s.fileDate = dateKey
	s.fileSize = info.Size()
	s.writer = bufio.NewWriter(file)
	if s.fileSize > 0 && s.fileSize+incomingBytes > s.maxFileSize {
		if err := s.rotateActiveFileLocked(dateKey); err != nil {
			return err
		}
		return s.ensureFileLocked(now, incomingBytes)
	}
	return s.pruneFilesLocked(dateKey)
}

func (s *JSONLSink) rotateActiveFileLocked(dateKey string) error {
	if s.writer != nil {
		if err := s.writer.Flush(); err != nil {
			return fmt.Errorf("flush telemetry file before rotation: %w", err)
		}
	}
	if s.file != nil {
		if err := s.file.Close(); err != nil {
			return fmt.Errorf("close telemetry file before rotation: %w", err)
		}
		s.file = nil
		s.writer = nil
	}
	activePath := filepath.Join(s.dir, dateKey+".jsonl")
	if _, err := os.Stat(activePath); err != nil {
		s.fileSize = 0
		return nil
	}
	var target string
	for segment := 1; segment < 100000; segment++ {
		candidate := filepath.Join(s.dir, fmt.Sprintf("%s-part%04d.jsonl", dateKey, segment))
		if _, err := os.Stat(candidate); errors.Is(err, os.ErrNotExist) {
			target = candidate
			break
		}
	}
	if target == "" {
		return fmt.Errorf("could not allocate rotated telemetry filename for %s", dateKey)
	}
	if err := os.Rename(activePath, target); err != nil {
		return fmt.Errorf("rotate telemetry file %q: %w", activePath, err)
	}
	s.rotations.Add(1)
	s.fileSize = 0
	return nil
}

func (s *JSONLSink) pruneFilesLocked(activeDate string) error {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return fmt.Errorf("list telemetry directory for pruning: %w", err)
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
	if len(files) <= s.maxFiles {
		return nil
	}
	sort.Slice(files, func(i, j int) bool {
		if files[i].modTime.Equal(files[j].modTime) {
			return files[i].name < files[j].name
		}
		return files[i].modTime.Before(files[j].modTime)
	})
	toRemove := len(files) - s.maxFiles
	activeName := activeDate + ".jsonl"
	for _, file := range files {
		if toRemove <= 0 {
			break
		}
		if file.name == activeName {
			continue
		}
		if err := os.Remove(filepath.Join(s.dir, file.name)); err != nil && !errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("prune telemetry file %q: %w", file.name, err)
		}
		toRemove--
	}
	return nil
}

// Stats reports real file counts, bytes, rotation, drop, and sink-error counters.
func (s *JSONLSink) Stats() SinkStats {
	s.mu.Lock()
	defer s.mu.Unlock()
	stats := SinkStats{
		Rotations:    s.rotations.Load(),
		DroppedLines: s.dropped.Load(),
		SinkErrors:   s.sinkErrors.Load(),
		MaxFileBytes: s.maxFileSize,
		MaxFiles:     s.maxFiles,
		ActiveBytes:  s.fileSize,
	}
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return stats
	}
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".jsonl") {
			continue
		}
		info, infoErr := entry.Info()
		if infoErr != nil {
			continue
		}
		stats.FileCount++
		stats.TotalBytes += info.Size()
	}
	return stats
}

// Flush flushes buffered writes to disk.
func (s *JSONLSink) Flush() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.writer == nil {
		return nil
	}
	if err := s.writer.Flush(); err != nil {
		s.sinkErrors.Add(1)
		return fmt.Errorf("flush telemetry file: %w", err)
	}
	return nil
}

// Close flushes and closes the active daily file.
func (s *JSONLSink) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return nil
	}
	s.closed = true
	var firstErr error
	if s.writer != nil {
		if err := s.writer.Flush(); err != nil {
			s.sinkErrors.Add(1)
			firstErr = fmt.Errorf("flush telemetry file: %w", err)
		}
	}
	if s.file != nil {
		if err := s.file.Close(); err != nil && firstErr == nil {
			s.sinkErrors.Add(1)
			firstErr = fmt.Errorf("close telemetry file: %w", err)
		}
	}
	s.file = nil
	s.writer = nil
	return firstErr
}
