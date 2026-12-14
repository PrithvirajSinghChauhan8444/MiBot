package web

import (
	"context"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"strings"

	"assistant/src/gateway"
)

const maxAttachmentUploadBytes int64 = 20 << 20 // 20 MiB

// ErrInvalidAttachmentUpload indicates an invalid or missing upload payload.
var ErrInvalidAttachmentUpload = errors.New("invalid attachment upload")

// AttachmentService persists uploaded chat attachments for turn execution.
type AttachmentService interface {
	SaveAttachment(ctx context.Context, filename, mimeType string, data []byte) (*gateway.MediaAttachment, error)
}

// SetAttachmentService attaches an upload persistence service to the web adapter.
func (a *WebAdapter) SetAttachmentService(svc AttachmentService) {
	a.attachmentSvc = svc
}

func (a *WebAdapter) registerAttachmentRoutes() {
	a.mux.HandleFunc("POST /api/attachments", a.handleUploadAttachments)
}

func (a *WebAdapter) handleUploadAttachments(w http.ResponseWriter, r *http.Request) {
	if a.attachmentSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "attachments_unavailable", "attachment upload service not configured")
		return
	}

	if err := r.ParseMultipartForm(maxAttachmentUploadBytes); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeAPIError(w, http.StatusRequestEntityTooLarge, "attachment_too_large", "uploaded attachment exceeds 20 MiB limit")
			return
		}
		writeAPIError(w, http.StatusBadRequest, "invalid_multipart", "request must be valid multipart/form-data")
		return
	}
	if r.MultipartForm != nil {
		defer func() { _ = r.MultipartForm.RemoveAll() }()
	}

	headers := collectMultipartFiles(r.MultipartForm)
	if len(headers) == 0 {
		writeAPIError(w, http.StatusBadRequest, "missing_file", "at least one file must be provided under 'files' or 'file'")
		return
	}

	saved := make([]gateway.MediaAttachment, 0, len(headers))
	for _, fh := range headers {
		att, err := a.persistMultipartFile(r.Context(), fh)
		if err != nil {
			if errors.Is(err, ErrInvalidAttachmentUpload) {
				writeAPIError(w, http.StatusBadRequest, "invalid_attachment", err.Error())
				return
			}
			writeAPIError(w, http.StatusInternalServerError, "attachment_save_failed", err.Error())
			return
		}
		saved = append(saved, *att)
	}

	writeJSON(w, http.StatusCreated, map[string]interface{}{
		"attachments": saved,
	})
}

func collectMultipartFiles(form *multipart.Form) []*multipart.FileHeader {
	if form == nil || form.File == nil {
		return nil
	}
	var out []*multipart.FileHeader
	out = append(out, form.File["files"]...)
	out = append(out, form.File["file"]...)
	return out
}

func (a *WebAdapter) persistMultipartFile(ctx context.Context, fh *multipart.FileHeader) (*gateway.MediaAttachment, error) {
	if fh == nil || strings.TrimSpace(fh.Filename) == "" {
		return nil, ErrInvalidAttachmentUpload
	}
	if fh.Size > maxAttachmentUploadBytes {
		return nil, ErrInvalidAttachmentUpload
	}

	file, err := fh.Open()
	if err != nil {
		return nil, err
	}
	defer func() { _ = file.Close() }()

	data, err := io.ReadAll(io.LimitReader(file, maxAttachmentUploadBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > maxAttachmentUploadBytes {
		return nil, ErrInvalidAttachmentUpload
	}

	mimeType := strings.TrimSpace(fh.Header.Get("Content-Type"))
	return a.attachmentSvc.SaveAttachment(ctx, fh.Filename, mimeType, data)
}
