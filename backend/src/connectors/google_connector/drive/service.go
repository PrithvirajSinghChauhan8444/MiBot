package drive

import "assistant/src/connectors/google_connector"

// Service provides Google drive operations backed by the shared Google client.
type Service struct {
	client *googleconnector.GoogleClient
}

// New creates a drive service using the shared client.
func New(client *googleconnector.GoogleClient) *Service {
	return &Service{client: client}
}
