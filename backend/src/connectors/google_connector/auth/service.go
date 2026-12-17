package auth

import "assistant/src/connectors/google_connector"

// Service provides the Google OAuth login flow backed by the shared Google client.
type Service struct {
	client *googleconnector.GoogleClient
}

// New creates an auth service using the shared client.
func New(client *googleconnector.GoogleClient) *Service {
	return &Service{client: client}
}
