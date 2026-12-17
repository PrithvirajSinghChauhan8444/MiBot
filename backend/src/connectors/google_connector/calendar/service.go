package calendar

import "assistant/src/connectors/google_connector"

// Service provides Google calendar operations backed by the shared Google client.
type Service struct {
	client *googleconnector.GoogleClient
}

// New creates a calendar service using the shared client.
func New(client *googleconnector.GoogleClient) *Service {
	return &Service{client: client}
}
