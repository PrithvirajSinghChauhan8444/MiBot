package telemetry

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// JSONLSink appends versioned JSONL records to daily files under a directory.
type JSONLSink struct {
	mu       sync.Mutex
	dir      string
	clock    Clock
	file     *os.File
	writer   *bufio.Writer
	fileDate string
	closed   bool
}

// NewJSONLSink creates a daily-JSONL sink. The directory is created on first write.
func NewJSONLSink(dir string, clock Clock) *JSONLSink {
	if clock == nil {
		clock = SystemClock{}
	}
	return &JSONLSink{dir: dir, clock: clock}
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
		return errors.New("telemetry jsonl sink directory is empty")
	}
	line, err := json.Marshal(record)
	if err != nil {
		return fmt.Errorf("marshal telemetry record: %w", err)
	}
	line = append(line, '\n')

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return errors.New("telemetry jsonl sink is closed")
	}
	if err := s.ensureFileLocked(now); err != nil {
		return err
	}
	if _, err := s.writer.Write(line); err != nil {
		return fmt.Errorf("write telemetry record: %w", err)
	}
	return nil
}

func (s *JSONLSink) ensureFileLocked(now time.Time) error {
	dateKey := now.UTC().Format("2006-01-02")
	if s.file != nil && s.fileDate == dateKey {
		return nil
	}
	if s.writer != nil {
		if err := s.writer.Flush(); err != nil {
			return fmt.Errorf("flush previous telemetry file: %w", err)
		}
	}
	if s.file != nil {
		if err := s.file.Close(); err != nil {
			return fmt.Errorf("close previous telemetry file: %w", err)
		}
		s.file = nil
		s.writer = nil
	}
	if err := os.MkdirAll(s.dir, 0o755); err != nil {
		return fmt.Errorf("create telemetry directory %q: %w", s.dir, err)
	}
	path := filepath.Join(s.dir, dateKey+".jsonl")
	file, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return fmt.Errorf("open telemetry file %q: %w", path, err)
	}
	s.file = file
	s.fileDate = dateKey
	s.writer = bufio.NewWriter(file)
	return nil
}

// Flush flushes buffered writes to disk.
func (s *JSONLSink) Flush() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.writer == nil {
		return nil
	}
	if err := s.writer.Flush(); err != nil {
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
			firstErr = fmt.Errorf("flush telemetry file: %w", err)
		}
	}
	if s.file != nil {
		if err := s.file.Close(); err != nil && firstErr == nil {
			firstErr = fmt.Errorf("close telemetry file: %w", err)
		}
	}
	s.file = nil
	s.writer = nil
	return firstErr
}
