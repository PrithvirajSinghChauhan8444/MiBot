package openai

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"

	"assistant/src/models/modelenv"
)

const (
	defaultBaseURL    = "https://api.openai.com/v1"
	connectionTimeout = 10 * time.Second
)

// ModelInfo captures metadata about an available OpenAI model.
type ModelInfo struct {
	Name        string `json:"name"`
	DisplayName string `json:"display_name"`
	Description string `json:"description"`
}

// ModelService discovers chat models available to the configured OpenAI account.
type ModelService struct {
	apiKey       string
	baseURL      string
	httpClient   *http.Client
	cachedModels []ModelInfo
	lastFetched  time.Time
	cacheTTL     time.Duration
	mu           sync.RWMutex
}

// NewModelService creates a ModelService resolving OPENAI_API_KEY and OPENAI_BASE_URL when omitted.
func NewModelService(apiKey string) *ModelService {
	baseURL := strings.TrimRight(modelenv.Value("OPENAI_BASE_URL"), "/")
	if baseURL == "" {
		baseURL = defaultBaseURL
	}
	return &ModelService{
		apiKey:     strings.TrimSpace(apiKey),
		baseURL:    baseURL,
		httpClient: &http.Client{Timeout: connectionTimeout},
		cacheTTL:   5 * time.Minute,
	}
}

type modelsEnvelope struct {
	Data []apiModel `json:"data"`
}

type apiModel struct {
	ID      string `json:"id"`
	OwnedBy string `json:"owned_by"`
}

// ListModels queries the OpenAI /models endpoint and returns chat-capable models.
func (s *ModelService) ListModels(ctx context.Context, forceRefresh bool) ([]ModelInfo, error) {
	s.mu.RLock()
	if !forceRefresh && len(s.cachedModels) > 0 && time.Since(s.lastFetched) < s.cacheTTL {
		cached := make([]ModelInfo, len(s.cachedModels))
		copy(cached, s.cachedModels)
		s.mu.RUnlock()
		return cached, nil
	}
	s.mu.RUnlock()

	s.mu.Lock()
	defer s.mu.Unlock()

	if !forceRefresh && len(s.cachedModels) > 0 && time.Since(s.lastFetched) < s.cacheTTL {
		cached := make([]ModelInfo, len(s.cachedModels))
		copy(cached, s.cachedModels)
		return cached, nil
	}

	envelope, err := s.fetchModels(ctx)
	if err != nil {
		return nil, err
	}
	models := make([]ModelInfo, 0, len(envelope.Data))
	seen := make(map[string]bool)
	for _, model := range envelope.Data {
		if model.ID == "" || seen[model.ID] || !isChatModel(model.ID) {
			continue
		}
		seen[model.ID] = true
		description := "OpenAI model"
		if model.OwnedBy != "" {
			description = "OpenAI model (" + model.OwnedBy + ")"
		}
		models = append(models, ModelInfo{
			Name:        model.ID,
			DisplayName: model.ID,
			Description: description,
		})
	}
	sort.Slice(models, func(i, j int) bool { return models[i].Name < models[j].Name })
	s.cachedModels = models
	s.lastFetched = time.Now()

	result := make([]ModelInfo, len(models))
	copy(result, models)
	return result, nil
}

func isChatModel(id string) bool {
	lower := strings.ToLower(id)
	for _, excluded := range []string{
		"embedding", "tts", "whisper", "dall-e", "image", "audio", "transcribe",
		"realtime", "moderation", "search", "similarity", "sora",
	} {
		if strings.Contains(lower, excluded) {
			return false
		}
	}
	if strings.HasPrefix(lower, "gpt-") || strings.HasPrefix(lower, "chatgpt-") {
		return true
	}
	return strings.HasPrefix(lower, "o1") || strings.HasPrefix(lower, "o3") || strings.HasPrefix(lower, "o4")
}

func (s *ModelService) fetchModels(ctx context.Context) (*modelsEnvelope, error) {
	apiKey := s.apiKey
	if apiKey == "" {
		apiKey = modelenv.Value("OPENAI_API_KEY")
	}
	if apiKey == "" {
		return nil, fmt.Errorf("OPENAI_API_KEY is not configured in environment or config/.env")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.baseURL+"/models", nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create openai models request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("Accept", "application/json")

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to query openai models: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return nil, fmt.Errorf("openai returned status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var envelope modelsEnvelope
	if err := json.NewDecoder(resp.Body).Decode(&envelope); err != nil {
		return nil, fmt.Errorf("failed to decode openai models response: %w", err)
	}
	return &envelope, nil
}
