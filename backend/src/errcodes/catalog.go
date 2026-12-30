package errcodes

import (
	"errors"
	"net/http"
	"strings"
)

// Definition describes how an error code is presented to clients and logged.
type Definition struct {
	Code        Code
	HTTPStatus  int
	UserMessage string
}

var catalog = map[Code]Definition{
	// Gateway validation errors.
	CodeEmptyPrompt:        {CodeEmptyPrompt, http.StatusBadRequest, "Please enter a prompt before sending."},
	CodeInvalidChannel:     {CodeInvalidChannel, http.StatusBadRequest, "This communication channel is not supported."},
	CodeInvalidTrigger:     {CodeInvalidTrigger, http.StatusBadRequest, "This execution trigger is not supported."},
	CodeUnknownAgent:       {CodeUnknownAgent, http.StatusBadRequest, "The selected agent is not available."},
	CodeInvalidAgentSyntax: {CodeInvalidAgentSyntax, http.StatusBadRequest, "The agent name contains unsupported characters."},
	CodeInvalidSessionID:   {CodeInvalidSessionID, http.StatusBadRequest, "The session identifier is invalid."},
	CodeFieldLength:        {CodeFieldLength, http.StatusBadRequest, "One of the provided fields is too long."},
	CodeIllegalCharacters:  {CodeIllegalCharacters, http.StatusBadRequest, "The request contains unsupported characters."},
	CodeForbiddenCapab:     {CodeForbiddenCapab, http.StatusForbidden, "This request asks for permissions that are not allowed."},
	CodePayloadTooLarge:    {CodePayloadTooLarge, http.StatusRequestEntityTooLarge, "The request is too large."},
	CodeInvalidAttachment:  {CodeInvalidAttachment, http.StatusBadRequest, "One or more attachments are invalid."},

	// Turn execution / provider errors.
	CodeTurnFailed:          {CodeTurnFailed, http.StatusInternalServerError, "The request could not be completed. Please try again."},
	CodeTurnCancelled:       {CodeTurnCancelled, http.StatusRequestTimeout, "The request was cancelled."},
	CodePlanningFailed:      {CodePlanningFailed, http.StatusBadGateway, "I couldn't build a plan for that request. Please try rephrasing it."},
	CodeSubtaskFailed:       {CodeSubtaskFailed, http.StatusBadGateway, "One of the steps failed while working on your request."},
	CodeToolFailed:          {CodeToolFailed, http.StatusBadGateway, "A tool failed while working on your request."},
	CodeToolTimeout:         {CodeToolTimeout, http.StatusGatewayTimeout, "A tool timed out before returning a result. Please try again."},
	CodeToolResultTooLarge:  {CodeToolResultTooLarge, http.StatusBadGateway, "A tool returned too much data to deliver safely. Please try a narrower request."},
	CodeProviderUnavailable: {CodeProviderUnavailable, http.StatusServiceUnavailable, "The AI model provider is temporarily unavailable. Please try again shortly."},
	CodeProviderAuth:        {CodeProviderAuth, http.StatusBadGateway, "The AI model provider rejected the configured credentials."},
	CodeProviderTimeout:     {CodeProviderTimeout, http.StatusGatewayTimeout, "The AI model provider timed out. Please try again."},
	CodeProviderRateLimit:   {CodeProviderRateLimit, http.StatusTooManyRequests, "The AI model provider is rate limiting requests. Please wait a moment and try again."},
	CodeProviderError:       {CodeProviderError, http.StatusBadGateway, "The AI model provider returned an error. Please try again."},
	CodeModelConfig:         {CodeModelConfig, http.StatusBadRequest, "The selected AI model is not configured correctly."},
	CodeUserDeclined:        {CodeUserDeclined, http.StatusForbidden, "The action was declined."},

	// Web API generic errors.
	CodeInvalidRequest:   {CodeInvalidRequest, http.StatusBadRequest, "The request is incomplete or malformed."},
	CodeInvalidJSON:      {CodeInvalidJSON, http.StatusBadRequest, "The request body is not valid JSON."},
	CodeMethodNotAllowed: {CodeMethodNotAllowed, http.StatusMethodNotAllowed, "This action is not supported for this endpoint."},
	CodeUnauthorized:     {CodeUnauthorized, http.StatusUnauthorized, "Your session is not authorized. Please sign in again."},
	CodeOriginForbidden:  {CodeOriginForbidden, http.StatusForbidden, "This request origin is not allowed."},
	CodeNotFound:         {CodeNotFound, http.StatusNotFound, "The requested resource was not found."},
	CodeInternal:         {CodeInternal, http.StatusInternalServerError, "An unexpected server error occurred. Please try again."},
	CodeHTTPError:        {CodeHTTPError, http.StatusInternalServerError, "An unexpected server error occurred. Please try again."},

	// Web API feature errors.
	CodeApprovalNotFound:       {CodeApprovalNotFound, http.StatusNotFound, "This approval request is no longer available."},
	CodeArtifactError:          {CodeArtifactError, http.StatusInternalServerError, "The artifact could not be processed."},
	CodeArtifactNotEditable:    {CodeArtifactNotEditable, http.StatusUnsupportedMediaType, "This artifact cannot be edited."},
	CodeArtifactNotFound:       {CodeArtifactNotFound, http.StatusNotFound, "The requested artifact was not found."},
	CodeArtifactsUnavailable:   {CodeArtifactsUnavailable, http.StatusServiceUnavailable, "Artifacts are currently unavailable."},
	CodeAttachmentSaveFailed:   {CodeAttachmentSaveFailed, http.StatusInternalServerError, "The attachment could not be saved."},
	CodeAttachmentsUnavailable: {CodeAttachmentsUnavailable, http.StatusServiceUnavailable, "Attachment uploads are currently unavailable."},
	CodeAttachmentTooLarge:     {CodeAttachmentTooLarge, http.StatusRequestEntityTooLarge, "The attachment is larger than the 20 MiB limit."},
	CodeAudioStagingFailed:     {CodeAudioStagingFailed, http.StatusInternalServerError, "The audio upload could not be prepared."},
	CodeAudioTooLarge:          {CodeAudioTooLarge, http.StatusRequestEntityTooLarge, "The audio upload exceeds the 16 MiB limit."},
	CodeCancelFailed:           {CodeCancelFailed, http.StatusInternalServerError, "The request could not be cancelled right now."},
	CodeCatalogError:           {CodeCatalogError, http.StatusInternalServerError, "The agent catalog could not be loaded."},
	CodeConfigError:            {CodeConfigError, http.StatusInternalServerError, "The configuration could not be saved."},
	CodeConfigNotFound:         {CodeConfigNotFound, http.StatusNotFound, "The requested configuration item was not found."},
	CodeConfigUnavailable:      {CodeConfigUnavailable, http.StatusServiceUnavailable, "Configuration is currently unavailable."},
	CodeInvalidConfig:          {CodeInvalidConfig, http.StatusBadRequest, "The configuration value is not valid."},
	CodeEvalBusy:               {CodeEvalBusy, http.StatusConflict, "An evaluation run is already in progress."},
	CodeEvalError:              {CodeEvalError, http.StatusInternalServerError, "The evaluation could not be completed."},
	CodeEvalNotFound:           {CodeEvalNotFound, http.StatusNotFound, "The requested evaluation was not found."},
	CodeEvalsUnavailable:       {CodeEvalsUnavailable, http.StatusServiceUnavailable, "Evaluations are currently unavailable."},
	CodeInvalidAnswer:          {CodeInvalidAnswer, http.StatusBadRequest, "An answer is required."},
	CodeInvalidArtifactPath:    {CodeInvalidArtifactPath, http.StatusBadRequest, "The artifact path is not valid."},
	CodeInvalidAttachmentReq:   {CodeInvalidAttachmentReq, http.StatusBadRequest, "One or more attachments are invalid."},
	CodeInvalidLimit:           {CodeInvalidLimit, http.StatusBadRequest, "The requested limit is not valid."},
	CodeInvalidMemory:          {CodeInvalidMemory, http.StatusBadRequest, "A title and details are required."},
	CodeInvalidMemoryPath:      {CodeInvalidMemoryPath, http.StatusBadRequest, "The memory path is not valid."},
	CodeInvalidMultipart:       {CodeInvalidMultipart, http.StatusBadRequest, "The upload must use multipart/form-data."},
	CodeInvalidSessionRequest:  {CodeInvalidSessionRequest, http.StatusBadRequest, "The session request is not valid."},
	CodeLiveUnavailable:        {CodeLiveUnavailable, http.StatusServiceUnavailable, "Live voice mode is currently unavailable."},
	CodeMascotsUnavailable:     {CodeMascotsUnavailable, http.StatusServiceUnavailable, "Mascot settings are currently unavailable."},
	CodeMemoryError:            {CodeMemoryError, http.StatusInternalServerError, "The memory operation could not be completed."},
	CodeMemoryNotFound:         {CodeMemoryNotFound, http.StatusNotFound, "The requested memory item was not found."},
	CodeMemoryUnavailable:      {CodeMemoryUnavailable, http.StatusServiceUnavailable, "Memory is currently unavailable."},
	CodeMetricsQueryFailed:     {CodeMetricsQueryFailed, http.StatusInternalServerError, "Telemetry metrics could not be loaded."},
	CodeMissingAudio:           {CodeMissingAudio, http.StatusBadRequest, "No audio was provided."},
	CodeMissingFile:            {CodeMissingFile, http.StatusBadRequest, "No file was provided."},
	CodeNoActiveTurn:           {CodeNoActiveTurn, http.StatusNotFound, "There is no active request to cancel."},
	CodeNoPendingAuth:          {CodeNoPendingAuth, http.StatusNotFound, "There is no pending verification request."},
	CodeNoRetryableTurn:        {CodeNoRetryableTurn, http.StatusNotFound, "There is no failed request available to retry."},
	CodeOAuthCallbackFailed:    {CodeOAuthCallbackFailed, http.StatusBadGateway, "The Google verification callback could not be completed."},
	CodeRetryFailed:            {CodeRetryFailed, http.StatusInternalServerError, "The request could not be retried right now."},
	CodeRetryUnavailable:       {CodeRetryUnavailable, http.StatusNotImplemented, "Retrying failed steps is not available."},
	CodeSessionError:           {CodeSessionError, http.StatusInternalServerError, "The session operation could not be completed."},
	CodeSessionNotFound:        {CodeSessionNotFound, http.StatusNotFound, "The requested session was not found."},
	CodeSessionsUnavailable:    {CodeSessionsUnavailable, http.StatusServiceUnavailable, "Session management is currently unavailable."},
	CodeSkillsError:            {CodeSkillsError, http.StatusInternalServerError, "The skills catalog could not be loaded."},
	CodeSTTDisabled:            {CodeSTTDisabled, http.StatusServiceUnavailable, "Speech-to-text is disabled."},
	CodeSTTUnavailable:         {CodeSTTUnavailable, http.StatusServiceUnavailable, "Speech-to-text is currently unavailable."},
	CodeTelegramNotConfigured:  {CodeTelegramNotConfigured, http.StatusServiceUnavailable, "Telegram sharing is not configured."},
	CodeTranscriptionFailed:    {CodeTranscriptionFailed, http.StatusInternalServerError, "The audio could not be transcribed."},
	CodeWebsocketDisabled:      {CodeWebsocketDisabled, http.StatusNotFound, "The WebSocket transport is disabled."},
}

// DefinitionFor returns the catalog entry for code, falling back to a generic
// internal-error definition when the code is unknown.
func DefinitionFor(code Code) Definition {
	if def, ok := catalog[code]; ok {
		return def
	}
	return Definition{Code: code, HTTPStatus: http.StatusInternalServerError, UserMessage: catalog[CodeInternal].UserMessage}
}

// UserMessage returns the safe, user-facing message for a code.
func UserMessage(code Code) string {
	return DefinitionFor(code).UserMessage
}

// HTTPStatus returns the HTTP status associated with a code.
func HTTPStatus(code Code) int {
	return DefinitionFor(code).HTTPStatus
}

// HTTPStatusUserMessage returns the default safe message for an HTTP status.
func HTTPStatusUserMessage(status int) string {
	switch status {
	case http.StatusBadRequest:
		return catalog[CodeInvalidRequest].UserMessage
	case http.StatusUnauthorized:
		return catalog[CodeUnauthorized].UserMessage
	case http.StatusForbidden:
		return catalog[CodeOriginForbidden].UserMessage
	case http.StatusNotFound:
		return catalog[CodeNotFound].UserMessage
	case http.StatusConflict:
		return "The request conflicts with the current state."
	case http.StatusRequestEntityTooLarge:
		return catalog[CodePayloadTooLarge].UserMessage
	case http.StatusTooManyRequests:
		return catalog[CodeProviderRateLimit].UserMessage
	case http.StatusServiceUnavailable:
		return "The service is temporarily unavailable. Please try again shortly."
	case http.StatusGatewayTimeout:
		return catalog[CodeProviderTimeout].UserMessage
	case http.StatusBadGateway:
		return catalog[CodeProviderError].UserMessage
	default:
		return catalog[CodeInternal].UserMessage
	}
}

// DefaultCodeForStatus maps an HTTP error status to a stable generic code.
func DefaultCodeForStatus(status int) Code {
	switch status {
	case http.StatusBadRequest:
		return CodeInvalidRequest
	case http.StatusUnauthorized:
		return CodeUnauthorized
	case http.StatusForbidden:
		return CodeOriginForbidden
	case http.StatusNotFound:
		return CodeNotFound
	case http.StatusMethodNotAllowed:
		return CodeMethodNotAllowed
	case http.StatusRequestEntityTooLarge:
		return CodePayloadTooLarge
	case http.StatusServiceUnavailable:
		return CodeInternal
	default:
		if status >= 500 {
			return CodeInternal
		}
		return CodeInvalidRequest
	}
}

// Coded is implemented by errors that carry a stable error code.
type Coded interface {
	ErrorCode() Code
}

// CodeOf extracts a stable error code from err, or returns CodeInternal.
func CodeOf(err error) Code {
	if err == nil {
		return ""
	}
	var coded Coded
	if errors.As(err, &coded) {
		if code := coded.ErrorCode(); code != "" {
			return code
		}
	}
	var withCode interface{ ErrorCode() string }
	if errors.As(err, &withCode) {
		if code := strings.TrimSpace(withCode.ErrorCode()); code != "" {
			return Code(code)
		}
	}
	return CodeInternal
}

// Error carries both an internal diagnostic detail and a safe user-facing message.
type Error struct {
	Code    Code
	Message string
	Detail  string
	Cause   error
}

func (e *Error) Error() string {
	if e == nil {
		return ""
	}
	parts := []string{}
	if e.Code != "" {
		parts = append(parts, string(e.Code))
	}
	if e.Detail != "" {
		parts = append(parts, e.Detail)
	} else if e.Message != "" {
		parts = append(parts, e.Message)
	}
	if e.Cause != nil {
		parts = append(parts, e.Cause.Error())
	}
	return strings.Join(parts, ": ")
}

// ErrorCode implements Coded.
func (e *Error) ErrorCode() Code {
	if e == nil {
		return CodeInternal
	}
	if e.Code == "" {
		return CodeInternal
	}
	return e.Code
}

// Unwrap exposes the wrapped cause for errors.Is/errors.As.
func (e *Error) Unwrap() error {
	if e == nil {
		return nil
	}
	return e.Cause
}

// UserMessage returns the safe message clients may display.
func (e *Error) UserMessage() string {
	if e == nil {
		return UserMessage(CodeInternal)
	}
	if strings.TrimSpace(e.Message) != "" {
		return e.Message
	}
	return UserMessage(e.ErrorCode())
}

// New constructs a coded error with a safe default message.
func New(code Code, detail string) *Error {
	return &Error{Code: code, Message: UserMessage(code), Detail: detail}
}

// Wrap wraps cause with code while preserving the default safe message.
func Wrap(code Code, cause error) *Error {
	detail := ""
	if cause != nil {
		detail = cause.Error()
	}
	return &Error{Code: code, Message: UserMessage(code), Detail: detail, Cause: cause}
}

// ClassifyMessage maps raw provider/tool/planning error text to a stable code.
func ClassifyMessage(raw string) Code {
	lower := strings.ToLower(strings.TrimSpace(raw))
	switch {
	case lower == "":
		return CodeTurnFailed
	case strings.Contains(lower, "declined by user") || strings.Contains(lower, "rejected by user"):
		return CodeUserDeclined
	case strings.Contains(lower, "cancelled") || strings.Contains(lower, "canceled"):
		return CodeTurnCancelled
	case strings.Contains(lower, "429") || strings.Contains(lower, "resource_exhausted") || strings.Contains(lower, "rate limit") || strings.Contains(lower, "quota"):
		return CodeProviderRateLimit
	case strings.Contains(lower, "timed out waiting for tool result") || strings.Contains(lower, "tool result timeout") || strings.Contains(lower, "tool execution timed out"):
		return CodeToolTimeout
	case strings.Contains(lower, "exceeded bridge frame limit") || strings.Contains(lower, "tool result too large"):
		return CodeToolResultTooLarge
	case strings.Contains(lower, "timeout") || strings.Contains(lower, "timed out") || strings.Contains(lower, "deadline exceeded"):
		return CodeProviderTimeout
	case strings.Contains(lower, "503") || strings.Contains(lower, "unavailable") || strings.Contains(lower, "overloaded"):
		return CodeProviderUnavailable
	case strings.Contains(lower, "401") || strings.Contains(lower, "403") || strings.Contains(lower, "api key") || strings.Contains(lower, "unauthorized") || strings.Contains(lower, "permission denied"):
		return CodeProviderAuth
	case strings.Contains(lower, "model") && (strings.Contains(lower, "invalid") || strings.Contains(lower, "not found") || strings.Contains(lower, "unsupported")):
		return CodeModelConfig
	case strings.Contains(lower, "planning") || strings.Contains(lower, "manager") || strings.Contains(lower, "planner") || strings.Contains(lower, "plan"):
		return CodePlanningFailed
	case strings.Contains(lower, "gemini") || strings.Contains(lower, "openai") || strings.Contains(lower, "anthropic") || strings.Contains(lower, "ollama") || strings.Contains(lower, "opencode") || strings.Contains(lower, "provider") || strings.Contains(lower, "streaming error") || strings.Contains(lower, "invalid_argument") || strings.Contains(lower, "400"):
		return CodeProviderError
	case strings.Contains(lower, "tool") || strings.Contains(lower, "subtask"):
		return CodeSubtaskFailed
	default:
		return CodeTurnFailed
	}
}
