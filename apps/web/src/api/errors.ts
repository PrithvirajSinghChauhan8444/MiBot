const ERROR_MESSAGES: Record<string, string> = {
  // Gateway validation errors
  ERR_EMPTY_PROMPT: 'Please enter a prompt before sending.',
  ERR_INVALID_CHANNEL: 'This communication channel is not supported.',
  ERR_INVALID_TRIGGER: 'This execution trigger is not supported.',
  ERR_UNKNOWN_AGENT: 'The selected agent is not available.',
  ERR_INVALID_AGENT_SYNTAX: 'The agent name contains unsupported characters.',
  ERR_INVALID_SESSION_ID: 'The session identifier is invalid.',
  ERR_FIELD_LENGTH_EXCEEDED: 'One of the provided fields is too long.',
  ERR_ILLEGAL_CHARACTERS: 'The request contains unsupported characters.',
  ERR_FORBIDDEN_CAPABILITY: 'This request asks for permissions that are not allowed.',
  ERR_PAYLOAD_TOO_LARGE: 'The request is too large.',
  ERR_INVALID_ATTACHMENT: 'One or more attachments are invalid.',

  // Turn execution / provider errors
  ERR_TURN_FAILED: 'The request could not be completed. Please try again.',
  ERR_TURN_CANCELLED: 'The request was cancelled.',
  ERR_PLANNING_FAILED: "I couldn't build a plan for that request. Please try rephrasing it.",
  ERR_SUBTASK_FAILED: 'One of the steps failed while working on your request.',
  ERR_TOOL_FAILED: 'A tool failed while working on your request.',
  ERR_TOOL_TIMEOUT: 'A tool timed out before returning a result. Please try again.',
  ERR_TOOL_RESULT_TOO_LARGE: 'A tool returned too much data to deliver safely. Please try a narrower request.',
  ERR_PROVIDER_UNAVAILABLE: 'The AI model provider is temporarily unavailable. Please try again shortly.',
  ERR_PROVIDER_AUTH: 'The AI model provider rejected the configured credentials.',
  ERR_PROVIDER_TIMEOUT: 'The AI model provider timed out. Please try again.',
  ERR_PROVIDER_RATE_LIMIT: 'The AI model provider is rate limiting requests. Please wait a moment and try again.',
  ERR_PROVIDER_ERROR: 'The AI model provider returned an error. Please try again.',
  ERR_MODEL_CONFIG: 'The selected AI model is not configured correctly.',
  ERR_USER_DECLINED: 'The action was declined.',

  // Web API generic errors
  invalid_request: 'The request is incomplete or malformed.',
  invalid_json: 'The request body is not valid JSON.',
  method_not_allowed: 'This action is not supported for this endpoint.',
  unauthorized: 'Your session is not authorized. Please sign in again.',
  origin_forbidden: 'This request origin is not allowed.',
  not_found: 'The requested resource was not found.',
  internal_error: 'An unexpected server error occurred. Please try again.',
  http_error: 'An unexpected server error occurred. Please try again.',

  // Web API feature errors
  approval_not_found: 'This approval request is no longer available.',
  artifact_error: 'The artifact could not be processed.',
  artifact_not_editable: 'This artifact cannot be edited.',
  artifact_not_found: 'The requested artifact was not found.',
  artifacts_unavailable: 'Artifacts are currently unavailable.',
  attachment_save_failed: 'The attachment could not be saved.',
  attachments_unavailable: 'Attachment uploads are currently unavailable.',
  attachment_too_large: 'The attachment is larger than the 20 MiB limit.',
  audio_staging_failed: 'The audio upload could not be prepared.',
  audio_too_large: 'The audio upload exceeds the 16 MiB limit.',
  cancel_failed: 'The request could not be cancelled right now.',
  catalog_error: 'The agent catalog could not be loaded.',
  config_error: 'The configuration could not be saved.',
  config_not_found: 'The requested configuration item was not found.',
  config_unavailable: 'Configuration is currently unavailable.',
  invalid_config: 'The configuration value is not valid.',
  eval_busy: 'An evaluation run is already in progress.',
  eval_error: 'The evaluation could not be completed.',
  eval_not_found: 'The requested evaluation was not found.',
  evals_unavailable: 'Evaluations are currently unavailable.',
  invalid_answer: 'An answer is required.',
  invalid_artifact_path: 'The artifact path is not valid.',
  invalid_attachment: 'One or more attachments are invalid.',
  invalid_limit: 'The requested limit is not valid.',
  invalid_memory: 'A title and details are required.',
  invalid_memory_path: 'The memory path is not valid.',
  invalid_multipart: 'The upload must use multipart/form-data.',
  invalid_session_request: 'The session request is not valid.',
  live_unavailable: 'Live voice mode is currently unavailable.',
  mascots_unavailable: 'Mascot settings are currently unavailable.',
  memory_error: 'The memory operation could not be completed.',
  memory_not_found: 'The requested memory item was not found.',
  memory_unavailable: 'Memory is currently unavailable.',
  metrics_query_failed: 'Telemetry metrics could not be loaded.',
  missing_audio: 'No audio was provided.',
  missing_file: 'No file was provided.',
  no_active_turn: 'There is no active request to cancel.',
  no_pending_auth: 'There is no pending verification request.',
  no_retryable_turn: 'There is no failed request available to retry.',
  oauth_callback_failed: 'The Google verification callback could not be completed.',
  retry_failed: 'The request could not be retried right now.',
  retry_unavailable: 'Retrying failed steps is not available.',
  session_error: 'The session operation could not be completed.',
  session_not_found: 'The requested session was not found.',
  sessions_unavailable: 'Session management is currently unavailable.',
  skills_error: 'The skills catalog could not be loaded.',
  stt_disabled: 'Speech-to-text is disabled.',
  stt_unavailable: 'Speech-to-text is currently unavailable.',
  telegram_not_configured: 'Telegram sharing is not configured.',
  telegram_setup_unavailable: 'Telegram MCP setup is currently unavailable.',
  telegram_setup_failed: 'Telegram MCP setup failed. Check git, uv, and network access, then try again.',
  telegram_login_failed: 'Telegram login failed. Check the code or password and try again.',
  telegram_login_expired: 'The Telegram login session expired. Send a new code.',
  transcription_failed: 'The audio could not be transcribed.',
  ws_disabled: 'The WebSocket transport is disabled.',
  config_audit_write_failed: 'The configuration change could not be recorded.',
};

export const GENERIC_ERROR_MESSAGE =
  'An unexpected error occurred. Please try again.';

export function userMessageForCode(
  code?: string | null,
  status?: number
): string {
  const normalizedCode = (code ?? '').trim();
  if (normalizedCode && ERROR_MESSAGES[normalizedCode]) {
    return ERROR_MESSAGES[normalizedCode];
  }
  if (status) {
    if (status === 400) return 'The request is incomplete or malformed.';
    if (status === 401) return ERROR_MESSAGES.unauthorized;
    if (status === 403) return ERROR_MESSAGES.origin_forbidden;
    if (status === 404) return ERROR_MESSAGES.not_found;
    if (status === 409) return 'The request conflicts with the current state.';
    if (status === 413) return ERROR_MESSAGES.ERR_PAYLOAD_TOO_LARGE;
    if (status === 429) return ERROR_MESSAGES.ERR_PROVIDER_RATE_LIMIT;
    if (status === 503) return 'The service is temporarily unavailable. Please try again shortly.';
    if (status === 504) return ERROR_MESSAGES.ERR_PROVIDER_TIMEOUT;
    if (status >= 500) return ERROR_MESSAGES.internal_error;
  }
  return GENERIC_ERROR_MESSAGE;
}

export function defaultCodeForStatus(status: number): string {
  if (status === 400) return 'invalid_request';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'origin_forbidden';
  if (status === 404) return 'not_found';
  if (status === 405) return 'method_not_allowed';
  if (status === 413) return 'ERR_PAYLOAD_TOO_LARGE';
  if (status >= 500) return 'internal_error';
  return 'invalid_request';
}

export function toUserErrorMessage(
  error: unknown,
  fallback: string = GENERIC_ERROR_MESSAGE
): string {
  if (error && typeof error === 'object') {
    const maybeCode = (error as { code?: unknown }).code;
    const maybeStatus = (error as { status?: unknown }).status;
    if (typeof maybeCode === 'string' && maybeCode.trim()) {
      return userMessageForCode(
        maybeCode,
        typeof maybeStatus === 'number' ? maybeStatus : undefined
      );
    }
  }
  if (error instanceof Error && error.message) {
    const message = error.message.trim();
    if (message && !/failed to fetch|networkerror|load failed/i.test(message)) {
      return message;
    }
  }
  return fallback;
}
