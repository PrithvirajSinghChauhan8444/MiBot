"""Tool definitions for ProductivityAgent."""

from typing import List

from src.agents.contracts import ToolDefinition
from src.agents.log_tools import LOG_TOOLS
from src.agents.scheduler_tools import NOTIFY_AND_SCHEDULER_TOOLS
from src.agents.signal_tools import SIGNAL_TOOLS
from src.memory.tools.tool_definitions import CONSULT_MEMORY_TOOL

PRODUCTIVITY_TOOLS: List[ToolDefinition] = [
    # Authentication & Account Tools
    ToolDefinition(
        name="google_auth_login",
        category="workspace",
        description="Checks whether the Google Workspace account is already verified and, if not (or if force_verify is true), initiates the OAuth flow and prints the direct authorization link.",
        risk="LOW",
        prompt_usage_tip="Call this when Google credentials/tokens are missing or expired, or when the user asks to log in / connect their Google account. Checks if the account is already verified first unless force_verify=true.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "port": {"type": "integer", "description": "Local callback port (default: 9915)", "default": 9915},
                "force_verify": {"type": "boolean", "description": "If true, bypasses the existing-account verification check and forces a fresh OAuth login flow (default: false)", "default": False},
            },
        },
    ),

    # Gmail Tools
    ToolDefinition(
        name="gmail_list",
        category="workspace",
        description="Lists recent emails matching query via Google Workspace OAuth client.",
        risk="LOW",
        prompt_usage_tip="Use to check incoming mail, search for notifications, or locate message IDs for gmail_read.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "query": {"type": "string", "description": "Gmail query (e.g. 'is:unread', default: 'in:inbox')", "default": "in:inbox"},
                "limit": {"type": "integer", "description": "Maximum emails to retrieve (default: 10)", "default": 10},
            },
        },
    ),
    ToolDefinition(
        name="gmail_read",
        category="workspace",
        description="Reads full email headers, decoded body content, and attachment metadata for a specific message ID.",
        risk="LOW",
        prompt_usage_tip="Use after obtaining message IDs from gmail_list to review full email content and locate attachment_id values for gmail_download_attachment.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "message_id": {"type": "string", "description": "Gmail message ID returned from gmail_list"},
            },
            "required": ["message_id"],
        },
    ),
    ToolDefinition(
        name="gmail_download_attachment",
        category="workspace",
        description="Downloads one or all file attachments from a Gmail message to local disk.",
        risk="MEDIUM",
        prompt_usage_tip="Use after gmail_read reveals attachments on a message to save them locally.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails)."},
                "message_id": {"type": "string", "description": "Gmail message ID containing the attachment(s)"},
                "attachment_id": {"type": "string", "description": "Optional specific attachment ID from gmail_read"},
                "filename": {"type": "string", "description": "Optional attachment filename filter"},
                "download_all": {"type": "boolean", "description": "If true (or when no attachment_id/filename is given), downloads all attachments from the message", "default": False},
                "destination_path": {"type": "string", "description": "Local file path (for single attachment) or directory path (default: ~/Downloads/Gmail/<message_id>/)"},
            },
            "required": ["message_id"],
        },
    ),
    ToolDefinition(
        name="gmail_check_unread",
        category="workspace",
        description="Fetches count and headers of unread emails across inbox.",
        risk="LOW",
        prompt_usage_tip="Use during briefings or status checks to triage incoming emails quickly.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "limit": {"type": "integer", "description": "Maximum unread emails to retrieve (default: 5)", "default": 5},
            },
        },
    ),
    ToolDefinition(
        name="gmail_send_draft",
        category="workspace",
        description="Creates a new email draft in Gmail (plain text or structured HTML via html_body, with optional Cc/Bcc/Reply-To and file attachments) without sending it immediately.",
        risk="MEDIUM",
        prompt_usage_tip="Use to prepare email communications (including structured HTML emails via html_body with tables/headings/lists and optional local file attachments). Drafts allow user review before dispatch.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "to": {"type": "string", "description": "Recipient email address (comma-separated for multiple)"},
                "cc": {"type": "string", "description": "Optional CC recipient email address(es)"},
                "bcc": {"type": "string", "description": "Optional BCC recipient email address(es)"},
                "reply_to": {"type": "string", "description": "Optional Reply-To email address"},
                "subject": {"type": "string", "description": "Email subject line"},
                "body": {"type": "string", "description": "Plain-text email message body (also used as fallback when html_body is provided)"},
                "html_body": {"type": "string", "description": "Optional structured HTML email body (headings, tables, bullet lists, callouts, links). Sent as multipart/alternative alongside plain text."},
                "attachments": {"type": "array", "items": {"type": "string"}, "description": "Optional list of local file paths to attach to the draft"},
            },
            "required": ["to", "subject"],
        },
    ),
    ToolDefinition(
        name="gmail_reply",
        category="workspace",
        description="Replies directly to an existing email thread (plain text or structured HTML via html_body, with optional Cc/Bcc and file attachments), preserving conversation headers and thread ID.",
        risk="MEDIUM",
        prompt_usage_tip="Use to reply to a specific email thread. Prefer drafting first unless direct reply is explicitly instructed.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "message_id": {"type": "string", "description": "Original Gmail message ID to reply to"},
                "cc": {"type": "string", "description": "Optional CC recipient email address(es)"},
                "bcc": {"type": "string", "description": "Optional BCC recipient email address(es)"},
                "body": {"type": "string", "description": "Plain-text reply body content (or fallback when html_body is provided)"},
                "html_body": {"type": "string", "description": "Optional structured HTML reply body"},
                "attachments": {"type": "array", "items": {"type": "string"}, "description": "Optional list of local file paths to attach"},
            },
            "required": ["message_id"],
        },
    ),
    ToolDefinition(
        name="gmail_send",
        category="workspace",
        description="Dispatches an email directly to a recipient (plain text or structured HTML via html_body, with optional Cc/Bcc/Reply-To and file attachments). High risk operation.",
        risk="HIGH",
        prompt_usage_tip="Use only when the user explicitly instructs immediate email sending without a draft.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "to": {"type": "string", "description": "Recipient email address (comma-separated for multiple)"},
                "cc": {"type": "string", "description": "Optional CC recipient email address(es)"},
                "bcc": {"type": "string", "description": "Optional BCC recipient email address(es)"},
                "reply_to": {"type": "string", "description": "Optional Reply-To email address"},
                "subject": {"type": "string", "description": "Email subject line"},
                "body": {"type": "string", "description": "Plain-text email body content (or fallback when html_body is provided)"},
                "html_body": {"type": "string", "description": "Optional structured HTML email body (headings, tables, bullet lists, callouts, links)"},
                "attachments": {"type": "array", "items": {"type": "string"}, "description": "Optional list of local file paths to attach"},
            },
            "required": ["to", "subject"],
        },
    ),
    ToolDefinition(
        name="gmail_labels_list",
        category="workspace",
        description="Lists all Gmail labels/tags (system and user-created) or fetches detailed counts and settings for a specific label.",
        risk="LOW",
        prompt_usage_tip="Use to discover existing Gmail tags/labels, inspect unread counts for a tag, or obtain label IDs before editing/deleting/applying tags.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails)."},
                "label_id": {"type": "string", "description": "Optional specific label ID to inspect (includes message/thread counts)"},
                "label_name": {"type": "string", "description": "Optional label name to inspect (resolved to label_id automatically)"},
            },
        },
    ),
    ToolDefinition(
        name="gmail_label_create",
        category="workspace",
        description="Creates a new user label/tag in Gmail with optional visibility and color settings.",
        risk="MEDIUM",
        prompt_usage_tip="Use to create a new Gmail tag/label before applying it to emails.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails)."},
                "name": {"type": "string", "description": "Display name of the new label/tag (supports nested paths like 'Projects/Alpha')"},
                "label_list_visibility": {"type": "string", "enum": ["labelShow", "labelShowIfUnread", "labelHide"], "description": "Visibility in Gmail label list"},
                "message_list_visibility": {"type": "string", "enum": ["show", "hide"], "description": "Visibility in Gmail message list"},
                "background_color": {"type": "string", "description": "Optional hex background color from Gmail palette (must pair with text_color)"},
                "text_color": {"type": "string", "description": "Optional hex text color from Gmail palette (must pair with background_color)"},
            },
            "required": ["name"],
        },
    ),
    ToolDefinition(
        name="gmail_label_edit",
        category="workspace",
        description="Edits an existing Gmail label/tag's name, visibility, or colors.",
        risk="MEDIUM",
        prompt_usage_tip="Use to rename a Gmail tag or change its visibility or color.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails)."},
                "label_id": {"type": "string", "description": "ID of the label to edit"},
                "label_name": {"type": "string", "description": "Current name of the label to edit (used if label_id is omitted)"},
                "name": {"type": "string", "description": "New display name for the label"},
                "label_list_visibility": {"type": "string", "enum": ["labelShow", "labelShowIfUnread", "labelHide"]},
                "message_list_visibility": {"type": "string", "enum": ["show", "hide"]},
                "background_color": {"type": "string", "description": "New hex background color (must pair with text_color)"},
                "text_color": {"type": "string", "description": "New hex text color (must pair with background_color)"},
            },
        },
    ),
    ToolDefinition(
        name="gmail_label_delete",
        category="workspace",
        description="Deletes a user-created Gmail label/tag (emails with the label are kept, only the tag is removed).",
        risk="HIGH",
        prompt_usage_tip="Use only when explicitly asked to delete a user-created Gmail tag. System labels cannot be deleted.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails)."},
                "label_id": {"type": "string", "description": "ID of the user label to delete"},
                "label_name": {"type": "string", "description": "Name of the user label to delete (used if label_id is omitted)"},
            },
        },
    ),
    ToolDefinition(
        name="gmail_message_labels",
        category="workspace",
        description="Adds or removes Gmail labels/tags (including INBOX, UNREAD, STARRED, IMPORTANT, TRASH, or custom user labels) on one or more messages or an entire thread.",
        risk="MEDIUM",
        prompt_usage_tip="Use to tag/untag, star/unstar, mark read/unread, or archive (remove 'INBOX') emails or threads. Accepts either label IDs or human-readable label names.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails)."},
                "message_id": {"type": "string", "description": "Single Gmail message ID to modify"},
                "message_ids": {"type": "array", "items": {"type": "string"}, "description": "Multiple Gmail message IDs to batch-modify"},
                "thread_id": {"type": "string", "description": "Gmail thread ID to modify (cannot be combined with message_id/message_ids)"},
                "add_labels": {"type": "array", "items": {"type": "string"}, "description": "Label IDs or label names to add (e.g. ['Work', 'STARRED'])"},
                "remove_labels": {"type": "array", "items": {"type": "string"}, "description": "Label IDs or label names to remove (e.g. ['UNREAD', 'INBOX'])"},
            },
        },
    ),

    # Calendar Tools
    ToolDefinition(
        name="calendar_list",
        category="workspace",
        description="Lists scheduled Google Calendar events within a specified time window.",
        risk="LOW",
        prompt_usage_tip="Use to check schedules, meetings, and upcoming deadlines.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "time_min": {"type": "string", "description": "RFC3339 timestamp start filter (default: start of today)"},
                "time_max": {"type": "string", "description": "RFC3339 timestamp end filter (default: 7 days ahead)"},
                "limit": {"type": "integer", "description": "Maximum events to return (default: 10)", "default": 10},
            },
        },
    ),
    ToolDefinition(
        name="calendar_create_event",
        category="workspace",
        description="Creates a new event on Google Calendar with start time, duration, and notes.",
        risk="MEDIUM",
        prompt_usage_tip="Use to schedule meetings, appointments, or deadlines. Verify conflicts with calendar_list first.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "summary": {"type": "string", "description": "Title or summary of the event"},
                "start_time": {"type": "string", "description": "ISO/RFC3339 start timestamp (e.g. '2026-11-14T10:00:00Z')"},
                "duration_hours": {"type": "number", "description": "Duration in hours (default: 1.0)", "default": 1.0},
                "description": {"type": "string", "description": "Optional notes or meeting agenda"},
                "color": {"type": "string", "description": "Optional color name (blue, green, orange, red, purple)"},
            },
            "required": ["summary", "start_time"],
        },
    ),
    ToolDefinition(
        name="calendar_edit_event",
        category="workspace",
        description="Edits an existing event on Google Calendar by event ID.",
        risk="MEDIUM",
        prompt_usage_tip="Use to reschedule or modify meeting title, time, or description.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "event_id": {"type": "string", "description": "Google Calendar event ID to modify"},
                "summary": {"type": "string", "description": "Updated event summary/title"},
                "start_time": {"type": "string", "description": "Updated start timestamp"},
                "duration_hours": {"type": "number", "description": "Updated duration in hours"},
                "description": {"type": "string", "description": "Updated notes or agenda"},
                "color": {"type": "string", "description": "Updated color name"},
            },
            "required": ["event_id"],
        },
    ),
    ToolDefinition(
        name="calendar_delete_event",
        category="workspace",
        description="Permanently deletes an event from Google Calendar by event ID.",
        risk="HIGH",
        prompt_usage_tip="Use when meetings or calendar reminders are cancelled.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "event_id": {"type": "string", "description": "Google Calendar event ID to delete"},
            },
            "required": ["event_id"],
        },
    ),
    ToolDefinition(
        name="calendar_list_colors",
        category="workspace",
        description="Lists available Google Calendar event colors, their color IDs (1-11), friendly names, and hex codes.",
        risk="LOW",
        prompt_usage_tip="Use to inspect valid Google Calendar event color names and IDs before calling calendar_set_event_color.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails)."},
            },
        },
    ),
    ToolDefinition(
        name="calendar_set_event_color",
        category="workspace",
        description="Changes or clears the color of one or more Google Calendar events without modifying other event details.",
        risk="MEDIUM",
        prompt_usage_tip="Use to color-code one or more calendar events (e.g. mark deadlines red or study blocks blue) after obtaining event IDs from calendar_list.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails)."},
                "calendar_id": {"type": "string", "description": "Calendar ID (default: 'primary')"},
                "event_id": {"type": "string", "description": "Single Google Calendar event ID to recolor"},
                "event_ids": {"type": "array", "items": {"type": "string"}, "description": "Multiple Google Calendar event IDs to recolor in one call"},
                "color": {"type": "string", "description": "Color name ('blue', 'green', 'purple', 'red', 'yellow', 'orange', 'turquoise', 'gray', 'bold_blue', 'bold_green', 'bold_red', or Google names like 'tomato', 'peacock'), color ID ('1'-'11'), or 'default'/'clear' to reset"},
            },
            "required": ["color"],
        },
    ),

    # Google Tasks Tools
    ToolDefinition(
        name="tasks_list",
        category="workspace",
        description="Lists pending items from the user's Google Tasks.",
        risk="LOW",
        prompt_usage_tip="Use to inspect pending to-do items and reminders.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "task_list_id": {"type": "string", "description": "Optional task list ID (defaults to '@default')"},
                "limit": {"type": "integer", "description": "Maximum tasks to return (default: 10)", "default": 10},
            },
        },
    ),
    ToolDefinition(
        name="tasks_create",
        category="workspace",
        description="Creates a new to-do task item in Google Tasks.",
        risk="MEDIUM",
        prompt_usage_tip="Use to record action items, reminders, and homework assignments.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "task_list_id": {"type": "string", "description": "Optional task list ID (defaults to '@default')"},
                "title": {"type": "string", "description": "Title of the task to add"},
                "notes": {"type": "string", "description": "Optional notes or details"},
                "due": {"type": "string", "description": "Optional RFC3339 due timestamp"},
            },
            "required": ["title"],
        },
    ),
    ToolDefinition(
        name="tasks_update",
        category="workspace",
        description="Updates an existing Google Task: mark it complete or reopen it, change its title, notes, or due date.",
        risk="MEDIUM",
        prompt_usage_tip="Use after tasks_list to mark a Google Task done/reopened or to edit its title, notes, or due date.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "task_list_id": {"type": "string", "description": "Optional task list ID (defaults to '@default')"},
                "task_id": {"type": "string", "description": "ID of the task to update (from tasks_list)"},
                "completed": {"type": "boolean", "description": "true marks the task done, false reopens it"},
                "title": {"type": "string", "description": "New task title"},
                "notes": {"type": "string", "description": "New task notes"},
                "due": {"type": "string", "description": "New RFC3339 due timestamp"},
            },
            "required": ["task_id"],
        },
    ),
    ToolDefinition(
        name="tasks_delete",
        category="workspace",
        description="Permanently deletes a task from Google Tasks by task ID.",
        risk="HIGH",
        prompt_usage_tip="Use only when explicitly asked to delete a Google Task after locating its task_id with tasks_list.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "task_list_id": {"type": "string", "description": "Optional task list ID (defaults to '@default')"},
                "task_id": {"type": "string", "description": "ID of the task to delete (from tasks_list)"},
            },
            "required": ["task_id"],
        },
    ),

    # Google Drive Tools
    ToolDefinition(
        name="drive_list",
        category="workspace",
        description="Lists or searches files and folders on Google Drive.",
        risk="LOW",
        prompt_usage_tip="Use to browse Google Drive folders, locate file IDs for download/deletion, or find folder IDs for upload.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the Google account."},
                "query": {"type": "string", "description": "Optional Drive search query (e.g. \"name contains 'report'\")"},
                "folder_id": {"type": "string", "description": "Optional parent folder ID"},
                "limit": {"type": "integer", "description": "Maximum files to return (default: 20)", "default": 20},
            },
        },
    ),
    ToolDefinition(
        name="drive_download",
        category="workspace",
        description="Downloads a file from Google Drive to disk, automatically exporting Google Docs/Sheets/Slides.",
        risk="MEDIUM",
        prompt_usage_tip="Use after finding a file_id with drive_list to save a file locally.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the Google account."},
                "file_id": {"type": "string", "description": "Google Drive file ID to download"},
                "local_destination_path": {"type": "string", "description": "Local file or directory path (default: ~/Downloads/Drive/)"},
                "export_format": {"type": "string", "description": "Optional export format for Google Docs/Sheets/Slides: pdf, docx, xlsx, pptx, csv, txt, md"},
            },
            "required": ["file_id"],
        },
    ),
    ToolDefinition(
        name="drive_upload",
        category="workspace",
        description="Uploads a local file to Google Drive using resumable upload.",
        risk="MEDIUM",
        prompt_usage_tip="Use to upload a local file to Google Drive, optionally inside a specific folder_id.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the Google account."},
                "local_file_path": {"type": "string", "description": "Local path of the file to upload"},
                "folder_id": {"type": "string", "description": "Optional target Google Drive parent folder ID"},
                "new_name": {"type": "string", "description": "Optional filename to assign in Google Drive"},
                "mime_type": {"type": "string", "description": "Optional MIME type override"},
            },
            "required": ["local_file_path"],
        },
    ),
    ToolDefinition(
        name="drive_create_folder",
        category="workspace",
        description="Creates a new folder on Google Drive, optionally inside a parent folder.",
        risk="MEDIUM",
        prompt_usage_tip="Use before drive_upload when organizing uploaded files into a new Drive folder.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the Google account."},
                "folder_name": {"type": "string", "description": "Name of the folder to create"},
                "parent_folder_id": {"type": "string", "description": "Optional parent folder ID"},
            },
            "required": ["folder_name"],
        },
    ),
    ToolDefinition(
        name="drive_delete",
        category="workspace",
        description="Moves a Google Drive file or folder to Trash (default) or permanently deletes it.",
        risk="HIGH",
        prompt_usage_tip="Use only when explicitly asked to remove a Drive file. Prefer permanent=false (Trash) unless permanent deletion is required.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the Google account."},
                "file_id": {"type": "string", "description": "Google Drive file or folder ID"},
                "permanent": {"type": "boolean", "description": "If true, permanently deletes instead of trashing (default: false)", "default": False},
            },
            "required": ["file_id"],
        },
    ),
    ToolDefinition(
        name="drive_get_about",
        category="workspace",
        description="Retrieves Google Drive user info and storage quota usage/free space.",
        risk="LOW",
        prompt_usage_tip="Use to check available Google Drive storage quota and authenticated user info.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the Google account."},
            },
        },
    ),

    # Google Classroom Tools
    ToolDefinition(
        name="classroom_list_courses",
        category="workspace",
        description="Lists active Google Classroom courses that the user is enrolled in or teaching.",
        risk="LOW",
        prompt_usage_tip="Use to discover course IDs and names for coursework lookups.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "limit": {"type": "integer", "description": "Maximum courses to retrieve (default: 20)", "default": 20},
            },
        },
    ),
    ToolDefinition(
        name="classroom_list_posts",
        category="workspace",
        description="Lists all posts in a Google Classroom course (announcements, study materials, and assignments) in one unified chronological feed with attached materials. Assignment posts include due_date, has_deadline, submission_state, and submitted.",
        risk="LOW",
        prompt_usage_tip="Primary Classroom lookup tool: fetches announcements, classwork materials, and assignments together so teacher posts and attachments are never missed regardless of category. Pass the returned 'id' as item_id to classroom_download_materials. For assignment posts, skip submitted=true items and do not repeatedly surface undated work (has_deadline=false) unless the user asks.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "course_id": {"type": "string", "description": "Google Classroom course ID"},
                "limit": {"type": "integer", "description": "Maximum total posts to return (default: 20)", "default": 20},
            },
            "required": ["course_id"],
        },
    ),
    ToolDefinition(
        name="classroom_list_assignments",
        category="workspace",
        description="Lists coursework assignments, due dates, point values, submission status (submitted, submission_state), and whether each item has a deadline (has_deadline) for a Google Classroom course.",
        risk="LOW",
        prompt_usage_tip="Use to inspect upcoming homework, projects, and due dates for a course. Skip items with submitted=true (TURNED_IN/RETURNED), and treat has_deadline=false/empty due_date as undated work rather than an urgent deadline.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "course_id": {"type": "string", "description": "Google Classroom course ID"},
                "limit": {"type": "integer", "description": "Maximum assignments to return (default: 20)", "default": 20},
            },
            "required": ["course_id"],
        },
    ),
    ToolDefinition(
        name="classroom_get_assignment",
        category="workspace",
        description="Retrieves complete details, description, due date, points, and submission status for a specific Google Classroom assignment.",
        risk="LOW",
        prompt_usage_tip="Use after obtaining assignment IDs from classroom_list_assignments to inspect complete instructions.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "course_id": {"type": "string", "description": "Google Classroom course ID"},
                "assignment_id": {"type": "string", "description": "Coursework assignment ID"},
            },
            "required": ["course_id", "assignment_id"],
        },
    ),
    ToolDefinition(
        name="classroom_list_announcements",
        category="workspace",
        description="Lists teacher announcements, stream notices, updates, and attached materials for a Google Classroom course.",
        risk="LOW",
        prompt_usage_tip="Use to check instructor announcements, stream posts, and attached Drive files/links (pass announcement_id to classroom_download_materials to download them).",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the connected account from user profile/accounts context (never use placeholder emails). Choose the matching email from the connected accounts in the user profile context."},
                "course_id": {"type": "string", "description": "Google Classroom course ID"},
                "limit": {"type": "integer", "description": "Maximum announcements to retrieve (default: 20)", "default": 20},
            },
            "required": ["course_id"],
        },
    ),
    ToolDefinition(
        name="classroom_download_materials",
        category="workspace",
        description="Downloads attached Drive files and saves reference links for any Google Classroom post (assignment, announcement, or course material).",
        risk="MEDIUM",
        prompt_usage_tip="Use with course_id and item_id (or coursework_id/announcement_id/material_id). Automatically searches across announcements, course materials, and assignments.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the Google account."},
                "course_id": {"type": "string", "description": "Google Classroom course ID"},
                "item_id": {"type": "string", "description": "Unified post/item ID from classroom_list_posts (auto-resolves across announcements, materials, and assignments)"},
                "coursework_id": {"type": "string", "description": "Optional coursework assignment ID (auto-falls back across categories if needed)"},
                "announcement_id": {"type": "string", "description": "Optional announcement ID (auto-falls back across categories if needed)"},
                "material_id": {"type": "string", "description": "Optional CourseWorkMaterial ID (auto-falls back across categories if needed)"},
                "filename": {"type": "string", "description": "Optional filename filter to download only a specific attachment"},
                "file_id": {"type": "string", "description": "Optional Drive file ID filter to download only a specific attachment"},
                "destination_dir": {"type": "string", "description": "Local directory to save downloaded files (default: ~/Downloads/Classroom/<id>/)"},
            },
            "required": ["course_id"],
        },
    ),
    ToolDefinition(
        name="classroom_submit_assignment",
        category="workspace",
        description="Uploads local files to Google Drive, attaches them (or existing Drive IDs/links) to your Google Classroom submission, and optionally turns in the assignment.",
        risk="HIGH",
        prompt_usage_tip="Use ONLY after confirming exact files and assignment with the user. Uploads files to Drive, attaches them, and turns in the submission.",
        parameters={
            "type": "object",
            "properties": {
                "account": {"type": "string", "description": "Complete email address of the Google account."},
                "course_id": {"type": "string", "description": "Google Classroom course ID"},
                "coursework_id": {"type": "string", "description": "Coursework assignment ID"},
                "attachment_file_paths": {"type": "array", "items": {"type": "string"}, "description": "Local file paths to upload to Drive and attach"},
                "drive_file_ids": {"type": "array", "items": {"type": "string"}, "description": "Optional existing Google Drive file IDs to attach"},
                "links": {"type": "array", "items": {"type": "string"}, "description": "Optional external URLs to attach"},
                "turn_in": {"type": "boolean", "description": "Whether to turn in the assignment after attaching (default: true)", "default": True},
            },
            "required": ["course_id", "coursework_id"],
        },
    ),

    # System Time
    ToolDefinition(
        name="sys_get_time",
        category="system",
        description="Returns the current system timestamp in both local time and UTC.",
        risk="LOW",
        prompt_usage_tip="Use to verify today's date, day of week, or current time before scheduling events.",
        parameters={
            "type": "object",
            "properties": {},
        },
    ),
    # Visual Diagrams & Mindmaps (Excalidraw MCP)
    ToolDefinition(
        name="excalidraw__create_diagram",
        category="mcp",
        description="Generates an Excalidraw architecture diagram or mindmap with nodes and edges and saves it to the configured artifacts directory.",
        risk="LOW",
        prompt_usage_tip="Use when user asks to visually map, chart, or diagram a system, concept, or workflow.",
        parameters={
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Filename without extension (e.g. system_architecture)"},
                "title": {"type": "string", "description": "Diagram title header"},
                "nodes": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "id": {"type": "string"},
                            "label": {"type": "string"},
                            "type": {"type": "string", "enum": ["rectangle", "ellipse", "diamond"], "default": "rectangle"},
                            "color": {"type": "string", "enum": ["blue", "green", "orange", "red", "purple", "yellow", "gray"], "default": "blue"},
                        },
                        "required": ["id", "label"],
                    },
                    "description": "List of node boxes/shapes to place on canvas",
                },
                "edges": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "from_id": {"type": "string"},
                            "to_id": {"type": "string"},
                            "label": {"type": "string"},
                        },
                        "required": ["from_id", "to_id"],
                    },
                    "description": "Directed arrows connecting from_id to to_id",
                },
            },
            "required": ["name", "nodes"],
        },
    ),
    ToolDefinition(
        name="excalidraw__create_flowchart",
        category="mcp",
        description="Creates a top-down visual flowchart from sequential steps (start, step, decision, end).",
        risk="LOW",
        prompt_usage_tip="Use to generate visual flowcharts of algorithms, decision flows, or business processes.",
        parameters={
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Filename without extension (e.g. login_flow)"},
                "title": {"type": "string", "description": "Flowchart title header"},
                "steps": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "id": {"type": "string"},
                            "text": {"type": "string"},
                            "type": {"type": "string", "enum": ["start", "step", "decision", "end"], "default": "step"},
                        },
                        "required": ["id", "text"],
                    },
                    "description": "Sequential steps of the process",
                },
            },
            "required": ["name", "steps"],
        },
    ),
    ToolDefinition(
        name="excalidraw__list_diagrams",
        category="mcp",
        description="Lists all saved Excalidraw diagram files in the configured artifacts directory.",
        risk="LOW",
        prompt_usage_tip="Use to check existing diagram files or verify file creation.",
        parameters={"type": "object", "properties": {}},
    ),
    CONSULT_MEMORY_TOOL,
] + NOTIFY_AND_SCHEDULER_TOOLS + SIGNAL_TOOLS + LOG_TOOLS
