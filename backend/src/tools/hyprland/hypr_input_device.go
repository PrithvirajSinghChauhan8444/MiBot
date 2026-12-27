package hyprland

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/unix"
)

const (
	evSyn = 0
	evKey = 1
	evRel = 2

	relX      = 0
	relY      = 1
	relHWheel = 6
	relWheel  = 8
	synReport = 0
	busUSB    = 0x03

	uiDevCreate = 0x5501 // _IO('U', 1)
	uiDevSetup  = 0x405c5503
	uiSetEvBit  = 0x40045564
	uiSetKeyBit = 0x40045565
	uiSetRelBit = 0x40045566
)

type inputID struct {
	BusType uint16
	Vendor  uint16
	Product uint16
	Version uint16
}

type uinputSetup struct {
	ID           inputID
	Name         [80]byte
	FFEffectsMax uint32
}

type inputEvent struct {
	Time  unix.Timeval
	Type  uint16
	Code  uint16
	Value int32
}

// inputInjector owns a lazily-created virtual uinput keyboard/mouse device.
// One instance is shared by the Hyprland input tools in a process.
type inputInjector struct {
	mu    sync.Mutex
	fd    int
	ready bool
}

func newInputInjector() *inputInjector {
	return &inputInjector{fd: -1}
}

func (in *inputInjector) ensureLocked() error {
	if in.ready {
		return nil
	}
	fd, err := unix.Open("/dev/uinput", unix.O_WRONLY|unix.O_NONBLOCK, 0)
	if err != nil {
		return fmt.Errorf("open /dev/uinput failed (need write access to /dev/uinput for local mouse/keyboard fallback): %w", err)
	}
	if err := setupVirtualInput(fd); err != nil {
		_ = unix.Close(fd)
		return err
	}
	in.fd = fd
	in.ready = true
	// Give the compositor a moment to discover the new input device before events arrive.
	time.Sleep(350 * time.Millisecond)
	return nil
}

func setupVirtualInput(fd int) error {
	if err := unix.IoctlSetInt(fd, uiSetEvBit, evKey); err != nil {
		return fmt.Errorf("uinput EV_KEY setup failed: %w", err)
	}
	if err := unix.IoctlSetInt(fd, uiSetEvBit, evRel); err != nil {
		return fmt.Errorf("uinput EV_REL setup failed: %w", err)
	}
	if err := unix.IoctlSetInt(fd, uiSetEvBit, evSyn); err != nil {
		return fmt.Errorf("uinput EV_SYN setup failed: %w", err)
	}
	for code := 1; code <= 127; code++ {
		if err := unix.IoctlSetInt(fd, uiSetKeyBit, code); err != nil {
			return fmt.Errorf("uinput key bit %d failed: %w", code, err)
		}
	}
	for _, button := range []int{btnLeft, btnRight, btnMiddle} {
		if err := unix.IoctlSetInt(fd, uiSetKeyBit, button); err != nil {
			return fmt.Errorf("uinput button bit %d failed: %w", button, err)
		}
	}
	for _, axis := range []int{relX, relY, relWheel, relHWheel} {
		if err := unix.IoctlSetInt(fd, uiSetRelBit, axis); err != nil {
			return fmt.Errorf("uinput rel bit %d failed: %w", axis, err)
		}
	}

	var setup uinputSetup
	setup.ID = inputID{BusType: busUSB, Vendor: 0x1d6b, Product: 0x0101, Version: 1}
	copy(setup.Name[:], "assistant-uinput-input")
	if _, _, errno := syscall.Syscall(
		syscall.SYS_IOCTL, uintptr(fd), uintptr(uiDevSetup), uintptr(unsafe.Pointer(&setup)),
	); errno != 0 {
		return fmt.Errorf("uinput UI_DEV_SETUP failed: %w", errno)
	}
	if _, _, errno := syscall.Syscall(syscall.SYS_IOCTL, uintptr(fd), uintptr(uiDevCreate), 0); errno != 0 {
		return fmt.Errorf("uinput UI_DEV_CREATE failed: %w", errno)
	}
	return nil
}

func (in *inputInjector) emitLocked(evType, code uint16, value int32) error {
	ev := inputEvent{Type: evType, Code: code, Value: value}
	buf := unsafe.Slice((*byte)(unsafe.Pointer(&ev)), int(unsafe.Sizeof(ev)))
	if _, err := unix.Write(in.fd, buf); err != nil {
		return fmt.Errorf("uinput write failed: %w", err)
	}
	return nil
}

func (in *inputInjector) synLocked() error {
	return in.emitLocked(evSyn, synReport, 0)
}

func (in *inputInjector) moveRelative(ctx context.Context, dx, dy int) error {
	in.mu.Lock()
	defer in.mu.Unlock()
	if err := in.ensureLocked(); err != nil {
		return err
	}
	return in.moveRelativeLocked(dx, dy)
}

func (in *inputInjector) moveRelativeLocked(dx, dy int) error {
	if dx != 0 {
		if err := in.emitLocked(evRel, relX, int32(dx)); err != nil {
			return err
		}
	}
	if dy != 0 {
		if err := in.emitLocked(evRel, relY, int32(dy)); err != nil {
			return err
		}
	}
	return in.synLocked()
}

func (in *inputInjector) moveAbsolute(ctx context.Context, x, y int) error {
	curX, curY, err := cursorPosition(ctx)
	if err != nil {
		return err
	}
	return in.moveRelative(ctx, x-curX, y-curY)
}

func (in *inputInjector) click(button string, count int) error {
	buttonCode, err := resolveMouseButton(button)
	if err != nil {
		return err
	}
	in.mu.Lock()
	defer in.mu.Unlock()
	if err := in.ensureLocked(); err != nil {
		return err
	}
	for i := 0; i < count; i++ {
		if err := in.emitLocked(evKey, buttonCode, 1); err != nil {
			return err
		}
		if err := in.synLocked(); err != nil {
			return err
		}
		time.Sleep(25 * time.Millisecond)
		if err := in.emitLocked(evKey, buttonCode, 0); err != nil {
			return err
		}
		if err := in.synLocked(); err != nil {
			return err
		}
		if i+1 < count {
			time.Sleep(60 * time.Millisecond)
		}
	}
	return nil
}

func (in *inputInjector) scroll(direction string, amount int) error {
	axis, value, err := resolveScroll(direction, amount)
	if err != nil {
		return err
	}
	in.mu.Lock()
	defer in.mu.Unlock()
	if err := in.ensureLocked(); err != nil {
		return err
	}
	if err := in.emitLocked(evRel, axis, value); err != nil {
		return err
	}
	return in.synLocked()
}

func (in *inputInjector) typeText(text string) error {
	strokes, err := buildKeystrokes(text)
	if err != nil {
		return err
	}
	in.mu.Lock()
	defer in.mu.Unlock()
	if err := in.ensureLocked(); err != nil {
		return err
	}
	for _, ks := range strokes {
		if err := in.pressKeystrokeLocked(ks); err != nil {
			return err
		}
	}
	return nil
}

func (in *inputInjector) keyCombo(combo string) error {
	modifiers, keyCode, err := parseKeyCombo(combo)
	if err != nil {
		return err
	}
	in.mu.Lock()
	defer in.mu.Unlock()
	if err := in.ensureLocked(); err != nil {
		return err
	}
	for _, mod := range modifiers {
		if err := in.emitLocked(evKey, mod, 1); err != nil {
			return err
		}
	}
	if len(modifiers) > 0 {
		if err := in.synLocked(); err != nil {
			return err
		}
		time.Sleep(15 * time.Millisecond)
	}
	if err := in.emitLocked(evKey, keyCode, 1); err != nil {
		return err
	}
	if err := in.synLocked(); err != nil {
		return err
	}
	time.Sleep(20 * time.Millisecond)
	if err := in.emitLocked(evKey, keyCode, 0); err != nil {
		return err
	}
	for i := len(modifiers) - 1; i >= 0; i-- {
		if err := in.emitLocked(evKey, modifiers[i], 0); err != nil {
			return err
		}
	}
	return in.synLocked()
}

func (in *inputInjector) pressKeystrokeLocked(ks keystroke) error {
	if ks.shift {
		if err := in.emitLocked(evKey, keyLeftShift, 1); err != nil {
			return err
		}
	}
	if err := in.emitLocked(evKey, ks.code, 1); err != nil {
		return err
	}
	if err := in.synLocked(); err != nil {
		return err
	}
	time.Sleep(8 * time.Millisecond)
	if err := in.emitLocked(evKey, ks.code, 0); err != nil {
		return err
	}
	if ks.shift {
		if err := in.emitLocked(evKey, keyLeftShift, 0); err != nil {
			return err
		}
	}
	if err := in.synLocked(); err != nil {
		return err
	}
	time.Sleep(8 * time.Millisecond)
	return nil
}

func resolveMouseButton(button string) (uint16, error) {
	switch strings.ToLower(strings.TrimSpace(button)) {
	case "", "left":
		return btnLeft, nil
	case "right":
		return btnRight, nil
	case "middle":
		return btnMiddle, nil
	default:
		return 0, fmt.Errorf("unsupported mouse button %q (use left, right, or middle)", button)
	}
}

func resolveScroll(direction string, amount int) (uint16, int32, error) {
	if amount < 1 || amount > 20 {
		return 0, 0, fmt.Errorf("scroll amount must be between 1 and 20")
	}
	switch strings.ToLower(strings.TrimSpace(direction)) {
	case "up":
		return relWheel, int32(amount), nil
	case "down":
		return relWheel, -int32(amount), nil
	case "right":
		return relHWheel, int32(amount), nil
	case "left":
		return relHWheel, -int32(amount), nil
	default:
		return 0, 0, fmt.Errorf("unsupported scroll direction %q (use up, down, left, or right)", direction)
	}
}

func cursorPosition(ctx context.Context) (int, int, error) {
	out, err := executeHyprctl(ctx, "cursorpos")
	if err != nil {
		return 0, 0, fmt.Errorf("failed to read cursor position: %w", err)
	}
	parts := strings.Split(strings.TrimSpace(out), ",")
	if len(parts) != 2 {
		return 0, 0, fmt.Errorf("unexpected hyprctl cursorpos output: %q", out)
	}
	x, err := strconv.Atoi(strings.TrimSpace(parts[0]))
	if err != nil {
		return 0, 0, fmt.Errorf("invalid cursor x coordinate in %q: %w", out, err)
	}
	y, err := strconv.Atoi(strings.TrimSpace(parts[1]))
	if err != nil {
		return 0, 0, fmt.Errorf("invalid cursor y coordinate in %q: %w", out, err)
	}
	return x, y, nil
}
