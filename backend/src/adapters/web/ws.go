package web

import (
	"bufio"
	"context"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"assistant/src/connectors/google_connector"
	"assistant/src/gateway"
	"github.com/google/uuid"
)

const (
	wsGUID          = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
	maxWSFrameBytes = 1 << 20 // 1 MiB cap to prevent unbounded frame allocation
)

type wsClient struct {
	conn      net.Conn
	sessionID string
	writeMu   sync.Mutex
}

func (c *wsClient) writeFrame(opcode byte, payload []byte) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	return writeWSFrame(c.conn, opcode, payload)
}

// GET /ws - WebSocket streaming endpoint (RFC 6455, disabled by default)
func (a *WebAdapter) handleWS(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !a.security.EnableWS {
		writeAPIError(w, http.StatusNotFound, "ws_disabled", "websocket transport disabled; use HTTP + /api/stream SSE")
		return
	}
	if !strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
		http.Error(w, "Expected websocket upgrade", http.StatusBadRequest)
		return
	}

	key := r.Header.Get("Sec-WebSocket-Key")
	if key == "" {
		http.Error(w, "Missing Sec-WebSocket-Key", http.StatusBadRequest)
		return
	}

	hj, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "Websocket hijacking not supported", http.StatusInternalServerError)
		return
	}

	conn, bufrw, err := hj.Hijack()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer conn.Close()

	h := sha1.New()
	h.Write([]byte(key + wsGUID))
	accept := base64.StdEncoding.EncodeToString(h.Sum(nil))

	handshake := fmt.Sprintf("HTTP/1.1 101 Switching Protocols\r\n"+
		"Upgrade: websocket\r\n"+
		"Connection: Upgrade\r\n"+
		"Sec-WebSocket-Accept: %s\r\n\r\n", accept)
	if _, err := bufrw.WriteString(handshake); err != nil {
		return
	}
	_ = bufrw.Flush()

	sessionID := strings.TrimSpace(r.URL.Query().Get("session_id"))
	client := &wsClient{conn: conn, sessionID: sessionID}
	a.registerWSClient(client)
	defer a.unregisterWSClient(client)

	if sessionID != "" && a.gw != nil {
		if snap, err := a.gw.GetSnapshot(sessionID); err == nil {
			if data, err := json.Marshal(snap); err == nil {
				_ = client.writeFrame(0x1, data)
			}
		}
	}

	a.readWSFrames(context.WithoutCancel(r.Context()), client, bufrw.Reader, sessionID)
}

func (a *WebAdapter) readWSFrames(ctx context.Context, client *wsClient, r *bufio.Reader, defaultSessionID string) {
	for {
		header := make([]byte, 2)
		if _, err := io.ReadFull(r, header); err != nil {
			return
		}

		fin := header[0]&0x80 != 0
		opcode := header[0] & 0x0F
		masked := header[1]&0x80 != 0
		payloadLen := uint64(header[1] & 0x7F)

		if opcode == 0x8 {
			return
		}

		if payloadLen == 126 {
			ext := make([]byte, 2)
			if _, err := io.ReadFull(r, ext); err != nil {
				return
			}
			payloadLen = uint64(binary.BigEndian.Uint16(ext))
		} else if payloadLen == 127 {
			ext := make([]byte, 8)
			if _, err := io.ReadFull(r, ext); err != nil {
				return
			}
			payloadLen = binary.BigEndian.Uint64(ext)
		}

		if payloadLen > maxWSFrameBytes {
			return
		}

		maskKey := make([]byte, 4)
		if masked {
			if _, err := io.ReadFull(r, maskKey); err != nil {
				return
			}
		}

		payload := make([]byte, payloadLen)
		if _, err := io.ReadFull(r, payload); err != nil {
			return
		}

		if masked {
			for i := uint64(0); i < payloadLen; i++ {
				payload[i] ^= maskKey[i%4]
			}
		}

		if opcode == 0x9 {
			if err := client.writeFrame(0xA, payload); err != nil {
				return
			}
			continue
		}

		if opcode == 0x1 && fin {
			a.handleIncomingWSMessage(ctx, payload, defaultSessionID)
		}
	}
}

func (a *WebAdapter) handleIncomingWSMessage(ctx context.Context, payload []byte, defaultSessionID string) {
	if a.gw == nil {
		return
	}
	var raw map[string]interface{}
	if err := json.Unmarshal(payload, &raw); err != nil {
		return
	}

	msgType, _ := raw["type"].(string)
	switch strings.ToLower(msgType) {
	case "turn", "prompt":
		prompt, _ := raw["prompt"].(string)
		sessID, _ := raw["session_id"].(string)
		if sessID == "" {
			sessID = defaultSessionID
		}
		if sessID == "" {
			sessID = uuid.NewString()
		}
		if prompt != "" {
			googleconnector.RegisterSessionAuthHandler(sessID, NewWebSessionAuthHandler(a, sessID))
			req := gateway.InboundTurnRequest{
				SessionID: sessID,
				Channel:   gateway.ClientTypeWeb,
				Prompt:    prompt,
			}
			eventCh, _, err := a.gw.SubmitTurn(ctx, req)
			if err != nil {
				googleconnector.UnregisterSessionAuthHandler(sessID)
			} else {
				go func() {
					defer googleconnector.UnregisterSessionAuthHandler(sessID)
					for range eventCh {
					}
				}()
			}
		}

	case "cancel":
		sessID, _ := raw["session_id"].(string)
		if sessID == "" {
			sessID = defaultSessionID
		}
		if sessID != "" {
			_ = a.gw.CancelTurn(ctx, sessID)
		}

	case "retry":
		sessID, _ := raw["session_id"].(string)
		if sessID == "" {
			sessID = defaultSessionID
		}
		if sessID != "" {
			googleconnector.RegisterSessionAuthHandler(sessID, NewWebSessionAuthHandler(a, sessID))
			eventCh, err := a.gw.RetryTurn(ctx, sessID)
			if err != nil {
				googleconnector.UnregisterSessionAuthHandler(sessID)
				return
			}
			go func() {
				defer googleconnector.UnregisterSessionAuthHandler(sessID)
				for range eventCh {
				}
			}()
		}

	case "hitl", "approval":
		reqID, _ := raw["request_id"].(string)
		approved, _ := raw["approved"].(bool)
		sessID, _ := raw["session_id"].(string)
		if sessID == "" {
			sessID = defaultSessionID
		}
		feedback, _ := raw["user_feedback"].(string)
		if feedback == "" {
			feedback, _ = raw["feedback"].(string)
		}
		secret, _ := raw["secret"].(string)
		if reqID != "" {
			_ = a.gw.RespondHITL(ctx, gateway.HITLResponse{
				RequestID:    reqID,
				SessionID:    sessID,
				Approved:     approved,
				UserFeedback: feedback,
				Secret:       secret,
				RespondedAt:  time.Now().UTC(),
			})
		}
	}
}

func (a *WebAdapter) registerWSClient(client *wsClient) {
	a.clientsMu.Lock()
	defer a.clientsMu.Unlock()

	if client.sessionID != "" {
		if _, exists := a.wsClients[client.sessionID]; !exists {
			a.wsClients[client.sessionID] = make(map[*wsClient]struct{})
		}
		a.wsClients[client.sessionID][client] = struct{}{}
	} else {
		a.allWS[client] = struct{}{}
	}
}

func (a *WebAdapter) unregisterWSClient(client *wsClient) {
	a.clientsMu.Lock()
	defer a.clientsMu.Unlock()

	if client.sessionID != "" {
		if set, exists := a.wsClients[client.sessionID]; exists {
			delete(set, client)
			if len(set) == 0 {
				delete(a.wsClients, client.sessionID)
			}
		}
	}
	delete(a.allWS, client)
}

func (a *WebAdapter) broadcastWS(ev gateway.OutboundEvent) {
	data, err := json.Marshal(ev)
	if err != nil {
		return
	}

	a.clientsMu.RLock()
	var targets []*wsClient
	if ev.SessionID != "" {
		if set, exists := a.wsClients[ev.SessionID]; exists {
			for c := range set {
				targets = append(targets, c)
			}
		}
	}
	for c := range a.allWS {
		targets = append(targets, c)
	}
	a.clientsMu.RUnlock()

	for _, c := range targets {
		if err := c.writeFrame(0x1, data); err != nil {
			a.unregisterWSClient(c)
			_ = c.conn.Close()
		}
	}
}

// writeWSFrame writes an unmasked server-to-client WebSocket frame.
func writeWSFrame(w io.Writer, opcode byte, payload []byte) error {
	length := len(payload)
	var header []byte

	if length <= 125 {
		header = []byte{0x80 | opcode, byte(length)}
	} else if length <= 65535 {
		header = make([]byte, 4)
		header[0] = 0x80 | opcode
		header[1] = 126
		binary.BigEndian.PutUint16(header[2:4], uint16(length))
	} else {
		header = make([]byte, 10)
		header[0] = 0x80 | opcode
		header[1] = 127
		binary.BigEndian.PutUint64(header[2:10], uint64(length))
	}

	if _, err := w.Write(header); err != nil {
		return err
	}
	_, err := w.Write(payload)
	return err
}
