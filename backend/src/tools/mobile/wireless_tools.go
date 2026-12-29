package mobile

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"regexp"
	"strings"
	"time"

	"assistant/src/tools"
)

const mobileADBCapability = "mobile:adb"

var pairingCodeRegexp = regexp.MustCompile(`^[0-9]{6}$`)

// GetAllMobileTools returns Go-native Android wireless debugging helpers for phone control.
func GetAllMobileTools() []tools.Tool {
	client := NewADBClient()
	return []tools.Tool{
		NewWirelessStatusTool(client),
		NewConnectWirelessTool(client),
		NewPairWirelessTool(client),
	}
}

func mobileToolError(code, message string) *tools.ToolResult {
	return &tools.ToolResult{
		Stderr:   fmt.Sprintf("%s: %s", code, message),
		ExitCode: 1,
		IsError:  true,
	}
}

func mobileJSONResult(payload map[string]any) *tools.ToolResult {
	data, err := json.Marshal(payload)
	if err != nil {
		return mobileToolError("SERIALIZATION_FAILED", err.Error())
	}
	return &tools.ToolResult{Stdout: string(data)}
}

func listADBDevices(ctx context.Context, client *ADBClient) ([]ADBDevice, string, error) {
	output, err := client.run(ctx, defaultADBCommandTimeout, "devices", "-l")
	devices := parseADBDevices(output)
	if err != nil {
		return devices, output, err
	}
	return devices, output, nil
}

func validateEndpoint(label, address string) (string, error) {
	trimmed := strings.TrimSpace(address)
	if trimmed == "" {
		return "", fmt.Errorf("%s cannot be empty", label)
	}
	host, port, err := net.SplitHostPort(trimmed)
	if err != nil || strings.TrimSpace(host) == "" || strings.TrimSpace(port) == "" {
		return "", fmt.Errorf("%s must be host:port, got %q", label, trimmed)
	}
	return trimmed, nil
}

func selectSingleService(services []ADBMdnsService, kind, explicitAddress string) (ADBMdnsService, error) {
	if explicitAddress != "" {
		address, err := validateEndpoint(kind+" address", explicitAddress)
		if err != nil {
			return ADBMdnsService{}, err
		}
		return ADBMdnsService{Kind: kind, Instance: "manual", Address: address}, nil
	}
	if len(services) == 0 {
		return ADBMdnsService{}, fmt.Errorf("no %s service found via mDNS", kind)
	}
	if len(services) > 1 {
		addresses := make([]string, 0, len(services))
		for _, service := range services {
			addresses = append(addresses, service.Address)
		}
		return ADBMdnsService{}, fmt.Errorf("multiple %s services discovered (%s); pass the target address explicitly", kind, strings.Join(addresses, ", "))
	}
	return services[0], nil
}

// --- mobile_wireless_status ---

// WirelessStatusTool reports connected ADB devices and mDNS pairing/connect endpoints.
type WirelessStatusTool struct {
	client *ADBClient
}

// NewWirelessStatusTool constructs a WirelessStatusTool.
func NewWirelessStatusTool(client *ADBClient) *WirelessStatusTool {
	if client == nil {
		client = NewADBClient()
	}
	return &WirelessStatusTool{client: client}
}

// Metadata returns the tool metadata.
func (t *WirelessStatusTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:     "mobile_wireless_status",
		Category: "mobile",
		Description: "Show connected Android ADB devices and discovered wireless-debugging mDNS pairing/connect endpoints " +
			"(useful before pairing a phone or tablet).",
		ParameterSchema: `{"type":"object","properties":{}}`,
		PromptUsageTip: "Call when a phone/tablet is missing from mobile__mobile_list_available_devices to see whether " +
			"Wireless debugging is discoverable before asking the user for a 6-digit pairing code.",
		Risk:               tools.RiskLow,
		RequiredCapability: mobileADBCapability,
	}
}

// Execute returns ADB devices and mDNS services as JSON.
func (t *WirelessStatusTool) Execute(ctx context.Context, _ string) (*tools.ToolResult, error) {
	devices, devicesRaw, devicesErr := listADBDevices(ctx, t.client)
	services, servicesErr := discoverADBMDNSServices(ctx, t.client)
	if devicesErr != nil && servicesErr != nil {
		return mobileToolError("ADB_UNAVAILABLE", devicesErr.Error()), nil
	}

	payload := map[string]any{
		"devices":          devices,
		"pairing_services": servicesByKind(services, "pairing"),
		"connect_services": servicesByKind(services, "connect"),
	}
	if devicesErr != nil {
		payload["devices_error"] = devicesErr.Error()
	}
	if servicesErr != nil {
		payload["services_error"] = servicesErr.Error()
	}
	if len(devices) == 0 && len(payload["pairing_services"].([]ADBMdnsService)) == 0 {
		payload["hint"] = "No ADB device or pairing endpoint found. On the Android device enable Developer options > " +
			"Wireless debugging and keep the Wireless debugging screen open; ensure PC and device are on the same network. " +
			"If adb is already connected over USB, authorize the USB debugging prompt."
	}
	if len(devices) == 0 && devicesRaw != "" {
		payload["adb_devices_output"] = devicesRaw
	}
	return mobileJSONResult(payload), nil
}

// --- mobile_connect_wireless ---

// ConnectWirelessArgs defines arguments for mobile_connect_wireless.
type ConnectWirelessArgs struct {
	Address string `json:"address"`
}

// ConnectWirelessTool connects to an already-paired wireless debugging endpoint.
type ConnectWirelessTool struct {
	client *ADBClient
}

// NewConnectWirelessTool constructs a ConnectWirelessTool.
func NewConnectWirelessTool(client *ADBClient) *ConnectWirelessTool {
	if client == nil {
		client = NewADBClient()
	}
	return &ConnectWirelessTool{client: client}
}

// Metadata returns the tool metadata.
func (t *ConnectWirelessTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:     "mobile_connect_wireless",
		Category: "mobile",
		Description: "Discover and connect to an already-paired Android wireless-debugging device via mDNS " +
			"(or an explicit host:port), then verify it is online for mobile-mcp.",
		ParameterSchema: `{"type":"object","properties":{"address":{"type":"string","description":"Optional ADB connect endpoint host:port. Omit to auto-discover the device's _adb-tls-connect._tcp mDNS service."}}}`,
		PromptUsageTip: "Try this first for an already-paired device; if it reports PAIRING_REQUIRED, ask only for the " +
			"6-digit code from Wireless debugging > Pair device with pairing code and call mobile_pair_wireless.",
		Risk:               tools.RiskMedium,
		RequiredCapability: mobileADBCapability,
	}
}

// Execute attempts discovery and connection, then verifies the device state.
func (t *ConnectWirelessTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args ConnectWirelessArgs
	if strings.TrimSpace(argsJSON) != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return mobileToolError("INVALID_ARGS", err.Error()), nil
		}
	}

	beforeDevices, _, _ := listADBDevices(ctx, t.client)
	existing := map[string]bool{}
	for _, device := range beforeDevices {
		existing[device.Serial] = true
	}

	targetAddress := strings.TrimSpace(args.Address)
	if targetAddress == "" {
		services, err := discoverADBMDNSServices(ctx, t.client)
		if err != nil {
			return mobileToolError("MDNS_DISCOVERY_FAILED", err.Error()), nil
		}
		connectService, err := selectSingleService(servicesByKind(services, "connect"), "connect", "")
		if err != nil {
			if len(servicesByKind(services, "pairing")) > 0 {
				return mobileToolError("PAIRING_REQUIRED", "the device is advertising a pairing endpoint but is not paired yet; ask for its 6-digit pairing code and call mobile_pair_wireless"), nil
			}
			return mobileToolError("NO_CONNECT_SERVICE", "no wireless-debugging connect endpoint found; ensure Wireless debugging is enabled on the device and it is on the same network"), nil
		}
		targetAddress = connectService.Address
	} else {
		validated, err := validateEndpoint("connect address", targetAddress)
		if err != nil {
			return mobileToolError("INVALID_ADDRESS", err.Error()), nil
		}
		targetAddress = validated
	}

	output, err := t.client.run(ctx, connectCommandTimeout, "connect", targetAddress)
	if !adbConnectSucceeded(output, err) {
		message := strings.TrimSpace(output)
		if err != nil && message == "" {
			message = err.Error()
		}
		lower := strings.ToLower(message)
		if strings.Contains(lower, "authenticate") || strings.Contains(lower, "protocol fault") || strings.Contains(lower, "failed to connect") {
			return mobileToolError("PAIRING_REQUIRED", fmt.Sprintf("could not connect to %s (%s); pair the device first with its 6-digit code using mobile_pair_wireless", targetAddress, message)), nil
		}
		return mobileToolError("CONNECT_FAILED", fmt.Sprintf("adb connect %s failed: %s", targetAddress, message)), nil
	}

	device, devices, verifyErr := waitForOnlineDevice(ctx, t.client, targetAddress, existing)
	if verifyErr != nil {
		return mobileToolError("CONNECT_NOT_VERIFIED", fmt.Sprintf("adb connect reported success but no online device appeared: %v", verifyErr)), nil
	}
	return mobileJSONResult(map[string]any{
		"ok":              true,
		"connect_address": targetAddress,
		"device":          device,
		"devices":         devices,
		"message":         "Device connected over wireless debugging; continue with mobile__mobile_* tools using its serial.",
	}), nil
}

// --- mobile_pair_wireless ---

// PairWirelessArgs defines arguments for mobile_pair_wireless.
type PairWirelessArgs struct {
	Code           string `json:"code"`
	Address        string `json:"address"`
	ConnectAddress string `json:"connect_address"`
}

// PairWirelessTool discovers the pairing endpoint, pairs with the 6-digit code, connects, and verifies.
type PairWirelessTool struct {
	client *ADBClient
}

// NewPairWirelessTool constructs a PairWirelessTool.
func NewPairWirelessTool(client *ADBClient) *PairWirelessTool {
	if client == nil {
		client = NewADBClient()
	}
	return &PairWirelessTool{client: client}
}

// Metadata returns the tool metadata.
func (t *PairWirelessTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:     "mobile_pair_wireless",
		Category: "mobile",
		Description: "Pair with an Android device using its 6-digit Wireless debugging code. Auto-discovers the " +
			"mDNS pairing and connect endpoints, runs adb pair, connects the device, and verifies it is online for mobile-mcp.",
		ParameterSchema: `{"type":"object","properties":{"code":{"type":"string","description":"6-digit pairing code shown on the Android device under Wireless debugging > Pair device with pairing code."},"address":{"type":"string","description":"Optional pairing endpoint host:port if mDNS auto-discovery cannot find it."},"connect_address":{"type":"string","description":"Optional connect endpoint host:port if mDNS auto-discovery cannot find it after pairing."}},"required":["code"]}`,
		PromptUsageTip: "Ask the user only for the 6-digit code from Wireless debugging > Pair device with pairing code, " +
			"then call this tool directly; do not ask for IP/port unless mDNS discovery fails. After success use mobile__mobile_* tools.",
		Risk:               tools.RiskMedium,
		RequiredCapability: mobileADBCapability,
	}
}

// Execute pairs with the device, connects to its connect endpoint, and verifies the ADB device state.
func (t *PairWirelessTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args PairWirelessArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return mobileToolError("INVALID_ARGS", err.Error()), nil
	}
	code := strings.TrimSpace(args.Code)
	if !pairingCodeRegexp.MatchString(code) {
		return mobileToolError("INVALID_CODE", "code must be the 6-digit pairing code shown on the Android device"), nil
	}

	services, err := discoverADBMDNSServices(ctx, t.client)
	if err != nil && strings.TrimSpace(args.Address) == "" {
		return mobileToolError("MDNS_DISCOVERY_FAILED", err.Error()), nil
	}
	pairService, err := selectSingleService(servicesByKind(services, "pairing"), "pairing", strings.TrimSpace(args.Address))
	if err != nil {
		return mobileToolError("PAIRING_SERVICE_NOT_FOUND", fmt.Sprintf("%v; enable Wireless debugging, open 'Pair device with pairing code', keep that screen open, and ensure both devices are on the same network", err)), nil
	}

	pairOutput, pairErr := t.client.run(ctx, pairCommandTimeout, "pair", pairService.Address, code)
	if !adbPairSucceeded(pairOutput, pairErr) {
		message := strings.TrimSpace(pairOutput)
		if message == "" && pairErr != nil {
			message = pairErr.Error()
		}
		return mobileToolError("PAIRING_FAILED", fmt.Sprintf("adb pair %s failed: %s; verify the 6-digit code and keep the pairing dialog open", pairService.Address, message)), nil
	}

	connectAddress, err := t.resolveConnectEndpoint(ctx, pairService, args.ConnectAddress)
	if err != nil {
		return mobileToolError("CONNECT_SERVICE_NOT_FOUND", fmt.Sprintf("paired successfully to %s but %v; call mobile_connect_wireless with the connect port shown on the device", pairService.Address, err)), nil
	}

	beforeDevices, _, _ := listADBDevices(ctx, t.client)
	existing := map[string]bool{}
	for _, device := range beforeDevices {
		existing[device.Serial] = true
	}

	connectOutput, connectErr := t.client.run(ctx, connectCommandTimeout, "connect", connectAddress)
	if !adbConnectSucceeded(connectOutput, connectErr) {
		message := strings.TrimSpace(connectOutput)
		if message == "" && connectErr != nil {
			message = connectErr.Error()
		}
		return mobileToolError("CONNECT_FAILED", fmt.Sprintf("paired with %s but adb connect %s failed: %s", pairService.Address, connectAddress, message)), nil
	}

	device, devices, verifyErr := waitForOnlineDevice(ctx, t.client, connectAddress, existing)
	if verifyErr != nil {
		return mobileToolError("CONNECT_NOT_VERIFIED", fmt.Sprintf("paired and connected to %s but device did not come online: %v", connectAddress, verifyErr)), nil
	}
	return mobileJSONResult(map[string]any{
		"ok":              true,
		"paired_to":       pairService.Address,
		"connect_address": connectAddress,
		"device":          device,
		"devices":         devices,
		"message":         "Paired and connected over wireless debugging; continue with mobile__mobile_* tools using its serial.",
	}), nil
}

func (t *PairWirelessTool) resolveConnectEndpoint(ctx context.Context, pairService ADBMdnsService, override string) (string, error) {
	if strings.TrimSpace(override) != "" {
		return validateEndpoint("connect address", override)
	}
	pairHost, _, _ := net.SplitHostPort(pairService.Address)
	deadline := time.Now().Add(5 * time.Second)
	for {
		services, err := discoverADBMDNSServices(ctx, t.client)
		connectServices := servicesByKind(services, "connect")
		if address := pickConnectAddress(connectServices, pairHost); address != "" {
			return address, nil
		}
		if time.Now().After(deadline) {
			if err != nil {
				return "", err
			}
			return "", fmt.Errorf("no _adb-tls-connect._tcp mDNS service discovered")
		}
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(400 * time.Millisecond):
		}
	}
}

func pickConnectAddress(services []ADBMdnsService, preferredHost string) string {
	for _, service := range services {
		host, _, err := net.SplitHostPort(service.Address)
		if err == nil && host == preferredHost {
			return service.Address
		}
	}
	if len(services) == 1 {
		return services[0].Address
	}
	return ""
}

func adbPairSucceeded(output string, err error) bool {
	lower := strings.ToLower(strings.TrimSpace(output))
	if strings.Contains(lower, "successfully paired") || strings.Contains(lower, "already paired") {
		return true
	}
	return err == nil && strings.Contains(lower, "paired")
}

func adbConnectSucceeded(output string, err error) bool {
	lower := strings.ToLower(strings.TrimSpace(output))
	if strings.Contains(lower, "failed") || strings.Contains(lower, "cannot") || strings.Contains(lower, "error") {
		return false
	}
	if strings.Contains(lower, "connected to") || strings.Contains(lower, "already connected") {
		return true
	}
	return err == nil && strings.Contains(lower, "connect")
}

func waitForOnlineDevice(ctx context.Context, client *ADBClient, targetAddress string, existing map[string]bool) (ADBDevice, []ADBDevice, error) {
	targetHost, _, _ := net.SplitHostPort(targetAddress)
	deadline := time.Now().Add(connectVerifyTimeout)
	for {
		devices, raw, err := listADBDevices(ctx, client)
		for _, device := range devices {
			if device.State != "device" {
				continue
			}
			if matchesConnectedDevice(device, targetAddress, targetHost) || !existing[device.Serial] {
				return device, devices, nil
			}
		}
		if time.Now().After(deadline) {
			if err != nil {
				return ADBDevice{}, devices, err
			}
			return ADBDevice{}, devices, fmt.Errorf("adb devices -l showed no matching online device (%s)", strings.TrimSpace(raw))
		}
		select {
		case <-ctx.Done():
			return ADBDevice{}, devices, ctx.Err()
		case <-time.After(400 * time.Millisecond):
		}
	}
}

func matchesConnectedDevice(device ADBDevice, targetAddress, targetHost string) bool {
	if device.Serial == targetAddress {
		return true
	}
	if strings.Contains(device.Serial, targetAddress) {
		return true
	}
	if targetHost != "" && strings.Contains(device.Serial, targetHost) {
		return true
	}
	return strings.Contains(device.Serial, "_adb-tls-connect")
}
