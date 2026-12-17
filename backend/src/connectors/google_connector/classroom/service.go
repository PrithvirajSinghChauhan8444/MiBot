package classroom

import (
	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/drive"
)

// Service provides Google Classroom operations backed by the shared Google client.
type Service struct {
	client *googleconnector.GoogleClient
	drive  *drive.Service
}

// New creates a Classroom service using the shared client and Drive service (for material downloads/submission uploads).
func New(client *googleconnector.GoogleClient, driveSvc *drive.Service) *Service {
	return &Service{client: client, drive: driveSvc}
}
