package mobile

import (
	"context"
	"net"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

const (
	adbPairingServiceType = "_adb-tls-pairing._tcp"
	adbConnectServiceType = "_adb-tls-connect._tcp"
)

// ADBMdnsService describes a discovered adb TLS pairing or connect endpoint.
type ADBMdnsService struct {
	Kind      string `json:"kind"` // "pairing" or "connect"
	Instance  string `json:"instance"`
	Address   string `json:"address"`
	Hostname  string `json:"hostname,omitempty"`
	Serial    string `json:"serial,omitempty"`
	Model     string `json:"model,omitempty"`
	GivenName string `json:"given_name,omitempty"`
}

// ADBDevice describes one row from `adb devices -l`.
type ADBDevice struct {
	Serial  string `json:"serial"`
	State   string `json:"state"`
	Model   string `json:"model,omitempty"`
	Product string `json:"product,omitempty"`
	Device  string `json:"device,omitempty"`
}

func serviceKind(serviceType string) string {
	switch strings.TrimSpace(serviceType) {
	case adbPairingServiceType:
		return "pairing"
	case adbConnectServiceType:
		return "connect"
	default:
		return ""
	}
}

func parseADBDevices(output string) []ADBDevice {
	devices := make([]ADBDevice, 0)
	for _, rawLine := range strings.Split(output, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" || strings.HasPrefix(line, "List of devices") || strings.HasPrefix(line, "*") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		device := ADBDevice{Serial: fields[0], State: fields[1]}
		for _, token := range fields[2:] {
			key, value, found := strings.Cut(token, ":")
			if !found {
				continue
			}
			switch key {
			case "model":
				device.Model = strings.ReplaceAll(value, "_", " ")
			case "product":
				device.Product = value
			case "device":
				device.Device = value
			}
		}
		devices = append(devices, device)
	}
	return devices
}

func parseADBMdnsServices(output string) []ADBMdnsService {
	services := make([]ADBMdnsService, 0)
	for _, rawLine := range strings.Split(output, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" || strings.HasPrefix(line, "List of discovered") {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 3 {
			continue
		}
		kind := serviceKind(fields[1])
		if kind == "" {
			continue
		}
		address := fields[len(fields)-1]
		if _, _, err := net.SplitHostPort(address); err != nil {
			continue
		}
		services = append(services, ADBMdnsService{
			Kind:     kind,
			Instance: fields[0],
			Address:  address,
		})
	}
	return sortAndDedupeServices(services)
}

var avahiTxtEntryRegexp = regexp.MustCompile(`"([^"]*)"`)

func parseAvahiBrowse(output, kind string) []ADBMdnsService {
	services := make([]ADBMdnsService, 0)
	for _, rawLine := range strings.Split(output, "\n") {
		line := strings.TrimSpace(rawLine)
		if !strings.HasPrefix(line, "=;") {
			continue
		}
		fields := strings.Split(line, ";")
		if len(fields) < 9 {
			continue
		}
		address := strings.TrimSpace(fields[7])
		portText := strings.TrimSpace(fields[8])
		port, err := strconv.Atoi(portText)
		if err != nil || address == "" || port <= 0 {
			continue
		}
		service := ADBMdnsService{
			Kind:     kind,
			Instance: strings.TrimSpace(fields[3]),
			Address:  net.JoinHostPort(address, portText),
			Hostname: strings.TrimSpace(fields[6]),
		}
		if len(fields) >= 10 {
			for key, value := range parseAvahiTxt(strings.TrimSpace(fields[9])) {
				switch key {
				case "serial":
					service.Serial = value
				case "name":
					service.Model = value
				case "given_name":
					service.GivenName = value
				}
			}
		}
		services = append(services, service)
	}
	return sortAndDedupeServices(services)
}

func parseAvahiTxt(raw string) map[string]string {
	values := make(map[string]string)
	for _, match := range avahiTxtEntryRegexp.FindAllStringSubmatch(raw, -1) {
		key, value, found := strings.Cut(match[1], "=")
		if !found {
			continue
		}
		values[strings.TrimSpace(key)] = value
	}
	return values
}

func sortAndDedupeServices(services []ADBMdnsService) []ADBMdnsService {
	seen := make(map[string]bool, len(services))
	result := make([]ADBMdnsService, 0, len(services))
	for _, service := range services {
		key := service.Kind + "|" + service.Address
		if seen[key] {
			continue
		}
		seen[key] = true
		result = append(result, service)
	}
	sort.Slice(result, func(i, j int) bool {
		if result[i].Kind != result[j].Kind {
			return result[i].Kind < result[j].Kind
		}
		if result[i].Address != result[j].Address {
			return result[i].Address < result[j].Address
		}
		return result[i].Instance < result[j].Instance
	})
	return result
}

func discoverADBMDNSServices(ctx context.Context, client *ADBClient) ([]ADBMdnsService, error) {
	output, adbErr := client.run(ctx, mdnsDiscoveryTimeout, "mdns", "services")
	if services := parseADBMdnsServices(output); len(services) > 0 {
		return services, nil
	}

	avahiServices, avahiErr := discoverAvahiServices(ctx)
	if len(avahiServices) > 0 {
		return avahiServices, nil
	}
	if adbErr != nil && avahiErr != nil {
		return nil, adbErr
	}
	return []ADBMdnsService{}, nil
}

func discoverAvahiServices(ctx context.Context) ([]ADBMdnsService, error) {
	services := make([]ADBMdnsService, 0)
	var firstErr error
	for _, spec := range []struct {
		serviceType string
		kind        string
	}{
		{adbPairingServiceType, "pairing"},
		{adbConnectServiceType, "connect"},
	} {
		output, err := runExternal(ctx, mdnsDiscoveryTimeout, "avahi-browse", "-rpt", spec.serviceType)
		if err != nil && firstErr == nil {
			firstErr = err
		}
		services = append(services, parseAvahiBrowse(output, spec.kind)...)
	}
	return sortAndDedupeServices(services), firstErr
}

func servicesByKind(services []ADBMdnsService, kind string) []ADBMdnsService {
	filtered := make([]ADBMdnsService, 0)
	for _, service := range services {
		if service.Kind == kind {
			filtered = append(filtered, service)
		}
	}
	return filtered
}
