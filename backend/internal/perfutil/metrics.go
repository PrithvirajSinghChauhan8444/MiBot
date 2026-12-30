package perfutil

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
)

// Metric is one measured result consumed by backend/scripts/run_perf_audit.py.
type Metric struct {
	Suite  string   `json:"suite"`
	Area   string   `json:"area"`
	Check  string   `json:"check"`
	Items  []string `json:"items,omitempty"`
	Status string   `json:"status"`
	Value  float64  `json:"value"`
	Unit   string   `json:"unit"`
	Detail string   `json:"detail,omitempty"`
}

// Emit prints a metric line that the audit runner parses from go test output.
func Emit(m Metric) {
	if m.Status == "" {
		m.Status = "INFO"
	}
	raw, err := json.Marshal(m)
	if err != nil {
		panic(fmt.Sprintf("marshal perf metric: %v", err))
	}
	fmt.Printf("PERF_METRIC %s\n", raw)
}

// QueryPlan returns the detail column of EXPLAIN QUERY PLAN for a query.
func QueryPlan(db *sql.DB, query string, args ...any) ([]string, error) {
	rows, err := db.Query("EXPLAIN QUERY PLAN "+query, args...)
	if err != nil {
		return nil, fmt.Errorf("explain query plan: %w", err)
	}
	defer rows.Close()

	var details []string
	for rows.Next() {
		var id, parent, notUsed int
		var detail string
		if err := rows.Scan(&id, &parent, &notUsed, &detail); err != nil {
			return nil, fmt.Errorf("scan query plan: %w", err)
		}
		details = append(details, detail)
	}
	return details, rows.Err()
}

// PlanSummary classifies a query plan.
func PlanSummary(plan []string) (fullScan bool, usesIndex bool, tempBTree bool) {
	joined := strings.Join(plan, " | ")
	for _, line := range plan {
		upper := strings.ToUpper(line)
		isVirtualIndex := strings.Contains(upper, "VIRTUAL TABLE INDEX")
		if strings.HasPrefix(upper, "SCAN ") && !strings.Contains(upper, "USING") && !isVirtualIndex {
			fullScan = true
		}
		if strings.Contains(upper, "USING INDEX") || strings.Contains(upper, "USING COVERING INDEX") || strings.Contains(upper, "USING INTEGER PRIMARY KEY") || isVirtualIndex {
			usesIndex = true
		}
		if strings.Contains(upper, "TEMP B-TREE") {
			tempBTree = true
		}
	}
	_ = joined
	return fullScan, usesIndex, tempBTree
}
