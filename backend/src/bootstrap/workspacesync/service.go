package workspacesync

import (
	"context"
	"io"
	"net/http"
	"sort"
	"sync"
	"time"

	"assistant/src/adapters/web"
	"assistant/src/connectors/google_connector"
)

// Client abstracts authenticated Google Workspace HTTP calls for testability.
type Client interface {
	ListAuthenticatedAccounts() []googleconnector.AuthenticatedAccount
	DoAuthorizedRequest(ctx context.Context, account, method, targetURL string, body io.Reader) (*http.Response, error)
}

// Endpoints holds base URLs for Google Workspace REST APIs.
type Endpoints struct {
	CalendarBase  string
	TasksBase     string
	GmailBase     string
	ClassroomBase string
}

func defaultEndpoints() Endpoints {
	return Endpoints{
		CalendarBase:  "https://www.googleapis.com/calendar/v3",
		TasksBase:     "https://tasks.googleapis.com/tasks/v1",
		GmailBase:     "https://gmail.googleapis.com/gmail/v1",
		ClassroomBase: "https://classroom.googleapis.com/v1",
	}
}

// Service synchronizes Google Calendar, Tasks, Gmail, and Classroom across authenticated accounts.
type Service struct {
	client    Client
	endpoints Endpoints
	nowFn     func() time.Time
	cacheTTL  time.Duration

	mu         sync.RWMutex
	syncLock   sync.Mutex
	lastSync   *web.WorkspaceSyncSnapshot
	refreshing bool
}

// NewService constructs a Service backed by GoogleClient reading from configDir.
func NewService(configDir string) *Service {
	return &Service{
		client:    googleconnector.NewGoogleClient(configDir),
		endpoints: defaultEndpoints(),
		nowFn:     time.Now,
		cacheTTL:  5 * time.Minute,
	}
}

// NewServiceWithClient constructs a Service with injected client and endpoints for testing.
func NewServiceWithClient(client Client, endpoints Endpoints) *Service {
	if endpoints.CalendarBase == "" {
		endpoints = defaultEndpoints()
	}
	return &Service{
		client:    client,
		endpoints: endpoints,
		nowFn:     time.Now,
		cacheTTL:  5 * time.Minute,
	}
}

// GetLastSync serves a fresh snapshot or stale data while refreshing it in the background.
func (s *Service) GetLastSync(ctx context.Context) (*web.WorkspaceSyncSnapshot, error) {
	s.mu.Lock()
	cached := s.lastSync
	if cached != nil && s.nowFn().Sub(cached.SyncedAt) < s.cacheTTL {
		s.mu.Unlock()
		return cached, nil
	}
	if cached != nil {
		if !s.refreshing {
			s.refreshing = true
			go func() {
				defer func() {
					s.mu.Lock()
					s.refreshing = false
					s.mu.Unlock()
				}()
				_, _ = s.SyncWorkspace(context.Background())
			}()
		}
		s.mu.Unlock()
		return cached, nil
	}
	s.mu.Unlock()
	return s.SyncWorkspace(ctx)
}

// SyncWorkspace fetches fresh Calendar, Tasks, Mail, and Classroom data from all connected accounts.
func (s *Service) SyncWorkspace(ctx context.Context) (*web.WorkspaceSyncSnapshot, error) {
	s.syncLock.Lock()
	defer s.syncLock.Unlock()

	accounts := s.client.ListAuthenticatedAccounts()
	snap := &web.WorkspaceSyncSnapshot{
		SyncedAt:    s.nowFn().UTC(),
		Accounts:    make([]web.AccountSyncResult, len(accounts)),
		Events:      make([]web.SyncedCalendarEvent, 0),
		Tasks:       make([]web.SyncedTaskItem, 0),
		Assignments: make([]web.SyncedAssignmentItem, 0),
		Emails:      make([]web.SyncedEmailSummary, 0),
	}
	if len(accounts) == 0 {
		s.storeSnapshot(snap)
		return snap, nil
	}

	var collectMu sync.Mutex
	var wg sync.WaitGroup
	for idx, acct := range accounts {
		wg.Add(1)
		go func(i int, account googleconnector.AuthenticatedAccount) {
			defer wg.Done()
			res, events, tasks, assignments, emails := s.syncAccount(ctx, account)
			collectMu.Lock()
			snap.Accounts[i] = res
			snap.Events = append(snap.Events, events...)
			snap.Tasks = append(snap.Tasks, tasks...)
			snap.Assignments = append(snap.Assignments, assignments...)
			snap.Emails = append(snap.Emails, emails...)
			collectMu.Unlock()
		}(idx, acct)
	}
	wg.Wait()

	sort.Slice(snap.Events, func(i, j int) bool {
		return snap.Events[i].Start < snap.Events[j].Start
	})
	s.storeSnapshot(snap)
	return snap, nil
}

func (s *Service) storeSnapshot(snap *web.WorkspaceSyncSnapshot) {
	s.mu.Lock()
	s.lastSync = snap
	s.mu.Unlock()
}

func (s *Service) syncAccount(
	ctx context.Context,
	acct googleconnector.AuthenticatedAccount,
) (
	web.AccountSyncResult,
	[]web.SyncedCalendarEvent,
	[]web.SyncedTaskItem,
	[]web.SyncedAssignmentItem,
	[]web.SyncedEmailSummary,
) {
	result := web.AccountSyncResult{
		Account: acct.Email,
		Email:   acct.Email,
		Alias:   acct.Alias,
		Errors:  make([]string, 0),
	}

	var (
		events      []web.SyncedCalendarEvent
		tasks       []web.SyncedTaskItem
		assignments []web.SyncedAssignmentItem
		emails      []web.SyncedEmailSummary
		calErr      error
		taskErr     error
		mailErr     error
		classErr    error
	)

	var wg sync.WaitGroup
	wg.Add(4)
	go func() {
		defer wg.Done()
		events, calErr = s.fetchCalendarEvents(ctx, acct)
	}()
	go func() {
		defer wg.Done()
		tasks, taskErr = s.fetchGoogleTasks(ctx, acct)
	}()
	go func() {
		defer wg.Done()
		emails, mailErr = s.fetchRecentEmails(ctx, acct)
	}()
	go func() {
		defer wg.Done()
		assignments, classErr = s.fetchClassroomAssignments(ctx, acct)
	}()
	wg.Wait()

	if calErr != nil {
		result.Errors = append(result.Errors, "calendar: "+calErr.Error())
	} else {
		result.CalendarOK = true
	}
	if taskErr != nil {
		result.Errors = append(result.Errors, "tasks: "+taskErr.Error())
	} else {
		result.TasksOK = true
	}
	if mailErr != nil {
		result.Errors = append(result.Errors, "mail: "+mailErr.Error())
	} else {
		result.MailOK = true
	}
	if classErr != nil {
		result.Errors = append(result.Errors, "classroom: "+classErr.Error())
	} else {
		result.ClassroomOK = true
	}

	return result, events, tasks, assignments, emails
}
