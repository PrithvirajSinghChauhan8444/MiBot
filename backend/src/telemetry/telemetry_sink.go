package telemetry

import "fmt"

// Sink persists completed spans and turn summaries.
type Sink interface {
	WriteSpan(span Span) error
	WriteTurn(summary TurnSummary) error
	Flush() error
	Close() error
}

// NoopSink discards all records and performs no I/O.
type NoopSink struct{}

// WriteSpan discards a span.
func (NoopSink) WriteSpan(Span) error { return nil }

// WriteTurn discards a turn summary.
func (NoopSink) WriteTurn(TurnSummary) error { return nil }

// Flush is a no-op.
func (NoopSink) Flush() error { return nil }

// Close is a no-op.
func (NoopSink) Close() error { return nil }

// MultiSink fans records out to multiple sinks and returns the first error encountered.
type MultiSink struct {
	sinks []Sink
}

// NewMultiSink constructs a MultiSink over non-nil sinks.
func NewMultiSink(sinks ...Sink) *MultiSink {
	filtered := make([]Sink, 0, len(sinks))
	for _, sink := range sinks {
		if sink != nil {
			filtered = append(filtered, sink)
		}
	}
	return &MultiSink{sinks: filtered}
}

// WriteSpan writes the span to every sink.
func (m *MultiSink) WriteSpan(span Span) error {
	var firstErr error
	for _, sink := range m.sinks {
		if err := sink.WriteSpan(span); err != nil && firstErr == nil {
			firstErr = fmt.Errorf("write span: %w", err)
		}
	}
	return firstErr
}

// WriteTurn writes the turn summary to every sink.
func (m *MultiSink) WriteTurn(summary TurnSummary) error {
	var firstErr error
	for _, sink := range m.sinks {
		if err := sink.WriteTurn(summary); err != nil && firstErr == nil {
			firstErr = fmt.Errorf("write turn: %w", err)
		}
	}
	return firstErr
}

// Flush flushes every sink.
func (m *MultiSink) Flush() error {
	var firstErr error
	for _, sink := range m.sinks {
		if err := sink.Flush(); err != nil && firstErr == nil {
			firstErr = fmt.Errorf("flush sink: %w", err)
		}
	}
	return firstErr
}

// Close closes every sink.
func (m *MultiSink) Close() error {
	var firstErr error
	for _, sink := range m.sinks {
		if err := sink.Close(); err != nil && firstErr == nil {
			firstErr = fmt.Errorf("close sink: %w", err)
		}
	}
	return firstErr
}
