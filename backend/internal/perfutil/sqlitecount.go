// Package perfutil provides test-only measurement helpers for performance audits.
package perfutil

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"

	"modernc.org/sqlite"
)

// Counter records statement-level activity on a SQLite database opened via OpenCounting.
type Counter struct {
	mu        sync.Mutex
	total     atomic.Int64
	queries   atomic.Int64
	execs     atomic.Int64
	begins    atomic.Int64
	commits   atomic.Int64
	rollbacks atomic.Int64
	prepares  atomic.Int64
	recent    []string
	recentCap int
}

// Snapshot returns a copy of the current counters.
func (c *Counter) Snapshot() map[string]int64 {
	return map[string]int64{
		"total":     c.total.Load(),
		"queries":   c.queries.Load(),
		"execs":     c.execs.Load(),
		"begins":    c.begins.Load(),
		"commits":   c.commits.Load(),
		"rollbacks": c.rollbacks.Load(),
		"prepares":  c.prepares.Load(),
	}
}

// Reset zeroes all counters and the recent-statement buffer.
func (c *Counter) Reset() {
	c.total.Store(0)
	c.queries.Store(0)
	c.execs.Store(0)
	c.begins.Store(0)
	c.commits.Store(0)
	c.rollbacks.Store(0)
	c.prepares.Store(0)
	c.mu.Lock()
	c.recent = nil
	c.mu.Unlock()
}

// Recent returns the most recent SQL statements (up to 200), normalized to one line.
func (c *Counter) Recent() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := make([]string, len(c.recent))
	copy(out, c.recent)
	return out
}

func (c *Counter) record(query string) {
	clean := strings.Join(strings.Fields(query), " ")
	c.mu.Lock()
	if c.recentCap == 0 {
		c.recentCap = 200
	}
	c.recent = append(c.recent, clean)
	if len(c.recent) > c.recentCap {
		c.recent = c.recent[len(c.recent)-c.recentCap:]
	}
	c.mu.Unlock()
}

func (c *Counter) countQuery(query string) {
	c.total.Add(1)
	c.queries.Add(1)
	c.record(query)
}

func (c *Counter) countExec(query string) {
	c.total.Add(1)
	c.execs.Add(1)
	c.record(query)
}

// OpenCounting opens a SQLite database whose statements are tallied by the returned Counter.
func OpenCounting(dsn string) (*sql.DB, *Counter, error) {
	base, err := sqlite.NewConnector(dsn)
	if err != nil {
		return nil, nil, fmt.Errorf("create sqlite connector: %w", err)
	}
	counter := &Counter{recentCap: 200}
	return sql.OpenDB(&countingConnector{base: base, counter: counter}), counter, nil
}

type countingConnector struct {
	base    driver.Connector
	counter *Counter
}

func (c *countingConnector) Connect(ctx context.Context) (driver.Conn, error) {
	conn, err := c.base.Connect(ctx)
	if err != nil {
		return nil, err
	}
	return &countingConn{Conn: conn, counter: c.counter}, nil
}

func (c *countingConnector) Driver() driver.Driver { return c.base.Driver() }

type countingConn struct {
	driver.Conn
	counter *Counter
}

func (c *countingConn) ExecContext(ctx context.Context, query string, args []driver.NamedValue) (driver.Result, error) {
	c.counter.countExec(query)
	if execer, ok := c.Conn.(driver.ExecerContext); ok {
		return execer.ExecContext(ctx, query, args)
	}
	return nil, driver.ErrSkip
}

func (c *countingConn) QueryContext(ctx context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	c.counter.countQuery(query)
	if queryer, ok := c.Conn.(driver.QueryerContext); ok {
		return queryer.QueryContext(ctx, query, args)
	}
	return nil, driver.ErrSkip
}

func (c *countingConn) Prepare(query string) (driver.Stmt, error) {
	c.counter.prepares.Add(1)
	stmt, err := c.Conn.Prepare(query)
	if err != nil {
		return nil, err
	}
	return &countingStmt{Stmt: stmt, query: query, counter: c.counter}, nil
}

func (c *countingConn) Begin() (driver.Tx, error) {
	tx, err := c.Conn.Begin()
	if err != nil {
		return nil, err
	}
	c.counter.begins.Add(1)
	return &countingTx{Tx: tx, counter: c.counter}, nil
}

func (c *countingConn) BeginTx(ctx context.Context, opts driver.TxOptions) (driver.Tx, error) {
	if beginner, ok := c.Conn.(driver.ConnBeginTx); ok {
		tx, err := beginner.BeginTx(ctx, opts)
		if err != nil {
			return nil, err
		}
		c.counter.begins.Add(1)
		return &countingTx{Tx: tx, counter: c.counter}, nil
	}
	return c.Begin()
}

func (c *countingConn) Ping(ctx context.Context) error {
	if pinger, ok := c.Conn.(driver.Pinger); ok {
		return pinger.Ping(ctx)
	}
	return nil
}

type countingStmt struct {
	driver.Stmt
	query   string
	counter *Counter
}

func (s *countingStmt) ExecContext(ctx context.Context, args []driver.NamedValue) (driver.Result, error) {
	s.counter.countExec(s.query)
	if execer, ok := s.Stmt.(driver.StmtExecContext); ok {
		return execer.ExecContext(ctx, args)
	}
	values := make([]driver.Value, len(args))
	for i, arg := range args {
		values[i] = arg.Value
	}
	return s.Stmt.Exec(values)
}

func (s *countingStmt) QueryContext(ctx context.Context, args []driver.NamedValue) (driver.Rows, error) {
	s.counter.countQuery(s.query)
	if queryer, ok := s.Stmt.(driver.StmtQueryContext); ok {
		return queryer.QueryContext(ctx, args)
	}
	values := make([]driver.Value, len(args))
	for i, arg := range args {
		values[i] = arg.Value
	}
	return s.Stmt.Query(values)
}

type countingTx struct {
	driver.Tx
	counter *Counter
}

func (t *countingTx) Commit() error {
	t.counter.commits.Add(1)
	return t.Tx.Commit()
}

func (t *countingTx) Rollback() error {
	t.counter.rollbacks.Add(1)
	return t.Tx.Rollback()
}
