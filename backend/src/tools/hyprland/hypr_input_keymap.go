package hyprland

import (
	"fmt"
	"strings"
)

// Linux evdev key codes used for ASCII text and named shortcut keys.
const (
	keyEsc = 1
	key1   = 2
	key0   = 11

	keyMinus      = 12
	keyEqual      = 13
	keyBackspace  = 14
	keyTab        = 15
	keyQ          = 16
	keyLeftBrace  = 26
	keyRightBrace = 27
	keyEnter      = 28
	keyLeftCtrl   = 29
	keyA          = 30
	keyL          = 38
	keySemicolon  = 39
	keyApostrophe = 40
	keyGrave      = 41
	keyLeftShift  = 42
	keyBackslash  = 43
	keyZ          = 44
	keyM          = 50
	keyComma      = 51
	keyDot        = 52
	keySlash      = 53
	keyRightShift = 54
	keyLeftAlt    = 56
	keySpace      = 57
	keyF1         = 59
	keyF10        = 68
	keyF11        = 87
	keyF12        = 88
	keyRightCtrl  = 97
	keyRightAlt   = 100
	keyHome       = 102
	keyUp         = 103
	keyPageUp     = 104
	keyLeft       = 105
	keyRight      = 106
	keyEnd        = 107
	keyDown       = 108
	keyPageDown   = 109
	keyInsert     = 110
	keyDelete     = 111
	keyLeftMeta   = 125
	keyRightMeta  = 126

	btnLeft   = 0x110
	btnRight  = 0x111
	btnMiddle = 0x112
)

type keystroke struct {
	code  uint16
	shift bool
}

var letterKeyCodes = map[rune]uint16{
	'a': keyA, 'b': 48, 'c': 46, 'd': 32, 'e': 18, 'f': 33, 'g': 34,
	'h': 35, 'i': 23, 'j': 36, 'k': 37, 'l': keyL, 'm': keyM, 'n': 49,
	'o': 24, 'p': 25, 'q': keyQ, 'r': 19, 's': 31, 't': 20, 'u': 22,
	'v': 47, 'w': 17, 'x': 45, 'y': 21, 'z': keyZ,
}

var digitKeyCodes = map[rune]uint16{
	'1': key1, '2': key1 + 1, '3': key1 + 2, '4': key1 + 3, '5': key1 + 4,
	'6': key1 + 5, '7': key1 + 6, '8': key1 + 7, '9': key1 + 8, '0': key0,
}

var shiftedSymbols = map[rune]keystroke{
	'!': {key1, true}, '@': {key1 + 1, true}, '#': {key1 + 2, true},
	'$': {key1 + 3, true}, '%': {key1 + 4, true}, '^': {key1 + 5, true},
	'&': {key1 + 6, true}, '*': {key1 + 7, true}, '(': {key1 + 8, true},
	')': {key0, true}, '_': {keyMinus, true}, '+': {keyEqual, true},
	'{': {keyLeftBrace, true}, '}': {keyRightBrace, true}, ':': {keySemicolon, true},
	'"': {keyApostrophe, true}, '~': {keyGrave, true}, '|': {keyBackslash, true},
	'<': {keyComma, true}, '>': {keyDot, true}, '?': {keySlash, true},
}

var plainSymbols = map[rune]uint16{
	'-': keyMinus, '=': keyEqual, '[': keyLeftBrace, ']': keyRightBrace,
	';': keySemicolon, '\'': keyApostrophe, '`': keyGrave, '\\': keyBackslash,
	',': keyComma, '.': keyDot, '/': keySlash, ' ': keySpace,
}

var modifierKeyCodes = map[string]uint16{
	"ctrl": keyLeftCtrl, "control": keyLeftCtrl,
	"alt": keyLeftAlt, "option": keyLeftAlt,
	"shift": keyLeftShift,
	"super": keyLeftMeta, "meta": keyLeftMeta, "win": keyLeftMeta, "cmd": keyLeftMeta,
}

var namedKeyCodes = map[string]uint16{
	"return": keyEnter, "enter": keyEnter,
	"esc": keyEsc, "escape": keyEsc,
	"tab": keyTab, "backspace": keyBackspace, "delete": keyDelete, "del": keyDelete,
	"space": keySpace, "up": keyUp, "down": keyDown, "left": keyLeft, "right": keyRight,
	"home": keyHome, "end": keyEnd, "pageup": keyPageUp, "page_up": keyPageUp,
	"pagedown": keyPageDown, "page_down": keyPageDown, "insert": keyInsert,
	"f1": keyF1, "f2": keyF1 + 1, "f3": keyF1 + 2, "f4": keyF1 + 3, "f5": keyF1 + 4,
	"f6": keyF1 + 5, "f7": keyF1 + 6, "f8": keyF1 + 7, "f9": keyF1 + 8, "f10": keyF10,
	"f11": keyF11, "f12": keyF12,
}

func keystrokeForRune(r rune) (keystroke, error) {
	if r >= 'a' && r <= 'z' {
		return keystroke{code: letterKeyCodes[r]}, nil
	}
	if r >= 'A' && r <= 'Z' {
		return keystroke{code: letterKeyCodes[r+('a'-'A')], shift: true}, nil
	}
	if code, ok := digitKeyCodes[r]; ok {
		return keystroke{code: code}, nil
	}
	if ks, ok := shiftedSymbols[r]; ok {
		return ks, nil
	}
	if code, ok := plainSymbols[r]; ok {
		return keystroke{code: code}, nil
	}
	switch r {
	case '\n', '\r':
		return keystroke{code: keyEnter}, nil
	case '\t':
		return keystroke{code: keyTab}, nil
	}
	return keystroke{}, fmt.Errorf("unsupported character %q: only US-layout ASCII is supported by uinput typing", r)
}

func buildKeystrokes(text string) ([]keystroke, error) {
	runes := []rune(text)
	if len(runes) == 0 {
		return nil, fmt.Errorf("text cannot be empty")
	}
	if len(runes) > 10000 {
		return nil, fmt.Errorf("text too long: %d characters exceeds limit of 10000", len(runes))
	}
	strokes := make([]keystroke, 0, len(runes))
	for i, r := range runes {
		if r == '\n' && i > 0 && runes[i-1] == '\r' {
			continue
		}
		ks, err := keystrokeForRune(r)
		if err != nil {
			return nil, err
		}
		strokes = append(strokes, ks)
	}
	return strokes, nil
}

func parseKeyCombo(combo string) ([]uint16, uint16, error) {
	raw := strings.TrimSpace(combo)
	if raw == "" {
		return nil, 0, fmt.Errorf("combo cannot be empty")
	}
	parts := strings.Split(raw, "+")
	keyToken := strings.ToLower(strings.TrimSpace(parts[len(parts)-1]))
	if keyToken == "" {
		return nil, 0, fmt.Errorf("missing key in combo %q", combo)
	}

	modifiers := make([]uint16, 0, len(parts)-1)
	for _, part := range parts[:len(parts)-1] {
		token := strings.ToLower(strings.TrimSpace(part))
		code, ok := modifierKeyCodes[token]
		if !ok {
			return nil, 0, fmt.Errorf("unknown modifier %q in combo %q", part, combo)
		}
		modifiers = append(modifiers, code)
	}

	keyCode, err := resolveKeyToken(keyToken)
	if err != nil {
		return nil, 0, err
	}
	return modifiers, keyCode, nil
}

func resolveKeyToken(token string) (uint16, error) {
	if code, ok := namedKeyCodes[token]; ok {
		return code, nil
	}
	if len([]rune(token)) == 1 {
		ks, err := keystrokeForRune([]rune(token)[0])
		if err != nil {
			return 0, err
		}
		return ks.code, nil
	}
	return 0, fmt.Errorf("unknown key %q", token)
}
