package web

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

type stubTelegramSetupService struct {
	status            TelegramSetupStatus
	installCalled     bool
	apiID             string
	apiHash           string
	session           string
	phone             string
	loginID           string
	code              string
	password          string
	verifyResp        TelegramLoginVerifyResponse
	verifyErr         error
	installJob        TelegramInstallJob
	startJobCalls     int
	cancelCalls       int
	credJob           TelegramInstallJob
	credStartCalls    int
	credCancelCalls   int
	permAllowSend     bool
	permAllowMarkRead bool
}

func (s *stubTelegramSetupService) GetTelegramSetupStatus(context.Context) (*TelegramSetupStatus, error) {
	c := s.status
	return &c, nil
}

func (s *stubTelegramSetupService) InstallTelegramMCPServer(context.Context) (*TelegramSetupStatus, error) {
	s.installCalled = true
	s.status.Installed = true
	c := s.status
	return &c, nil
}

func (s *stubTelegramSetupService) StartTelegramInstall(context.Context) (*TelegramInstallJob, error) {
	s.startJobCalls++
	job := s.installJob
	if !job.Running && job.Phase == "" {
		job = TelegramInstallJob{ID: "job-1", Running: true, Phase: "cloning", Progress: 15, Message: "Cloning", Logs: []string{"clone started"}}
	}
	s.installJob = job
	return &job, nil
}

func (s *stubTelegramSetupService) GetTelegramInstallJob(context.Context) (*TelegramInstallJob, error) {
	job := s.installJob
	if job.Phase == "" {
		job = TelegramInstallJob{Phase: "idle", Logs: []string{}}
	}
	return &job, nil
}

func (s *stubTelegramSetupService) CancelTelegramInstall(context.Context) (*TelegramInstallJob, error) {
	s.cancelCalls++
	s.installJob.Running = false
	s.installJob.Phase = "cancelled"
	s.installJob.Message = "Installation cancelled"
	return &s.installJob, nil
}

func (s *stubTelegramSetupService) StartTelegramCredentialAutomation(context.Context) (*TelegramInstallJob, error) {
	s.credStartCalls++
	job := s.credJob
	if !job.Running && job.Phase == "" {
		job = TelegramInstallJob{ID: "cred-1", Running: true, Phase: "waiting_login", Progress: 25, Message: "Log in", Logs: []string{"Browser opened"}}
	}
	s.credJob = job
	return &job, nil
}

func (s *stubTelegramSetupService) GetTelegramCredentialAutomation(context.Context) (*TelegramInstallJob, error) {
	job := s.credJob
	if job.Phase == "" {
		job = TelegramInstallJob{Phase: "idle", Logs: []string{}}
	}
	return &job, nil
}

func (s *stubTelegramSetupService) CancelTelegramCredentialAutomation(context.Context) (*TelegramInstallJob, error) {
	s.credCancelCalls++
	s.credJob.Running = false
	s.credJob.Phase = "cancelled"
	return &s.credJob, nil
}

func (s *stubTelegramSetupService) UpdateTelegramPermissions(_ context.Context, allowSend, allowMarkRead bool) (*TelegramSetupStatus, error) {
	s.permAllowSend = allowSend
	s.permAllowMarkRead = allowMarkRead
	s.status.CanSend = allowSend
	s.status.CanMarkRead = allowMarkRead
	c := s.status
	return &c, nil
}

func (s *stubTelegramSetupService) SaveTelegramCredentials(_ context.Context, apiID, apiHash string) (*TelegramSetupStatus, error) {
	s.apiID = apiID
	s.apiHash = apiHash
	s.status.CredentialsConfigured = true
	c := s.status
	return &c, nil
}

func (s *stubTelegramSetupService) SaveTelegramSessionString(_ context.Context, sessionString string) (*TelegramSetupStatus, error) {
	s.session = sessionString
	s.status.SessionConfigured = true
	c := s.status
	return &c, nil
}

func (s *stubTelegramSetupService) StartTelegramLogin(_ context.Context, phone string) (*TelegramLoginStartResponse, error) {
	s.phone = phone
	return &TelegramLoginStartResponse{LoginID: "login-1", Hint: "sent"}, nil
}

func (s *stubTelegramSetupService) VerifyTelegramLogin(_ context.Context, loginID, code, password string) (*TelegramLoginVerifyResponse, error) {
	s.loginID = loginID
	s.code = code
	s.password = password
	if s.verifyErr != nil {
		return nil, s.verifyErr
	}
	resp := s.verifyResp
	return &resp, nil
}

func TestTelegramSetupEndpoints(t *testing.T) {
	adapter := newTestWebAdapter(t)
	svc := &stubTelegramSetupService{
		status: TelegramSetupStatus{RepoPath: "/workspace/integrations/telegram-mcp"},
	}
	adapter.SetTelegramSetupService(svc)
	h := adapter.Handler()

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/integrations/telegram/setup", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("GET setup status=%d body=%s", rec.Code, rec.Body.String())
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/integrations/telegram/setup/install", nil))
	if rec.Code != http.StatusOK || !svc.installCalled {
		t.Fatalf("POST install status=%d called=%v body=%s", rec.Code, svc.installCalled, rec.Body.String())
	}

	rec = httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPatch, "/api/integrations/telegram/permissions", bytes.NewBufferString(`{"allow_send":true,"allow_mark_read":true}`))
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !svc.permAllowSend || !svc.permAllowMarkRead {
		t.Fatalf("PATCH permissions status=%d send=%v mark=%v body=%s", rec.Code, svc.permAllowSend, svc.permAllowMarkRead, rec.Body.String())
	}
	var permResp TelegramSetupStatus
	_ = json.Unmarshal(rec.Body.Bytes(), &permResp)
	if !permResp.CanSend || !permResp.CanMarkRead {
		t.Fatalf("unexpected permissions response: %+v", permResp)
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/integrations/telegram/setup/install/start", nil))
	if rec.Code != http.StatusAccepted || svc.startJobCalls != 1 {
		t.Fatalf("POST install start status=%d calls=%d body=%s", rec.Code, svc.startJobCalls, rec.Body.String())
	}
	var jobResp TelegramInstallJob
	_ = json.Unmarshal(rec.Body.Bytes(), &jobResp)
	if !jobResp.Running || jobResp.Phase != "cloning" {
		t.Fatalf("unexpected start job response: %+v", jobResp)
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/integrations/telegram/setup/install/status", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("GET install status=%d body=%s", rec.Code, rec.Body.String())
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/integrations/telegram/setup/install/cancel", nil))
	if rec.Code != http.StatusOK || svc.cancelCalls != 1 {
		t.Fatalf("POST install cancel status=%d calls=%d body=%s", rec.Code, svc.cancelCalls, rec.Body.String())
	}
	var cancelledResp TelegramInstallJob
	_ = json.Unmarshal(rec.Body.Bytes(), &cancelledResp)
	if cancelledResp.Running || cancelledResp.Phase != "cancelled" {
		t.Fatalf("unexpected cancel response: %+v", cancelledResp)
	}

	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/integrations/telegram/setup/credentials", bytes.NewBufferString(`{"api_id":"123","api_hash":"abc"}`))
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || svc.apiID != "123" || svc.apiHash != "abc" {
		t.Fatalf("POST credentials status=%d id=%q hash=%q", rec.Code, svc.apiID, svc.apiHash)
	}

	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/integrations/telegram/setup/session", bytes.NewBufferString(`{"session_string":"session-value"}`))
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || svc.session != "session-value" {
		t.Fatalf("POST session status=%d session=%q", rec.Code, svc.session)
	}

	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/integrations/telegram/setup/login/start", bytes.NewBufferString(`{"phone":"+15551234"}`))
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || svc.phone != "+15551234" {
		t.Fatalf("POST login start status=%d phone=%q body=%s", rec.Code, svc.phone, rec.Body.String())
	}
	var startResp TelegramLoginStartResponse
	_ = json.Unmarshal(rec.Body.Bytes(), &startResp)
	if startResp.LoginID != "login-1" {
		t.Fatalf("unexpected login start response: %+v", startResp)
	}

	svc.verifyResp = TelegramLoginVerifyResponse{NeedsPassword: true, LoginID: "login-1", Message: "2FA"}
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/integrations/telegram/setup/login/verify", bytes.NewBufferString(`{"login_id":"login-1","code":"12345","password":""}`))
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || svc.loginID != "login-1" || svc.code != "12345" {
		t.Fatalf("POST login verify status=%d body=%s", rec.Code, rec.Body.String())
	}

	svc.verifyErr = ErrTelegramLoginFailed
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/integrations/telegram/setup/login/verify", bytes.NewBufferString(`{"login_id":"login-1","code":"00000"}`))
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for login failure, got %d body=%s", rec.Code, rec.Body.String())
	}
	if !bytes.Contains(rec.Body.Bytes(), []byte("telegram_login_failed")) {
		t.Fatalf("expected telegram_login_failed code, got %s", rec.Body.String())
	}

	svc.verifyErr = ErrTelegramLoginExpired
	rec = httptest.NewRecorder()
	req = httptest.NewRequest(http.MethodPost, "/api/integrations/telegram/setup/login/verify", bytes.NewBufferString(`{"login_id":"expired","code":"1"}`))
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for expired login, got %d", rec.Code)
	}
}

func TestTelegramSetupEndpointsUnavailable(t *testing.T) {
	adapter := newTestWebAdapter(t)
	h := adapter.Handler()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/integrations/telegram/setup", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503, got %d", rec.Code)
	}
}
