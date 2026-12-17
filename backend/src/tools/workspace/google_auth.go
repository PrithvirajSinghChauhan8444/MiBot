package workspace

import (
	"context"
	"encoding/json"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// GoogleAuthLoginArgs is defined by the Google connector.

// GoogleAuthLoginArgs is defined by the Google connector.
type GoogleAuthLoginArgs = googleconnector.GoogleLoginRequest

// GoogleAuthLoginTool is a thin reference to the connector's OAuth login flow.
type GoogleAuthLoginTool struct {
	client *googleconnector.GoogleClient
}

func NewGoogleAuthLoginTool(configDir string) *GoogleAuthLoginTool {
	return &GoogleAuthLoginTool{client: googleconnector.NewGoogleClient(configDir)}
}

func (t *GoogleAuthLoginTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "google_auth_login",
		Category:    "workspace",
		Description: "Checks whether the Google Workspace account is already verified and, if not (or if force_verify is true), initiates the OAuth flow and prints the direct authorization link.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {
					"type": "string",
					"description": "Complete email address to authenticate (e.g. 'user@example.com', 'work@company.com')"
				},
				"port": {
					"type": "integer",
					"description": "Local callback port (default: 9915)",
					"default": 9915
				},
				"force_verify": {
					"type": "boolean",
					"description": "If true, bypasses the existing-account verification check and forces a fresh OAuth login flow (default: false)",
					"default": false
				}
			}
		}`,
		PromptUsageTip:     "Use google_auth_login when Google authentication or token refresh is required, or when the user asks to connect/authenticate their Google account. Checks if the account is already verified first unless force_verify=true.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:write",
	}
}

func (t *GoogleAuthLoginTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GoogleLoginRequest
	if argsJSON != "" {
		_ = json.Unmarshal([]byte(argsJSON), &args)
	}

	sessionID := ""
	if execCtx, ok := tools.ExecutionContextFrom(ctx); ok {
		sessionID = execCtx.SessionID
	}

	output, err := t.client.Login(ctx, sessionID, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: output}, nil
}
