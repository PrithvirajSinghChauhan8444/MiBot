package browser

import (
	"encoding/json"
	"fmt"
	"strings"
)

const (
	defaultSnapshotChars    = 9000
	maxSnapshotChars        = 40000
	defaultReadContentChars = 8000
	maxReadContentChars     = 40000
	defaultScrollPixels     = 600
	maxScrollPixels         = 20000
)

// stripPlaywrightBoilerplate removes generated "Ran Playwright code" blocks that
// waste model context without adding page information.
func stripPlaywrightBoilerplate(text string) string {
	const marker = "### Ran Playwright code"
	for {
		idx := strings.Index(text, marker)
		if idx < 0 {
			break
		}
		rest := text[idx+len(marker):]
		next := strings.Index(rest, "\n### ")
		if next < 0 {
			text = text[:idx]
			break
		}
		text = text[:idx] + rest[next+1:]
	}
	return strings.TrimSpace(text)
}

// extractMarkdownSection returns the content under a top-level "### Heading" marker.
func extractMarkdownSection(text, heading string) (string, bool) {
	marker := "\n" + heading + "\n"
	start := 0
	if strings.HasPrefix(text, heading+"\n") {
		start = len(heading) + 1
	} else if idx := strings.Index(text, marker); idx >= 0 {
		start = idx + len(marker)
	} else {
		return "", false
	}
	rest := text[start:]
	if next := strings.Index(rest, "\n### "); next >= 0 {
		rest = rest[:next]
	}
	return strings.TrimSpace(rest), true
}

func formatSnapshotOutput(raw string, offset, maxChars int) string {
	text := stripPlaywrightBoilerplate(raw)
	if maxChars <= 0 {
		maxChars = defaultSnapshotChars
	}
	if maxChars > maxSnapshotChars {
		maxChars = maxSnapshotChars
	}
	if offset < 0 {
		offset = 0
	}
	runes := []rune(text)
	total := len(runes)
	if total == 0 {
		return text
	}
	if offset >= total {
		return fmt.Sprintf("[Snapshot offset %d is past the end of the snapshot (%d chars). Call browser_snapshot without offset or use browser_read_content / browser_find.]", offset, total)
	}
	end := offset + maxChars
	if end > total {
		end = total
	}
	chunk := string(runes[offset:end])
	if offset == 0 && end == total {
		return chunk
	}
	notice := fmt.Sprintf(
		"[Snapshot chars %d-%d of %d. Call browser_snapshot with offset=%d for the rest, or use browser_find / browser_read_content for targeted extraction.]",
		offset+1, end, total, end,
	)
	if end >= total {
		notice = fmt.Sprintf("[Snapshot chars %d-%d of %d (end of snapshot).]", offset+1, end, total)
	}
	return chunk + "\n\n" + notice
}

type pageContentPayload struct {
	Title string `json:"title"`
	URL   string `json:"url"`
	Text  string `json:"text"`
}

func formatReadContentOutput(raw string, offset, maxLength int) string {
	cleaned := stripPlaywrightBoilerplate(raw)
	if maxLength <= 0 {
		maxLength = defaultReadContentChars
	}
	if maxLength > maxReadContentChars {
		maxLength = maxReadContentChars
	}
	if offset < 0 {
		offset = 0
	}

	resultText, ok := extractMarkdownSection(cleaned, "### Result")
	if !ok {
		resultText = cleaned
	}
	var payload pageContentPayload
	if err := json.Unmarshal([]byte(resultText), &payload); err != nil {
		return paginatePlainText(cleaned, offset, maxLength, "browser_read_content")
	}

	text := strings.TrimSpace(payload.Text)
	runes := []rune(text)
	total := len(runes)
	if offset > total {
		offset = total
	}
	end := offset + maxLength
	if end > total {
		end = total
	}
	chunk := string(runes[offset:end])

	var sb strings.Builder
	if strings.TrimSpace(payload.Title) != "" {
		sb.WriteString("Title: " + strings.TrimSpace(payload.Title) + "\n")
	}
	if strings.TrimSpace(payload.URL) != "" {
		sb.WriteString("URL: " + strings.TrimSpace(payload.URL) + "\n")
	}
	if total == 0 {
		sb.WriteString("\n(No visible page text found. The page may still be loading or rendered on a canvas.)")
		return sb.String()
	}
	sb.WriteString(fmt.Sprintf("\nPage text (%d chars):\n%s", total, chunk))
	if end < total {
		sb.WriteString(fmt.Sprintf(
			"\n\n[Page text chars %d-%d of %d. Call browser_read_content with offset=%d for more, or use browser_find / browser_evaluate for targeted extraction.]",
			offset+1, end, total, end,
		))
	}
	return sb.String()
}

func paginatePlainText(text string, offset, maxLength int, toolName string) string {
	runes := []rune(text)
	total := len(runes)
	if offset > total {
		offset = total
	}
	end := offset + maxLength
	if end > total {
		end = total
	}
	chunk := string(runes[offset:end])
	if end < total {
		return fmt.Sprintf("%s\n\n[Output chars %d-%d of %d. Call %s with offset=%d for more.]", chunk, offset+1, end, total, toolName, end)
	}
	return chunk
}

func buildScrollFunction(direction string, amount int) string {
	if amount <= 0 {
		amount = defaultScrollPixels
	}
	if amount > maxScrollPixels {
		amount = maxScrollPixels
	}
	var targetExpr string
	switch strings.ToLower(strings.TrimSpace(direction)) {
	case "up":
		targetExpr = fmt.Sprintf("Math.max(0, window.scrollY - %d)", amount)
	case "top":
		targetExpr = "0"
	case "bottom":
		targetExpr = "maxY"
	default:
		targetExpr = fmt.Sprintf("Math.min(maxY, window.scrollY + %d)", amount)
	}
	return fmt.Sprintf(
		"() => { const maxY = Math.max(document.documentElement ? document.documentElement.scrollHeight : 0, document.body ? document.body.scrollHeight : 0); const targetY = %s; window.scrollTo(window.scrollX, Math.max(0, targetY)); return { scrollY: Math.round(window.scrollY), innerHeight: window.innerHeight, scrollHeight: maxY }; }",
		targetExpr,
	)
}

type scrollResultPayload struct {
	ScrollY      float64 `json:"scrollY"`
	InnerHeight  float64 `json:"innerHeight"`
	ScrollHeight float64 `json:"scrollHeight"`
}

func formatScrollOutput(raw string) string {
	cleaned := stripPlaywrightBoilerplate(raw)
	resultText, ok := extractMarkdownSection(cleaned, "### Result")
	if !ok {
		return cleaned
	}
	var payload scrollResultPayload
	if err := json.Unmarshal([]byte(resultText), &payload); err != nil {
		return cleaned
	}
	atBottom := payload.ScrollY+payload.InnerHeight >= payload.ScrollHeight-2
	suffix := ""
	if atBottom {
		suffix = " (at bottom of page)"
	}
	return fmt.Sprintf(
		"Scrolled. scrollY=%.0f, viewport=%.0f, scrollHeight=%.0f%s",
		payload.ScrollY, payload.InnerHeight, payload.ScrollHeight, suffix,
	)
}
