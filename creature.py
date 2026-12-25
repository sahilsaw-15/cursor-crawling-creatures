"""Creatures that chase your mouse across every screen.

Install once:  python -m pip install PySide6
Run:           python creature.py
Stop:          close the picker window, or press Ctrl+C in the terminal
"""
import json
import os
import signal
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAGES = HERE / "creatures"          # the picker, the creatures and their colors
SAVED = HERE / "my_creatures.json"  # your creatures from last time

# Use real screen pixels, so that screens with different zoom levels line up.
os.environ["QT_ENABLE_HIGHDPI_SCALING"] = "0"
# Windows would otherwise freeze the picker, because the see-through window covers it.
os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = (
    os.environ.get("QTWEBENGINE_CHROMIUM_FLAGS", "") + " --disable-features=CalculateNativeWinOcclusion"
)

try:
    from PySide6.QtCore import QObject, Qt, QThread, QTimer, QUrl, Signal, Slot
    from PySide6.QtGui import QCursor
    from PySide6.QtWebChannel import QWebChannel
    from PySide6.QtWebEngineCore import QWebEnginePage, QWebEngineProfile
    from PySide6.QtWebEngineWidgets import QWebEngineView
    from PySide6.QtWidgets import QApplication
except ImportError as error:
    sys.exit(f'PySide6 could not be loaded ({error}).\nInstall it with this command, then run creature.py again:\n\n  & "{sys.executable}" -m pip install PySide6\n')


class Page(QWebEnginePage):
    """A page that prints its errors in the terminal."""

    def javaScriptConsoleMessage(self, level, message, line, source):
        if level == QWebEnginePage.JavaScriptConsoleMessageLevel.ErrorMessageLevel:
            print(f"{source.rsplit('/', 1)[-1]}:{line}: {message}", file=sys.stderr)


class Wheel(QThread):
    """Notices scrolling and clicking anywhere in Windows. It only listens, so every other app still gets them."""

    scrolled = Signal()
    clicked = Signal()

    def run(self):
        import ctypes
        from ctypes import wintypes as w

        user = ctypes.WinDLL("user32", use_last_error=True)

        class Device(ctypes.Structure):
            _fields_ = [("page", w.USHORT), ("usage", w.USHORT), ("flags", w.DWORD), ("window", w.HWND)]

        class Header(ctypes.Structure):
            _fields_ = [("type", w.DWORD), ("size", w.DWORD), ("device", w.HANDLE), ("wparam", w.WPARAM)]

        class Mouse(ctypes.Structure):
            _fields_ = [("header", Header), ("flags", w.USHORT), ("pad", w.USHORT), ("buttons", w.USHORT), ("data", w.USHORT),
                        ("raw", w.ULONG), ("x", w.LONG), ("y", w.LONG), ("extra", w.ULONG)]

        user.CreateWindowExW.restype = w.HWND
        user.CreateWindowExW.argtypes = [w.DWORD, w.LPCWSTR, w.LPCWSTR, w.DWORD] + [ctypes.c_int] * 4 + [w.HWND, w.HMENU, w.HINSTANCE, w.LPVOID]
        user.RegisterRawInputDevices.argtypes = [ctypes.POINTER(Device), w.UINT, w.UINT]
        user.GetRawInputData.argtypes = [w.LPARAM, w.UINT, w.LPVOID, ctypes.POINTER(w.UINT), w.UINT]
        user.GetRawInputData.restype = w.UINT
        user.GetMessageW.argtypes = [ctypes.POINTER(w.MSG), w.HWND, w.UINT, w.UINT]
        user.DispatchMessageW.argtypes = [ctypes.POINTER(w.MSG)]
        user.DispatchMessageW.restype = w.LPARAM

        window = user.CreateWindowExW(0, "STATIC", "creature wheel", 0, 0, 0, 0, 0, w.HWND(-3), None, None, None)  # -3: a window nobody sees
        mouse = Device(1, 2, 0x100, window)  # 0x100: also while other apps are in front
        if not window or not user.RegisterRawInputDevices(ctypes.byref(mouse), 1, ctypes.sizeof(Device)):
            print(f"The dragon cannot notice scrolling (Windows error {ctypes.get_last_error()}).", file=sys.stderr)
            return
        message, event = w.MSG(), Mouse()
        while user.GetMessageW(ctypes.byref(message), None, 0, 0) > 0:
            if message.message == 0x00FF:  # WM_INPUT
                size = w.UINT(ctypes.sizeof(event))
                got = user.GetRawInputData(message.lParam, 0x10000003, ctypes.byref(event), ctypes.byref(size), ctypes.sizeof(Header))
                if got == ctypes.sizeof(event) and event.header.type == 0:
                    if event.buttons & 0x0C00:  # wheel, or wheel tilted sideways
                        self.scrolled.emit()
                    if event.buttons & 0x0001:  # left button pressed
                        self.clicked.emit()
            user.DispatchMessageW(ctypes.byref(message))


def zoom_of(screen):
    return screen.logicalDotsPerInch() / 96


class Overlay(QWebEngineView):
    """A see-through window over the screen with the mouse. Clicks go straight through it.

    It covers one screen at a time, because a window across two screens stutters when they differ in speed or zoom.
    """

    def __init__(self, screen):
        super().__init__()
        self.profile = QWebEngineProfile(QApplication.instance())  # its own zoom level and process, apart from the picker
        self.setPage(Page(self.profile, self))
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint | Qt.WindowType.WindowStaysOnTopHint | Qt.WindowType.Tool
            | Qt.WindowType.WindowTransparentForInput | Qt.WindowType.WindowDoesNotAcceptFocus
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
        self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating)
        self.page().setBackgroundColor(Qt.GlobalColor.transparent)
        self.creatures, self.ready, self.mouse, self.waiting = [], False, None, 0
        self.cover(screen)
        self.loadFinished.connect(self.start)
        self.load(QUrl.fromLocalFile(str(PAGES / "overlay.html")))
        self.timer = QTimer(self, interval=8, timerType=Qt.TimerType.PreciseTimer, timeout=self.follow)
        self.timer.start()

    def cover(self, screen):
        self.area, self.zoom = screen.geometry(), zoom_of(screen)
        # One pixel short: Windows can draw a window that fills the screen exactly as solid black.
        self.setGeometry(self.area.adjusted(0, 0, 0, -1))
        self.setZoomFactor(self.zoom)

    def start(self):
        self.setZoomFactor(self.zoom)  # loading a page resets it
        self.ready = True
        self.put(self.creatures)

    def put(self, creatures):
        self.creatures = creatures
        if self.ready:
            self.follow()
            self.page().runJavaScript(f"setCreatures({json.dumps(creatures)})")
            self.setVisible(bool(creatures))

    def follow(self):
        screen = QApplication.screenAt(QCursor.pos())
        if self.ready and screen and (screen.geometry() != self.area or zoom_of(screen) != self.zoom):
            self.waiting += 1
            if self.waiting > 12:  # the mouse has stayed there for a moment, so take the creatures along
                left, top, zoom = self.area.x(), self.area.y(), self.zoom
                self.cover(screen)
                self.page().runJavaScript(
                    f"changeScreen({left - self.area.x()}, {top - self.area.y()}, {zoom}, {self.zoom}, "
                    f"{self.area.width() / self.zoom}, {self.area.height() / self.zoom})"
                )
        else:
            self.waiting = 0
        spot = QCursor.pos() - self.area.topLeft()
        if self.ready and spot != self.mouse:
            self.mouse = spot
            self.page().runJavaScript(f"setMouse({spot.x() / self.zoom}, {spot.y() / self.zoom})")

    @Slot()
    def scrolled(self):
        if self.ready:
            self.page().runJavaScript("scrolled()")

    @Slot()
    def clicked(self):
        if self.ready:
            self.page().runJavaScript("clicked()")


class Desk(QObject):
    """What the picker page can ask for."""

    def __init__(self, overlay):
        super().__init__()
        self.overlay = overlay

    @Slot(result=str)
    def load(self):
        try:
            saved = json.loads(SAVED.read_text("utf-8"))
        except (OSError, ValueError):
            saved = {}
        return json.dumps(saved if isinstance(saved, dict) else {})

    @Slot(str)
    def save(self, text):
        self.overlay.put(json.loads(text)["out"])
        try:
            SAVED.write_text(text, "utf-8")
        except OSError as error:
            print(f"Could not save your creatures: {error}", file=sys.stderr)


class Picker(QWebEngineView):
    """The window where you choose creatures. Closing it stops everything."""

    def __init__(self, screen, desk):
        super().__init__()
        self.setPage(Page(self))
        self.setWindowTitle("Pick your creatures")
        zoom, room = zoom_of(screen), screen.availableGeometry()
        self.resize(min(int(1300 * zoom), room.width() * 9 // 10), min(int(900 * zoom), room.height() * 9 // 10))
        self.move(room.center() - self.rect().center())
        self.channel = QWebChannel(self)
        self.channel.registerObject("desk", desk)
        self.page().setWebChannel(self.channel)
        self.loadFinished.connect(self.fit)
        self.load(QUrl.fromLocalFile(str(PAGES / "index.html")))

    def fit(self):
        self.setZoomFactor(zoom_of(self.screen()))

    def moveEvent(self, event):
        super().moveEvent(event)
        self.fit()  # screens can have different zoom levels

    def closeEvent(self, event):
        super().closeEvent(event)
        QApplication.quit()


def main():
    if not (PAGES / "overlay.html").exists():
        sys.exit(f"The folder {PAGES} is missing. It has to sit next to creature.py.")
    signal.signal(signal.SIGINT, signal.SIG_DFL)  # Ctrl+C stops at once
    app = QApplication(sys.argv)
    app.setQuitOnLastWindowClosed(False)
    overlay = Overlay(app.primaryScreen())
    desk = Desk(overlay)
    picker = Picker(app.primaryScreen(), desk)
    picker.show()
    wheel = Wheel()
    if sys.platform == "win32":
        wheel.scrolled.connect(overlay.scrolled, Qt.ConnectionType.QueuedConnection)
        wheel.clicked.connect(overlay.clicked, Qt.ConnectionType.QueuedConnection)
        wheel.start()
    print("Creatures are ready. Minimize the picker to keep them, close it to stop.")
    code = app.exec()
    # Let go of the pages before Qt shuts down.
    overlay.timer.stop()
    overlay.page().deleteLater()
    picker.page().deleteLater()
    app.processEvents()
    wheel.terminate()  # it is waiting for the next mouse event
    wheel.wait(1000)
    return code


if __name__ == "__main__":
    sys.exit(main())
