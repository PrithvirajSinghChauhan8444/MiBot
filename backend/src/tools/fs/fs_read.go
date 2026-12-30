package fs

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"

	"assistant/src/tools"
)

type FsReadArgs struct {
	Path        string   `json:"path"`
	Paths       []string `json:"paths,omitempty"`
	StartLine   int      `json:"start_line,omitempty"`
	EndLine     int      `json:"end_line,omitempty"`
	ByteOffset  int64    `json:"byte_offset,omitempty"`
	LengthBytes int64    `json:"length_bytes,omitempty"`
}

type FsReadTool struct {
	baseDir string
}

func NewFsReadTool(baseDir ...string) *FsReadTool {
	return &FsReadTool{baseDir: tools.OptionalPath(baseDir)}
}

func (t *FsReadTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "fs_read",
		Category:           "filesystem",
		Description:        "Reads UTF-8 text from one or more files with line and byte slicing options.",
		ParameterSchema:    `{"type":"object","properties":{"path":{"type":"string","description":"Single file path to read (absolute or workspace-relative)"},"paths":{"type":"array","items":{"type":"string"},"description":"Optional list of file paths to read together in one batched call"},"start_line":{"type":"integer","description":"1-based starting line number (inclusive)"},"end_line":{"type":"integer","description":"1-based ending line number (inclusive)"},"byte_offset":{"type":"integer","description":"Byte offset into the file"},"length_bytes":{"type":"integer","description":"Maximum number of bytes to read"}}}`,
		PromptUsageTip:     "Use fs_read to view configuration, code, and documents. Pass paths to batch-read multiple files; use start_line/end_line for targeted inspection of large files.",
		Risk:               tools.RiskLow,
		RequiredCapability: "fs:read",
	}
}

func (t *FsReadTool) Execute(_ context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args FsReadArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return &tools.ToolResult{
			IsError:  true,
			ExitCode: 1,
			Stderr:   fmt.Sprintf("invalid arguments for fs_read: %v", err),
		}, nil
	}

	targets := collectReadTargets(args)
	if len(targets) == 0 {
		return &tools.ToolResult{
			IsError:  true,
			ExitCode: 1,
			Stderr:   "path or paths is required",
		}, nil
	}

	if strings.TrimSpace(args.Path) != "" && len(args.Paths) == 0 {
		output, readErr := t.readSingleFile(args.Path, args)
		if readErr != nil {
			return readErrorResult(readErr), nil
		}
		return &tools.ToolResult{Stdout: output, ExitCode: 0}, nil
	}

	return t.readBatchFiles(targets, args), nil
}

func collectReadTargets(args FsReadArgs) []string {
	targets := make([]string, 0, len(args.Paths)+1)
	seen := make(map[string]bool, len(args.Paths)+1)
	for _, raw := range append([]string{args.Path}, args.Paths...) {
		clean := strings.TrimSpace(raw)
		if clean == "" || seen[clean] {
			continue
		}
		seen[clean] = true
		targets = append(targets, clean)
	}
	return targets
}

func (t *FsReadTool) readSingleFile(pathSpec string, args FsReadArgs) (string, error) {
	targetPath, resolveErr := tools.ResolveWorkingPath(pathSpec, t.baseDir)
	if resolveErr != nil {
		return "", fmt.Errorf("cannot resolve path %q: %v", pathSpec, resolveErr)
	}

	info, err := os.Stat(targetPath)
	if err != nil {
		return "", fmt.Errorf("cannot access path %q: %v", targetPath, err)
	}
	if info.IsDir() {
		return "", fmt.Errorf("path %q is a directory, use fs_list instead", targetPath)
	}

	content, err := os.ReadFile(targetPath)
	if err != nil {
		return "", fmt.Errorf("failed to read file %q: %v", targetPath, err)
	}
	return processReadSlicing(content, args), nil
}

func (t *FsReadTool) readBatchFiles(targets []string, args FsReadArgs) *tools.ToolResult {
	var builder strings.Builder
	for index, target := range targets {
		content, readErr := t.readSingleFile(target, args)
		if readErr != nil {
			return readErrorResult(readErr)
		}
		if index > 0 {
			builder.WriteString("\n")
		}
		builder.WriteString(fmt.Sprintf("--- %s ---\n%s", target, content))
		if !strings.HasSuffix(content, "\n") {
			builder.WriteString("\n")
		}
	}
	return &tools.ToolResult{Stdout: builder.String(), ExitCode: 0}
}

func readErrorResult(err error) *tools.ToolResult {
	return &tools.ToolResult{
		IsError:  true,
		ExitCode: 1,
		Stderr:   err.Error(),
	}
}

func processReadSlicing(data []byte, args FsReadArgs) string {
	if args.ByteOffset > 0 || args.LengthBytes > 0 {
		return sliceBytes(data, args.ByteOffset, args.LengthBytes)
	}

	if args.StartLine > 0 || args.EndLine > 0 {
		return sliceLines(string(data), args.StartLine, args.EndLine)
	}

	return string(data)
}

func sliceBytes(data []byte, offset, length int64) string {
	totalLen := int64(len(data))
	if offset >= totalLen {
		return ""
	}

	end := totalLen
	if length > 0 && offset+length < totalLen {
		end = offset + length
	}

	return string(data[offset:end])
}

func sliceLines(content string, startLine, endLine int) string {
	lines := strings.Split(content, "\n")
	totalLines := len(lines)

	start := 1
	if startLine > 1 {
		start = startLine
	}
	if start > totalLines {
		return ""
	}

	end := totalLines
	if endLine > 0 && endLine < totalLines {
		end = endLine
	}
	if end < start {
		return ""
	}

	return strings.Join(lines[start-1:end], "\n")
}
