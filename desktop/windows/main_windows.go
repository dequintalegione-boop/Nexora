package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

const appURL = "https://dequintalegione-boop.github.io/Nexora/"

var (
	widgets = []struct {
		id     string
		height int32
	}{
		{"calendar", 335},
		{"quick-task", 215},
		{"timer", 230},
	}
	user32                    = syscall.NewLazyDLL("user32.dll")
	kernel32                  = syscall.NewLazyDLL("kernel32.dll")
	enumWindows               = user32.NewProc("EnumWindows")
	findWindowEx              = user32.NewProc("FindWindowExW")
	getWindow                 = user32.NewProc("GetWindow")
	getShellWindow            = user32.NewProc("GetShellWindow")
	isWindowVisible           = user32.NewProc("IsWindowVisible")
	getWindowText             = user32.NewProc("GetWindowTextW")
	getClassName              = user32.NewProc("GetClassNameW")
	isWindow                  = user32.NewProc("IsWindow")
	isIconic                  = user32.NewProc("IsIconic")
	showWindowAsync           = user32.NewProc("ShowWindowAsync")
	getForegroundWindow       = user32.NewProc("GetForegroundWindow")
	getWindowThreadProcessID  = user32.NewProc("GetWindowThreadProcessId")
	getWindowLong             = user32.NewProc("GetWindowLongW")
	setWindowLong             = user32.NewProc("SetWindowLongW")
	setWindowPos              = user32.NewProc("SetWindowPos")
	systemParametersInfo      = user32.NewProc("SystemParametersInfoW")
	setProcessDPIAware        = user32.NewProc("SetProcessDPIAware")
	messageBox                = user32.NewProc("MessageBoxW")
	openProcess               = kernel32.NewProc("OpenProcess")
	closeHandle               = kernel32.NewProc("CloseHandle")
	queryFullProcessImageName = kernel32.NewProc("QueryFullProcessImageNameW")
	createMutex               = kernel32.NewProc("CreateMutexW")
	setLastError              = kernel32.NewProc("SetLastError")
)

const (
	windowPositionNoSize       = 0x0001
	windowPositionNoMove       = 0x0002
	windowPositionNoActivate   = 0x0010
	windowPositionFrameChanged = 0x0020
	windowPositionShow         = 0x0040
	windowPositionNoOwnerOrder = 0x0200
	hwndBottom                 = 1
	extendedStyleIndex         = ^uintptr(19) // GWL_EXSTYLE = -20
	styleIndex                 = ^uintptr(15) // GWL_STYLE = -16
	toolWindowStyle            = 0x00000080
	appWindowStyle             = 0x00040000
	minimizeBoxStyle           = 0x00020000
	maximizeBoxStyle           = 0x00010000
)

type rect struct{ left, top, right, bottom int32 }

func utf16(s string) *uint16 {
	value, err := syscall.UTF16PtrFromString(s)
	if err != nil {
		return nil
	}
	return value
}

func showMessage(message string, style uintptr) {
	messageBox.Call(0, uintptr(unsafe.Pointer(utf16(message))), uintptr(unsafe.Pointer(utf16("Nexora"))), style)
}

func edgeExecutable() (string, error) {
	for _, variable := range []string{"ProgramFiles(x86)", "ProgramFiles", "LocalAppData"} {
		root := os.Getenv(variable)
		if root == "" {
			continue
		}
		candidate := filepath.Join(root, "Microsoft", "Edge", "Application", "msedge.exe")
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			return candidate, nil
		}
	}
	return "", errors.New("Установите Microsoft Edge, затем снова запустите виджеты.")
}

func profileDirectory(explicit string) (string, error) {
	root := filepath.Join(os.Getenv("LocalAppData"), "Microsoft", "Edge", "User Data")
	profile := explicit
	if profile == "" {
		data, err := os.ReadFile(filepath.Join(root, "Local State"))
		if err != nil {
			return "", errors.New("Сначала откройте Nexora в Microsoft Edge под своим профилем.")
		}
		var state struct {
			Profile struct {
				LastUsed string `json:"last_used"`
			} `json:"profile"`
		}
		if err := json.Unmarshal(data, &state); err != nil {
			return "", errors.New("Не удалось прочитать активный профиль Edge.")
		}
		profile = state.Profile.LastUsed
		if profile == "" {
			profile = "Default"
		}
	}
	if profile == "." || profile == ".." || strings.ContainsAny(profile, "/\\:") {
		return "", errors.New("Укажите имя папки существующего профиля Edge, например Default или Profile 1.")
	}
	if info, err := os.Stat(filepath.Join(root, profile, "Preferences")); err != nil || info.IsDir() {
		return "", errors.New("Профиль Edge не найден. Откройте нужный профиль перед запуском виджетов.")
	}
	return profile, nil
}

type windowSearch struct {
	prefix  string
	results map[string]uintptr
}

var (
	searchWindows            windowSearch
	findWidgetWindowCallback = syscall.NewCallback(findWidgetWindow)
)

func findWidgetWindows(token string) map[string]uintptr {
	searchWindows = windowSearch{
		prefix:  "Nexora Desktop " + token + " ",
		results: make(map[string]uintptr),
	}
	enumWindows.Call(findWidgetWindowCallback, 0)
	return searchWindows.results
}

func findWidgetWindow(hwnd, _ uintptr) uintptr {
	var title [256]uint16
	getWindowText.Call(hwnd, uintptr(unsafe.Pointer(&title[0])), uintptr(len(title)))
	value := syscall.UTF16ToString(title[:])
	if !strings.HasPrefix(value, searchWindows.prefix) || !isEdgeWindow(hwnd) {
		return 1
	}
	for _, widget := range widgets {
		expected := searchWindows.prefix + widget.id
		if value == expected || strings.HasPrefix(value, expected+" - ") {
			searchWindows.results[widget.id] = hwnd
		}
	}
	return 1
}

func isEdgeWindow(hwnd uintptr) bool {
	var pid uint32
	getWindowThreadProcessID.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	const processQueryLimitedInformation = 0x1000
	handle, _, _ := openProcess.Call(processQueryLimitedInformation, 0, uintptr(pid))
	if handle == 0 {
		return false
	}
	defer closeHandle.Call(handle)
	var path [1024]uint16
	size := uint32(len(path))
	if ok, _, _ := queryFullProcessImageName.Call(handle, 0, uintptr(unsafe.Pointer(&path[0])), uintptr(unsafe.Pointer(&size))); ok == 0 {
		return false
	}
	return strings.EqualFold(filepath.Base(syscall.UTF16ToString(path[:size])), "msedge.exe")
}

func workArea() rect {
	var bounds rect
	const getWorkArea = 0x0030
	if ok, _, _ := systemParametersInfo.Call(getWorkArea, 0, uintptr(unsafe.Pointer(&bounds)), 0); ok == 0 {
		return rect{0, 0, 1024, 720}
	}
	return bounds
}

func placeWindow(hwnd, insertAfter uintptr, x, y, width, height int32) {
	style, _, _ := getWindowLong.Call(hwnd, extendedStyleIndex)
	setWindowLong.Call(hwnd, extendedStyleIndex, (style|toolWindowStyle)&^appWindowStyle)
	style, _, _ = getWindowLong.Call(hwnd, styleIndex)
	setWindowLong.Call(hwnd, styleIndex, style&^(minimizeBoxStyle|maximizeBoxStyle))
	setWindowPos.Call(hwnd, insertAfter, uintptr(x), uintptr(y), uintptr(width), uintptr(height),
		windowPositionNoActivate|windowPositionFrameChanged|windowPositionShow|windowPositionNoOwnerOrder)
}

func desktopIsForeground(hwnd uintptr) bool {
	var name [64]uint16
	getClassName.Call(hwnd, uintptr(unsafe.Pointer(&name[0])), uintptr(len(name)))
	switch syscall.UTF16ToString(name[:]) {
	case "Progman", "WorkerW", "SHELLDLL_DefView":
		return true
	default:
		return false
	}
}

// Keep widgets immediately above Explorer's desktop window (and above wallpaper),
// while letting ordinary windows stay above the widgets.
func desktopLayer(handles map[string]uintptr) uintptr {
	desktopWindow = 0
	enumWindows.Call(findDesktopWindowCallback, 0)
	desktop := desktopWindow
	if desktop == 0 {
		desktop, _, _ = getShellWindow.Call()
	}
	if desktop == 0 {
		return hwndBottom
	}
	const previousWindow = 3
	const topmostStyle = 0x00000008
	for desktop != 0 {
		desktop, _, _ = getWindow.Call(desktop, previousWindow)
		if desktop == 0 {
			break
		}
		visible, _, _ := isWindowVisible.Call(desktop)
		style, _, _ := getWindowLong.Call(desktop, extendedStyleIndex)
		if visible == 0 || style&topmostStyle != 0 {
			continue
		}
		isWidget := false
		for _, handle := range handles {
			if handle == desktop {
				isWidget = true
				break
			}
		}
		if !isWidget {
			return desktop
		}
	}
	// With no visible app windows above Explorer, the desktop widgets can be first.
	return 0 // HWND_TOP
}

var (
	desktopWindow             uintptr
	findDesktopWindowCallback = syscall.NewCallback(findDesktopWindow)
)

func findDesktopWindow(hwnd, _ uintptr) uintptr {
	visible, _, _ := isWindowVisible.Call(hwnd)
	if visible == 0 {
		return 1
	}
	view, _, _ := findWindowEx.Call(hwnd, 0, uintptr(unsafe.Pointer(utf16("SHELLDLL_DefView"))), 0)
	if view == 0 {
		return 1
	}
	desktopWindow = hwnd
	return 0
}

func keepOnDesktop(handles map[string]uintptr) {
	ticker := time.NewTicker(400 * time.Millisecond)
	defer ticker.Stop()
	for range ticker.C {
		foreground, _, _ := getForegroundWindow.Call()
		desktopFocused := desktopIsForeground(foreground)
		layer := desktopLayer(handles)
		for id, hwnd := range handles {
			if exists, _, _ := isWindow.Call(hwnd); exists == 0 {
				delete(handles, id)
				continue
			}
			if hwnd == foreground {
				continue
			}
			minimized, _, _ := isIconic.Call(hwnd)
			visible, _, _ := isWindowVisible.Call(hwnd)
			if desktopFocused && (minimized != 0 || visible == 0) {
				const showNoActivate = 4
				showWindowAsync.Call(hwnd, showNoActivate)
			}
			setWindowPos.Call(hwnd, layer, 0, 0, 0, 0,
				windowPositionNoActivate|windowPositionNoMove|windowPositionNoSize|windowPositionNoOwnerOrder)
		}
		if len(handles) == 0 {
			return
		}
	}
}

func run() error {
	profileFlag := flag.String("profile-directory", "", "Edge profile directory")
	flag.Parse()

	setLastError.Call(0)
	mutex, _, result := createMutex.Call(0, 0, uintptr(unsafe.Pointer(utf16(`Local\NexoraDesktopWidgets`))))
	if mutex == 0 {
		return fmt.Errorf("Не удалось запустить виджеты: %w", result)
	}
	defer closeHandle.Call(mutex)
	const alreadyExists syscall.Errno = 183
	if result == alreadyExists {
		return errors.New("Виджеты Nexora уже запущены. Закройте их окна перед повторным запуском.")
	}
	edge, err := edgeExecutable()
	if err != nil {
		return err
	}
	profile, err := profileDirectory(*profileFlag)
	if err != nil {
		return err
	}
	var nonce [6]byte
	if _, err := rand.Read(nonce[:]); err != nil {
		return err
	}
	token := hex.EncodeToString(nonce[:])
	for _, widget := range widgets {
		url := appURL + "?desktop-widget=" + widget.id + "&desktop-instance=" + token
		command := exec.Command(edge, "--profile-directory="+profile, "--app="+url)
		if err := command.Start(); err != nil {
			return fmt.Errorf("Не удалось открыть окна Nexora в Edge: %w", err)
		}
		go func() { _ = command.Wait() }()
	}

	deadline := time.Now().Add(40 * time.Second)
	var handles map[string]uintptr
	for time.Now().Before(deadline) {
		handles = findWidgetWindows(token)
		if len(handles) == len(widgets) {
			break
		}
		time.Sleep(250 * time.Millisecond)
	}
	if len(handles) == 0 {
		return errors.New("Не удалось найти окна виджетов Nexora. Проверьте соединение и откройте опубликованную версию Nexora в Edge.")
	}

	area := workArea()
	layer := desktopLayer(handles)
	const gap int32 = 12
	columns := max(int32(1), min(int32(len(widgets)), (area.right-area.left-gap)/(260+gap)))
	width := min(int32(348), (area.right-area.left-gap)/columns-gap)
	rows := (int32(len(widgets)) + columns - 1) / columns
	rowHeight := min(int32(350), (area.bottom-area.top-gap)/rows)
	for index, widget := range widgets {
		if hwnd := handles[widget.id]; hwnd != 0 {
			column, row := int32(index)%columns, int32(index)/columns
			x := area.right - (columns-column)*(width+gap)
			y := area.top + gap + row*rowHeight
			placeWindow(hwnd, layer, x, y, width, min(widget.height, rowHeight-gap))
		}
	}
	if len(handles) != len(widgets) {
		showMessage("Открылась только часть виджетов Nexora. Закройте их окна и запустите программу ещё раз.", 0x30)
	}
	keepOnDesktop(handles)
	return nil
}

func main() {
	setProcessDPIAware.Call()
	if err := run(); err != nil {
		showMessage(err.Error(), 0x30)
	}
}
