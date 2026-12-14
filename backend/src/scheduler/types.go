package scheduler

import (
	"database/sql"
	"time"

	"assistant/src/scheduler/catalog"
	"assistant/src/scheduler/model"
	"assistant/src/scheduler/store"
)

var (
	ErrItemNotFound    = model.ErrItemNotFound
	ErrInvalidSchedule = model.ErrInvalidSchedule
	ErrInvalidPreset   = model.ErrInvalidPreset
)

type (
	ItemKind            = model.ItemKind
	TriggerType         = model.TriggerType
	ItemStatus          = model.ItemStatus
	NotifyMode          = model.NotifyMode
	RunStatus           = model.RunStatus
	SmartCondition      = model.SmartCondition
	SmartDecision       = model.SmartDecision
	RoutineStep         = model.RoutineStep
	ScheduledItem       = model.ScheduledItem
	CreateItemInput     = model.CreateItemInput
	UpdateItemInput     = model.UpdateItemInput
	ItemFilter          = model.ItemFilter
	RunRecord           = model.RunRecord
	SchedulerStats      = model.SchedulerStats
	TurnDispatchRequest = model.TurnDispatchRequest
	TurnDispatchResult  = model.TurnDispatchResult
	SchedulerEvent      = model.SchedulerEvent
	DesktopState        = model.DesktopState
	AlertNotifier       = model.AlertNotifier
	TurnDispatcher      = model.TurnDispatcher
	EventPublisher      = model.EventPublisher
	DesktopContextProbe = model.DesktopContextProbe
	ToolInvoker         = model.ToolInvoker
	FunctionParamSpec   = model.FunctionParamSpec
	ScriptFunctionSpec  = model.ScriptFunctionSpec
	RoutinePreset       = catalog.RoutinePreset
	SQLiteStore         = store.SQLiteStore
)

const (
	KindAlarm         = model.KindAlarm
	KindSchedule      = model.KindSchedule
	KindSmartSchedule = model.KindSmartSchedule
	KindSmartRoutine  = model.KindSmartRoutine
	KindScript        = model.KindScript

	TriggerTime    = model.TriggerTime
	TriggerStartup = model.TriggerStartup
	TriggerEvent   = model.TriggerEvent

	EventStartup         = model.EventStartup
	EventScreenLock      = model.EventScreenLock
	EventScreenUnlock    = model.EventScreenUnlock
	EventFullscreenEnter = model.EventFullscreenEnter
	EventFullscreenExit  = model.EventFullscreenExit

	StatusActive    = model.StatusActive
	StatusPaused    = model.StatusPaused
	StatusRinging   = model.StatusRinging
	StatusSnoozed   = model.StatusSnoozed
	StatusCompleted = model.StatusCompleted
	StatusDisabled  = model.StatusDisabled

	NotifyAlways   = model.NotifyAlways
	NotifyOnChange = model.NotifyOnChange
	NotifyOnError  = model.NotifyOnError
	NotifyNever    = model.NotifyNever

	RunStatusSuccess  = model.RunStatusSuccess
	RunStatusError    = model.RunStatusError
	RunStatusDeferred = model.RunStatusDeferred
	RunStatusSkipped  = model.RunStatusSkipped
)

// NewSQLiteStore wraps an existing *sql.DB connection and initializes scheduler tables.
func NewSQLiteStore(db *sql.DB) (*SQLiteStore, error) {
	return store.NewSQLiteStore(db)
}

// OpenSQLiteStore opens a dedicated SQLite WAL database at dbPath for standalone/test usage.
func OpenSQLiteStore(dbPath string) (*SQLiteStore, error) {
	return store.OpenSQLiteStore(dbPath)
}

// NewHyprlandDesktopProbe returns the default Hyprland desktop state probe.
func NewHyprlandDesktopProbe() DesktopContextProbe {
	return model.NewHyprlandDesktopProbe()
}

// ResolveLocation resolves an IANA timezone name into a *time.Location.
func ResolveLocation(tz string) (*time.Location, error) {
	return model.ResolveLocation(tz)
}

// ParseAndNextRun parses a cron or @every expression and computes the next trigger time after now.
func ParseAndNextRun(expr, tz string, now time.Time) (time.Time, error) {
	return model.ParseAndNextRun(expr, tz, now)
}

// ValidateScheduleExpr verifies that expr is a valid cron, macro, or @every expression.
func ValidateScheduleExpr(expr string) error {
	return model.ValidateScheduleExpr(expr)
}

// EvaluateSmartConditions checks weekday, quiet hours, active windows, cooldowns, and desktop state.
func EvaluateSmartConditions(item ScheduledItem, now time.Time, state DesktopState) SmartDecision {
	return model.EvaluateSmartConditions(item, now, state)
}

// BuiltinPresets returns the built-in smart routine and wellness presets.
func BuiltinPresets() []RoutinePreset {
	return catalog.BuiltinPresets()
}

// FindPreset locates a built-in preset by ID (case-insensitive).
func FindPreset(presetID string) (RoutinePreset, bool) {
	return catalog.FindPreset(presetID)
}

// BuildItemFromPreset constructs a CreateItemInput populated from a preset plus caller overrides.
func BuildItemFromPreset(presetID, defaultTZ string, overrides CreateItemInput) (CreateItemInput, error) {
	return catalog.BuildItemFromPreset(presetID, defaultTZ, overrides)
}

// BuiltinFunctions returns the catalog of configurable building-block functions.
func BuiltinFunctions() []ScriptFunctionSpec {
	return catalog.BuiltinFunctions()
}

// IsKnownFunction reports whether name is a registered built-in scheduler script function.
func IsKnownFunction(name string) bool {
	return catalog.IsKnownFunction(name)
}
