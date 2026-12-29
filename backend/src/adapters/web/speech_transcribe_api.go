package web

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"assistant/src/gateway"
	"assistant/src/tools"
)

const maxVoiceAudioUploadBytes int64 = 16 << 20 // 16 MiB

// SetSTTTool injects a configured STT tool without coupling WebAdapter to Layer 3 implementations.
func (a *WebAdapter) SetSTTTool(t tools.Tool) {
	a.sttTool = t
}

// POST /api/speech/transcribe - Transcribes an uploaded audio clip using local faster-whisper
func (a *WebAdapter) handleSpeechTranscribe(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if a.gw == nil && a.sttTool == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "stt_unavailable", "speech transcription is not configured")
		return
	}

	var cfg gateway.SpeechConfig
	var cfgErr error
	if a.gw != nil {
		cfg, cfgErr = a.gw.GetSpeechConfig()
		if cfgErr == nil && !cfg.STTEnabled {
			writeAPIError(w, http.StatusServiceUnavailable, "stt_disabled", "speech-to-text is disabled in config/speech.json")
			return
		}
	}

	if err := r.ParseMultipartForm(maxVoiceAudioUploadBytes); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeAPIError(w, http.StatusRequestEntityTooLarge, "audio_too_large", "uploaded audio exceeds 16 MiB limit")
			return
		}
		writeAPIError(w, http.StatusBadRequest, "invalid_multipart", "request must be valid multipart/form-data")
		return
	}
	if r.MultipartForm != nil {
		defer func() { _ = r.MultipartForm.RemoveAll() }()
	}

	fileHeader := findTranscriptionUpload(r.MultipartForm)
	if fileHeader == nil {
		writeAPIError(w, http.StatusBadRequest, "missing_audio", "audio file must be provided under 'file', 'audio', or 'voice'")
		return
	}
	if fileHeader.Size > maxVoiceAudioUploadBytes {
		writeAPIError(w, http.StatusRequestEntityTooLarge, "audio_too_large", "uploaded audio exceeds 16 MiB limit")
		return
	}

	model := strings.ToLower(strings.TrimSpace(r.FormValue("model")))
	if model == "" && cfgErr == nil {
		model = cfg.STTModel
	}

	tempPath, cleanup, err := persistTempAudioUpload(fileHeader)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "audio_staging_failed", err.Error())
		return
	}
	defer cleanup()

	result, err := a.transcribeStagedAudio(r, tempPath, model)
	if err != nil {
		writeAPIError(w, http.StatusInternalServerError, "transcription_failed", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func findTranscriptionUpload(form *multipart.Form) *multipart.FileHeader {
	if form == nil || form.File == nil {
		return nil
	}
	for _, field := range []string{"file", "audio", "voice"} {
		if headers := form.File[field]; len(headers) > 0 {
			return headers[0]
		}
	}
	for _, headers := range form.File {
		if len(headers) > 0 {
			return headers[0]
		}
	}
	return nil
}

func persistTempAudioUpload(header *multipart.FileHeader) (string, func(), error) {
	ext := strings.ToLower(filepath.Ext(header.Filename))
	switch ext {
	case ".wav", ".mp3", ".ogg", ".webm", ".m4a", ".flac", ".aac":
	default:
		ext = ".wav"
	}
	tmpFile, err := os.CreateTemp("", "me2_voice_upload_*"+ext)
	if err != nil {
		return "", func() {}, fmt.Errorf("failed to allocate temp audio file: %w", err)
	}
	tmpPath := tmpFile.Name()
	cleanup := func() { _ = os.Remove(tmpPath) }

	src, err := header.Open()
	if err != nil {
		_ = tmpFile.Close()
		cleanup()
		return "", func() {}, fmt.Errorf("failed to open uploaded audio: %w", err)
	}
	defer src.Close()

	written, err := io.Copy(tmpFile, io.LimitReader(src, maxVoiceAudioUploadBytes+1))
	closeErr := tmpFile.Close()
	if err != nil {
		cleanup()
		return "", func() {}, fmt.Errorf("failed to save uploaded audio: %w", err)
	}
	if closeErr != nil {
		cleanup()
		return "", func() {}, fmt.Errorf("failed to finalize uploaded audio: %w", closeErr)
	}
	if written > maxVoiceAudioUploadBytes {
		cleanup()
		return "", func() {}, errors.New("uploaded audio exceeds 16 MiB limit")
	}
	return tmpPath, cleanup, nil
}

func (a *WebAdapter) transcribeStagedAudio(r *http.Request, audioPath, model string) (gateway.TranscriptionResult, error) {
	if a.sttTool == nil {
		return a.gw.TranscribeAudioFile(r.Context(), audioPath, model)
	}
	payload := map[string]interface{}{
		"path": audioPath,
		"json": true,
	}
	if strings.TrimSpace(model) != "" {
		payload["model"] = model
	}
	argsBytes, err := json.Marshal(payload)
	if err != nil {
		return gateway.TranscriptionResult{}, fmt.Errorf("failed to encode transcription arguments: %w", err)
	}
	res, err := a.sttTool.Execute(r.Context(), string(argsBytes))
	if err != nil {
		return gateway.TranscriptionResult{}, err
	}
	if res == nil {
		return gateway.TranscriptionResult{}, errors.New("audio_transcribe returned nil result")
	}
	if res.IsError {
		msg := strings.TrimSpace(res.Stderr)
		if msg == "" {
			msg = "speech transcription failed"
		}
		return gateway.TranscriptionResult{}, errors.New(msg)
	}
	var result gateway.TranscriptionResult
	if err := json.Unmarshal([]byte(strings.TrimSpace(res.Stdout)), &result); err != nil {
		return gateway.TranscriptionResult{}, fmt.Errorf("failed to parse transcription output: %w", err)
	}
	result.Text = strings.TrimSpace(result.Text)
	return result, nil
}
