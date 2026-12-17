package gmail

import (
	"assistant/src/connectors/google_connector/internal/shared"
	"context"
	"fmt"
	"net/http"
	"net/url"
)

const (
	defaultGmailListLimit = 10
	maxGmailListLimit     = 50
)

// GmailListArgs defines input parameters for listing Gmail messages.
type GmailListArgs struct {
	Account string `json:"account,omitempty"`
	Query   string `json:"query,omitempty"`
	Limit   int    `json:"limit,omitempty"`
}

// GmailMessageItem describes one message summary returned by Gmail search.
type GmailMessageItem struct {
	ID       string   `json:"id"`
	Snippet  string   `json:"snippet"`
	Subject  string   `json:"subject"`
	From     string   `json:"from"`
	Date     string   `json:"date"`
	LabelIDs []string `json:"label_ids,omitempty"`
}

// ListGmailMessages returns message summaries for a Gmail query, or a
// human-readable string when no messages match.
func (s *Service) ListGmailMessages(ctx context.Context, args GmailListArgs) (any, error) {
	query := args.Query
	if query == "" {
		query = "in:inbox"
	}
	limit := shared.ClampPageLimit(args.Limit, defaultGmailListLimit, maxGmailListLimit)

	listURL := fmt.Sprintf("%s/users/me/messages?q=%s&maxResults=%d",
		s.client.GmailBaseURL(), url.QueryEscape(query), limit)

	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodGet, listURL, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to query Gmail API: %v", err)
	}
	defer resp.Body.Close()

	var listData struct {
		Messages []struct {
			ID string `json:"id"`
		} `json:"messages"`
	}
	if err := shared.DecodeJSONResponse(resp, "Gmail", &listData); err != nil {
		return nil, err
	}

	if len(listData.Messages) == 0 {
		return fmt.Sprintf("No messages found matching query: %s", query), nil
	}

	items := fetchGmailMetadataSummaries(ctx, s.client, args.Account, listData.Messages)
	return items, nil
}
