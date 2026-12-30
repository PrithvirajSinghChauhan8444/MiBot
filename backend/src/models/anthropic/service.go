package anthropic

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"assistant/src/models/modelenv"
)

const (
	defaultBaseURL    = "https://api.anthropic.com/v1"
	apiVersion        = "2023-06-01"
	maxModelPages     = 10
	connectionTimeout = 10 * time.Second
)

// ModelInfo captures metadata about an available Anthropic model.
type ModelInfo struct {
	Name        string `json:"name"`
	DisplayName string `json:"display_name"`
	Description string `json:"description"`
}

// ModelService discovers models available to the configured Anthropic account.
type ModelService struct {
	apiKey       string
	baseURL      string
	httpClient   *http.Client
	cachedModels []ModelInfo
	lastFetched  time.Time
	cacheTTL     time.Duration
	mu           sync.RWMutex
}

// NewModelService creates a ModelService resolving ANTHROPIC_API_KEY and ANTHROPIC_BASE_URL when omitted.
func NewModelService(apiKey string) *ModelService {
	baseURL := strings.TrimRight(modelenv.Value("ANTHROPIC_BASE_URL"), "/")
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

type modelsPage struct {
	Data    []apiModel `json:"data"`
	HasMore bool       `json:"has_more"`
	LastID  string     `json:"last_id"`
}

type apiModel struct {
	ID          string `json:"id"`
	DisplayName string `json:"display_name"`
	Type        string `json:"type"`
}

// ListModels paginates the Anthropic /models endpoint and returns available models.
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

	models, err := s.fetchAllModels(ctx)
	if err != nil {
		return nil, err
	}
	s.cachedModels = models
	s.lastFetched = time.Now()

	result := make([]ModelInfo, len(models))
	copy(result, models)
	return result, nil
}

func (s *ModelService) fetchAllModels(ctx context.Context) ([]ModelInfo, error) {
	apiKey := s.apiKey
	if apiKey == "" {
		apiKey = modelenv.Value("ANTHROPIC_API_KEY")
	}
	if apiKey == "" {
		return nil, fmt.Errorf("ANTHROPIC_API_KEY is not configured in environment or config/.env")
	}

	var models []ModelInfo
	seen := make(map[string]bool)
	afterID := ""
	for page := 0; page < maxModelPages; page++ {
		payload, err := s.fetchPage(ctx, apiKey, afterID)
		if err != nil {
			return nil, err
		}
		for _, model := range payload.Data {
			if model.ID == "" || seen[model.ID] {
				continue
			}
			if model.Type != "" && model.Type != "model" {
				continue
			}
			seen[model.ID] = true
			displayName := model.DisplayName
			if displayName == "" {
				displayName = model.ID
			}
			models = append(models, ModelInfo{
				Name:        model.ID,
				DisplayName: displayName,
				Description: "Anthropic model",
			})
		}
		if !payload.HasMore || payload.LastID == "" {
			break
		}
		afterID = payload.LastID
	}
	return models, nil
}

func (s *ModelService) fetchPage(ctx context.Context, apiKey, afterID string) (*modelsPage, error) {
	endpoint := s.baseURL + "/models?limit=1000"
	if afterID != "" {
		endpoint += "&after_id=" + url.QueryEscape(afterID)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create anthropic models request: %w", err)
	}
	req.Header.Set("x-api-key", apiKey)
	req.Header.Set("anthropic-version", apiVersion)
	req.Header.Set("Accept", "application/json")

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to query anthropic models: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return nil, fmt.Errorf("anthropic returned status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var page modelsPage
	if err := json.NewDecoder(resp.Body).Decode(&page); err != nil {
		return nil, fmt.Errorf("failed to decode anthropic models response: %w", err)
	}
	return &page, nil
}
