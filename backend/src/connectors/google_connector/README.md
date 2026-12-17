# Google Connector — `src/connectors/google_connector/`

All complex Google Workspace code lives here. The tool layer
(`src/tools/workspace/`) contains only thin references: tool name, JSON
schema, risk/capability metadata, argument parsing, and result formatting.
Tools call connector operations; nothing in this package imports `src/tools`.

Construction is wired in `src/bootstrap/` (`tools/dispatcher`, gateway Gmail
watcher, `bootstrap/workspacesync`, Telegram auth handlers).

## Layout

- Connector root (`google_connector/`): shared core client only — `google_client.go`, `google_accounts.go`, `auth_notifications.go`, `secret_crypto.go`.
- One sub-package per service, each exposing `New(client) *Service` (Classroom also takes the Drive service): `gmail/`, `calendar/`, `tasks/`, `drive/`, `classroom/`, `auth/`.
- `internal/shared/`: generic helpers shared across services (JSON decoding, page limits, local paths, atomic writes, byte formatting, MIME detection, vault download index). Only importable within this connector tree.

## Shared core (all services)

| File | Responsibility |
|---|---|
| `google_client.go` | `GoogleClient`: OAuth token load/refresh, authorized HTTP requests, API base URLs (`SetAPIBaseURLs`), storage dirs |
| `google_accounts.go` | Account discovery: which Google accounts are connected (token files, aliases) |
| `secret_crypto.go` | Fernet encrypt/decrypt helpers for token material |
| `auth_notifications.go` | Session auth-handler registry (`RegisterSessionAuthHandler`, `NotifyAuthRequired/Success/Failed`, `GetPendingAuth`, `ForwardOAuthCallback`) |
| `auth/auth_login.go` | OAuth login flow: `Login()` — verify existing token or run `scripts/auth_google.py` and capture the authorization link |
| `internal/shared/transfer_helpers.go` | Shared helpers: JSON response decoding, local-path expansion, atomic writes, byte formatting (exported as `shared.*`) |
| `internal/shared/download_index.go` | Records downloaded files in the memory vault index (`shared.RecordDownloadedFileInVault`) |

## Gmail — `gmail/`

| Tool (`src/tools/workspace/`) | Connector operation | File |
|---|---|---|
| `gmail_list` | `ListGmailMessages` | `gmail/gmail_messages.go` |
| `gmail_read` | `ReadGmailMessage` | `gmail/gmail_read_message.go` |
| `gmail_check_unread` | `CheckUnreadGmailMessages` | `gmail/gmail_compose.go` |
| `gmail_send` | `SendGmailMessage` | `gmail/gmail_compose.go` |
| `gmail_reply` | `ReplyToGmailMessage` | `gmail/gmail_compose.go` |
| `gmail_send_draft` | `CreateGmailDraft` | `gmail/gmail_draft.go` |
| `gmail_download_attachment` | `DownloadGmailAttachments` | `gmail/gmail_attachments.go` |
| `gmail_labels_list` | `ListGmailLabels` | `gmail/gmail_labels.go` |
| `gmail_label_create` | `CreateGmailLabel` | `gmail/gmail_labels.go` |
| `gmail_label_edit` | `EditGmailLabel` | `gmail/gmail_labels.go` |
| `gmail_label_delete` | `DeleteGmailLabel` | `gmail/gmail_labels.go` |
| `gmail_message_labels` | `ModifyGmailMessageLabels` | `gmail/gmail_message_labels.go` |

## Calendar — `calendar/`

| Tool | Connector operation | File |
|---|---|---|
| `calendar_list` | `ListCalendarEvents` | `calendar/calendar_events_list.go` |
| `calendar_create_event` | `CreateCalendarEvent` | `calendar/calendar_manage.go` |
| `calendar_edit_event` | `EditCalendarEvent` | `calendar/calendar_manage.go` |
| `calendar_delete_event` | `DeleteCalendarEvent` | `calendar/calendar_manage.go` |
| `calendar_list_colors` | `ListCalendarColors` | `calendar/calendar_colors.go` |
| `calendar_set_event_color` | `SetCalendarEventColor` | `calendar/calendar_colors.go` |

## Tasks — `tasks/tasks_service.go`

| Tool | Connector operation |
|---|---|
| `tasks_list` | `ListGoogleTasks` |
| `tasks_create` | `CreateGoogleTask` |

## Drive — `drive/`

| Tool | Connector operation | File |
|---|---|---|
| `drive_list` | `ListDriveFiles` | `drive/drive_files.go` |
| `drive_create_folder` | `CreateDriveFolder` | `drive/drive_files.go` |
| `drive_delete` | `DeleteDriveFile` | `drive/drive_files.go` |
| `drive_get_about` | `GetDriveAbout` | `drive/drive_files.go` |
| `drive_download` | `DownloadDriveFile` (incl. Google Docs export) | `drive/drive_transfer.go` |
| `drive_upload` | `UploadDriveFile` (resumable upload) | `drive/drive_transfer.go` |

## Classroom — `classroom/`

| Tool | Connector operation | File |
|---|---|---|
| `classroom_list_courses` | `ListClassroomCourses` | `classroom/classroom_courses.go` |
| `classroom_list_assignments` | `ListClassroomAssignments` | `classroom/classroom_courses.go` |
| `classroom_get_assignment` | `GetClassroomAssignment` | `classroom/classroom_courses.go` |
| `classroom_list_announcements` | `ListClassroomAnnouncements` | `classroom/classroom_courses.go` |
| `classroom_list_posts` | `ListClassroomPosts` (unified feed) | `classroom/classroom_posts.go` |
| `classroom_download_materials` | `DownloadClassroomMaterials` | `classroom/classroom_transfer.go` |
| `classroom_submit_assignment` | `SubmitClassroomAssignment` | `classroom/classroom_transfer.go` |

## Auth

| Tool | Connector operation | File |
|---|---|---|
| `google_auth_login` | `Login` | `auth/auth_login.go` |

## Boundary rules

- **Connector = HOW to talk to Google**: OAuth, HTTP, pagination, MIME
  parsing, chunked/resumable transfers. Returns domain data
  (`GmailMessageItem`, `CalendarEventItem`, `DriveFileItem`, …) or errors.
  Must never import `src/tools`, `src/gateway`, or `src/adapters`.
- **Tools = WHAT the assistant may do**: `ToolMetadata` (name, schema,
  risk, required capability) and `ToolResult` formatting. Tools receive a
  `*googleconnector.GoogleClient` by injection from `bootstrap`.
- Adding a Google operation: implement the domain method on the service
  in its sub-package folder here, then add a thin tool in
  `src/tools/workspace/` and register it in `src/tools/dispatcher/dispatcher.go`.
