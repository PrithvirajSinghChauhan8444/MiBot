package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"

	"assistant/src/adapters/web"
)

const mascotsConfigFilename = "mascots.json"

type webMascotsService struct {
	mu        sync.Mutex
	configDir string
}

func newWebMascotsService(stack *Stack) *webMascotsService {
	if stack == nil {
		return nil
	}
	return &webMascotsService{
		configDir: ResolveConfigDir(stack.Config.ConfigDir),
	}
}

func newWebMascotsServiceForDir(configDir string) *webMascotsService {
	return &webMascotsService{
		configDir: configDir,
	}
}

func (s *webMascotsService) GetMascots(_ context.Context) (*web.MascotCatalogState, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	path := filepath.Join(s.configDir, mascotsConfigFilename)
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return &web.MascotCatalogState{
				Designs:     []web.MascotDesign{},
				Assignments: map[string]string{},
			}, nil
		}
		return nil, fmt.Errorf("failed to read mascots config %q: %w", path, err)
	}
	if len(data) == 0 {
		return &web.MascotCatalogState{
			Designs:     []web.MascotDesign{},
			Assignments: map[string]string{},
		}, nil
	}

	var parsed web.MascotCatalogState
	if err := json.Unmarshal(data, &parsed); err != nil {
		return nil, fmt.Errorf("failed to parse mascots config %q: %w", path, err)
	}
	sanitized := web.SanitizeMascotCatalogState(parsed)
	return &sanitized, nil
}

func (s *webMascotsService) SaveMascots(_ context.Context, state web.MascotCatalogState) (*web.MascotCatalogState, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	normalized, err := web.ValidateMascotCatalogState(state)
	if err != nil {
		return nil, err
	}
	path := filepath.Join(s.configDir, mascotsConfigFilename)
	if err := writeJSONAtomic(path, normalized); err != nil {
		return nil, fmt.Errorf("failed to write mascots config %q: %w", path, err)
	}
	return &normalized, nil
}
