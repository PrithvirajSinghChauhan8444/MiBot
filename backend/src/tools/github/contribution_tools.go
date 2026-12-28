package github

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"assistant/src/tools"
)

const (
	maxCalendarSpanDays = 366
	defaultCalendarDays = 30
)

const viewerContributionsQuery = `
query($from: DateTime!, $to: DateTime!) {
  viewer {
    login
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      totalIssueContributions
      totalPullRequestContributions
      totalPullRequestReviewContributions
      totalRepositoryContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            weekday
          }
        }
      }
    }
  }
}`

const userContributionsQuery = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    login
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions
      totalIssueContributions
      totalPullRequestContributions
      totalPullRequestReviewContributions
      totalRepositoryContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            weekday
          }
        }
      }
    }
  }
}`

type contributionDay struct {
	Date              string `json:"date"`
	ContributionCount int    `json:"contributionCount"`
	Weekday           int    `json:"weekday"`
}

type contributionCollection struct {
	TotalCommitContributions            int `json:"totalCommitContributions"`
	TotalIssueContributions             int `json:"totalIssueContributions"`
	TotalPullRequestContributions       int `json:"totalPullRequestContributions"`
	TotalPullRequestReviewContributions int `json:"totalPullRequestReviewContributions"`
	TotalRepositoryContributions        int `json:"totalRepositoryContributions"`
	RestrictedContributionsCount        int `json:"restrictedContributionsCount"`
	ContributionCalendar                struct {
		TotalContributions int `json:"totalContributions"`
		Weeks              []struct {
			ContributionDays []contributionDay `json:"contributionDays"`
		} `json:"weeks"`
	} `json:"contributionCalendar"`
}

// GithubGetContributionCalendarTool queries GitHub's GraphQL contributionsCollection
// for exact daily commit/contribution counts across a date range (up to 1 year).
type GithubGetContributionCalendarTool struct {
	client *Client
	nowFn  func() time.Time
}

func NewGithubGetContributionCalendarTool(client *Client) *GithubGetContributionCalendarTool {
	return &GithubGetContributionCalendarTool{
		client: client,
		nowFn:  func() time.Time { return time.Now().UTC() },
	}
}

func (t *GithubGetContributionCalendarTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "github_get_contribution_calendar",
		Category:           "github",
		Description:        "Fetches exact daily GitHub contribution counts (commits, PRs, issues, reviews, and private/restricted contributions) over a date range up to 1 year using GitHub's GraphQL contribution calendar.",
		ParameterSchema:    `{"type":"object","properties":{"username":{"type":"string","description":"Target GitHub username (optional; defaults to authenticated account)"},"from":{"type":"string","description":"Start date in YYYY-MM-DD or RFC3339 format (e.g. '2026-12-01'). Defaults to 30 days before 'to'."},"to":{"type":"string","description":"End date in YYYY-MM-DD or RFC3339 format (e.g. '2026-12-31'). Defaults to today (UTC)."},"include_days":{"type":"boolean","description":"Include per-day breakdown and lists of dates with/without contributions (default: true)","default":true}}}`,
		PromptUsageTip:     "Use for any date-range, monthly, daily, or streak question (e.g. which days in December had commits vs. no commits).",
		Risk:               tools.RiskLow,
		RequiredCapability: "github:read",
	}
}

func (t *GithubGetContributionCalendarTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	args := struct {
		Username    string `json:"username"`
		From        string `json:"from"`
		To          string `json:"to"`
		IncludeDays *bool  `json:"include_days"`
	}{}
	if argsJSON != "" {
		_ = json.Unmarshal([]byte(argsJSON), &args)
	}
	includeDays := true
	if args.IncludeDays != nil {
		includeDays = *args.IncludeDays
	}

	now := t.nowFn().UTC()
	fromTime, toTime, err := resolveCalendarRange(args.From, args.To, now)
	if err != nil {
		return toolError(err.Error()), nil
	}

	login, col, err := t.fetchCollection(ctx, strings.TrimSpace(args.Username), fromTime, toTime)
	if err != nil {
		return toolError(fmt.Sprintf("error fetching contribution calendar: %v", err)), nil
	}

	return marshalToolSuccess(buildCalendarResult(login, fromTime, toTime, col, includeDays))
}

func resolveCalendarRange(fromRaw, toRaw string, now time.Time) (time.Time, time.Time, error) {
	var fromTime, toTime time.Time
	var err error

	if strings.TrimSpace(toRaw) != "" {
		toTime, err = parseDateBound(toRaw, true)
		if err != nil {
			return time.Time{}, time.Time{}, err
		}
	} else {
		toTime = time.Date(now.Year(), now.Month(), now.Day(), 23, 59, 59, 0, time.UTC)
	}

	if strings.TrimSpace(fromRaw) != "" {
		fromTime, err = parseDateBound(fromRaw, false)
		if err != nil {
			return time.Time{}, time.Time{}, err
		}
	} else {
		startDay := toTime.AddDate(0, 0, -(defaultCalendarDays - 1))
		fromTime = time.Date(startDay.Year(), startDay.Month(), startDay.Day(), 0, 0, 0, 0, time.UTC)
	}

	if fromTime.After(toTime) {
		return time.Time{}, time.Time{}, fmt.Errorf("'from' (%s) must not be after 'to' (%s)", fromTime.Format("2006-01-02"), toTime.Format("2006-01-02"))
	}
	if toTime.Sub(fromTime) > maxCalendarSpanDays*24*time.Hour {
		return time.Time{}, time.Time{}, fmt.Errorf("date range exceeds GitHub's 1-year limit (%d days max); split into smaller ranges", maxCalendarSpanDays)
	}
	return fromTime, toTime, nil
}

func (t *GithubGetContributionCalendarTool) fetchCollection(ctx context.Context, explicitUsername string, fromTime, toTime time.Time) (string, *contributionCollection, error) {
	target := explicitUsername
	if target == "" {
		target = t.client.Username
	}
	vars := map[string]interface{}{
		"from": fromTime.UTC().Format(time.RFC3339),
		"to":   toTime.UTC().Format(time.RFC3339),
	}

	if target == "" {
		var resp struct {
			Viewer *struct {
				Login                   string                  `json:"login"`
				ContributionsCollection *contributionCollection `json:"contributionsCollection"`
			} `json:"viewer"`
		}
		if err := t.client.doGraphQL(ctx, viewerContributionsQuery, vars, &resp); err != nil {
			return "", nil, err
		}
		if resp.Viewer == nil || resp.Viewer.ContributionsCollection == nil {
			return "", nil, fmt.Errorf("authenticated viewer contribution data unavailable")
		}
		return resp.Viewer.Login, resp.Viewer.ContributionsCollection, nil
	}

	vars["login"] = target
	var resp struct {
		User *struct {
			Login                   string                  `json:"login"`
			ContributionsCollection *contributionCollection `json:"contributionsCollection"`
		} `json:"user"`
	}
	if err := t.client.doGraphQL(ctx, userContributionsQuery, vars, &resp); err != nil {
		return "", nil, err
	}
	if resp.User == nil || resp.User.ContributionsCollection == nil {
		return "", nil, fmt.Errorf("GitHub user %q not found or contribution data unavailable", target)
	}
	return resp.User.Login, resp.User.ContributionsCollection, nil
}

func buildCalendarResult(login string, fromTime, toTime time.Time, col *contributionCollection, includeDays bool) map[string]interface{} {
	fromDate := fromTime.UTC().Format("2006-01-02")
	toDate := toTime.UTC().Format("2006-01-02")

	var days []map[string]interface{}
	var withContrib []string
	var withoutContrib []string
	rangeTotal := 0

	for _, week := range col.ContributionCalendar.Weeks {
		for _, day := range week.ContributionDays {
			// GitHub pads weeks to Sun-Sat; filter strictly to the requested range.
			if day.Date < fromDate || day.Date > toDate {
				continue
			}
			rangeTotal += day.ContributionCount
			if day.ContributionCount > 0 {
				withContrib = append(withContrib, day.Date)
			} else {
				withoutContrib = append(withoutContrib, day.Date)
			}
			if includeDays {
				days = append(days, map[string]interface{}{
					"date":    day.Date,
					"count":   day.ContributionCount,
					"weekday": day.Weekday,
				})
			}
		}
	}

	out := map[string]interface{}{
		"username":                         login,
		"from":                             fromDate,
		"to":                               toDate,
		"total_contributions":              rangeTotal,
		"total_commit_contributions":       col.TotalCommitContributions,
		"total_pull_request_contributions": col.TotalPullRequestContributions,
		"total_issue_contributions":        col.TotalIssueContributions,
		"total_pull_request_review_contributions": col.TotalPullRequestReviewContributions,
		"total_repository_contributions":          col.TotalRepositoryContributions,
		"restricted_contributions_count":          col.RestrictedContributionsCount,
		"total_days_in_range":                     len(withContrib) + len(withoutContrib),
		"active_day_count":                        len(withContrib),
		"inactive_day_count":                      len(withoutContrib),
	}
	if includeDays {
		out["dates_with_contributions"] = nonNilSlice(withContrib)
		out["dates_without_contributions"] = nonNilSlice(withoutContrib)
		out["days"] = days
	}
	return out
}

func nonNilSlice(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}
