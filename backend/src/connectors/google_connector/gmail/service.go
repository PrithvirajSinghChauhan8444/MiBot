package gmail

import "assistant/src/connectors/google_connector"

// Service provides Google gmail operations backed by the shared Google client.
type Service struct {
	client *googleconnector.GoogleClient
}

// New creates a gmail service using the shared client.
func New(client *googleconnector.GoogleClient) *Service {
	return &Service{client: client}
}
