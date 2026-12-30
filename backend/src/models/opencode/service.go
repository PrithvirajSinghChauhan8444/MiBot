package opencode

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os/exec"
	"sort"
	"strings"
	"sync"
	"time"

	"assistant/src/models/modelenv"
)

const (
	defaultBaseURL    = "https://opencode.ai/inference/go"
	modelsPath        = "/v1/models"
	connectionTimeout = 10 * time.Second
)

// ModelInfo captures metadata about an available OpenCode Go model.
type ModelInfo struct {
	Name             string `json:"name"`
	DisplayName      string `json:"display_name"`
	Description      string `json:"description"`
	InputTokenLimit  int    `json:"input_token_limit"`
	OutputTokenLimit int    `json:"output_token_limit"`
}

// ModelService provides access to discover models covered by an OpenCode Go subscription.
type ModelService struct {
	token        string
	baseURL      string
	httpClient   *http.Client
	cachedModels []ModelInfo
	lastFetched  time.Time
	cacheTTL     time.Duration
	mu           sync.RWMutex
}

// NewModelService creates a ModelService resolving credentials and base URL when omitted.
func NewModelService(token string) *ModelService {
	return &ModelService{
		token:      strings.TrimSpace(token),
		baseURL:    resolveBaseURL(),
		httpClient: &http.Client{Timeout: connectionTimeout},
		cacheTTL:   5 * time.Minute,
	}
}

// resolveBaseURL discovers OPENCODE_BASE_URL from env or .env files, defaulting to the Go inference API.
func resolveBaseURL() string {
	if raw := strings.TrimRight(modelenv.Value("OPENCODE_BASE_URL"), "/"); raw != "" {
		return raw
	}
	return defaultBaseURL
}

// resolveToken discovers OPENCODE_API_KEY from env, .env files, or the active local OpenCode login.
func resolveToken() string {
	if key := modelenv.Value("OPENCODE_API_KEY"); key != "" {
		return key
	}
	return resolveLocalLoginToken()
}

type localCredential struct {
	IntegrationID string `json:"integrationID"`
	Active        bool   `json:"active"`
	Value         struct {
		Type    string `json:"type"`
		Access  string `json:"access"`
		Expires int64  `json:"expires"`
	} `json:"value"`
}

func resolveLocalLoginToken() string {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	out, err := exec.CommandContext(ctx, "opencode", "auth", "export").Output()
	if err != nil {
		return ""
	}
	var entries []localCredential
	if err := json.Unmarshal(out, &entries); err != nil {
		return ""
	}
	nowMillis := time.Now().UnixMilli()
	for _, entry := range entries {
		if !strings.EqualFold(entry.IntegrationID, "opencode") || !entry.Active {
			continue
		}
		if entry.Value.Type != "oauth" || strings.TrimSpace(entry.Value.Access) == "" {
			continue
		}
		if entry.Value.Expires > 0 && entry.Value.Expires <= nowMillis {
			continue
		}
		return strings.TrimSpace(entry.Value.Access)
	}
	return ""
}

type modelsEnvelope struct {
	Data []apiModel `json:"data"`
}

type apiModel struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Type        string `json:"type"`
	Limit       struct {
		Context int `json:"context"`
		Output  int `json:"output"`
	} `json:"limit"`
	Go struct {
		Featured bool `json:"featured"`
	} `json:"go"`
}

type rankedModel struct {
	info     ModelInfo
	featured bool
}

// ListModels queries the OpenCode Go models endpoint and returns available chat models.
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
	ranked := make([]rankedModel, 0, len(envelope.Data))
	for _, model := range envelope.Data {
		if model.ID == "" || (model.Type != "" && model.Type != "chat") {
			continue
		}
		displayName := model.Name
		if displayName == "" {
			displayName = model.ID
		}
		ranked = append(ranked, rankedModel{
			info: ModelInfo{
				Name:             model.ID,
				DisplayName:      displayName,
				Description:      model.Description,
				InputTokenLimit:  model.Limit.Context,
				OutputTokenLimit: model.Limit.Output,
			},
			featured: model.Go.Featured,
		})
	}
	sort.SliceStable(ranked, func(i, j int) bool {
		if ranked[i].featured != ranked[j].featured {
			return ranked[i].featured
		}
		return ranked[i].info.Name < ranked[j].info.Name
	})

	models := make([]ModelInfo, 0, len(ranked))
	for _, entry := range ranked {
		models = append(models, entry.info)
	}
	s.cachedModels = models
	s.lastFetched = time.Now()

	result := make([]ModelInfo, len(models))
	copy(result, models)
	return result, nil
}

func (s *ModelService) fetchModels(ctx context.Context) (*modelsEnvelope, error) {
	token := s.token
	if token == "" {
		token = resolveToken()
	}
	if token == "" {
		return nil, fmt.Errorf("opencode credentials not found: set OPENCODE_API_KEY or sign in with `opencode auth login`")
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.baseURL+modelsPath, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to create opencode models request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "ai-personal-assistant-backend/1.0")

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("failed to query opencode models at %s: %w", s.baseURL, err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return nil, fmt.Errorf("opencode returned status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var envelope modelsEnvelope
	if err := json.NewDecoder(resp.Body).Decode(&envelope); err != nil {
		return nil, fmt.Errorf("failed to decode opencode models response: %w", err)
	}
	return &envelope, nil
}
