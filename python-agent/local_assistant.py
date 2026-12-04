"""
VOXACT Local Accessibility & Partner Device Assistant
=====================================================
Runs ONLY on localhost (127.0.0.1:8765) for executing strictly allowlisted
Windows OS & browser actions safely on the local machine (for own-laptop
accessibility OR verified partner-device remote commands).

Pipeline:
  Audio capture -> VAD / Push-to-talk -> STT -> Intent parsing ->
  Safety Validation -> Allowlisted OS Action -> User Feedback

Allowed OS actions (strictly allowlisted, no arbitrary shell commands):
  - VOLUME_UP / VOLUME_DOWN         (Windows audio scalar +/- 5%)
  - BRIGHTNESS_UP / BRIGHTNESS_DOWN (Windows WMI brightness +/- 10%)
  - NEXT_TAB / PREV_TAB             (Ctrl+Tab / Ctrl+Shift+Tab in active browser)
  - CLOSE_TAB                       (Ctrl+W in active browser)
  - CREATE_FOLDER                   (Sanitized folder inside Desktop/VOXACT_Folders)

Usage (default HTTP bridge for the web UI):
  python python-agent/local_assistant.py

Optional offline microphone + Vosk STT mode (requires sounddevice + vosk):
  python python-agent/local_assistant.py --voice --vosk-model path/to/model
"""

import argparse
import ctypes
from ctypes import wintypes
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import subprocess
import sys
import time

ALLOWED_ACTIONS = {
    "VOLUME_UP",
    "VOLUME_DOWN",
    "BRIGHTNESS_UP",
    "BRIGHTNESS_DOWN",
    "NEXT_TAB",
    "PREV_TAB",
    "CLOSE_TAB",
    "CREATE_FOLDER",
}
VOLUME_STEP = 0.05
BRIGHTNESS_STEP = 10

# Windows SendInput constants (no external keyboard package required)
INPUT_KEYBOARD = 1
KEYEVENTF_KEYUP = 0x0002
VK_CONTROL = 0x11
VK_SHIFT = 0x10
VK_TAB = 0x09
VK_W = 0x57


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG),
        ("dy", wintypes.LONG),
        ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [
        ("uMsg", wintypes.DWORD),
        ("wParamL", wintypes.WORD),
        ("wParamH", wintypes.WORD),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [
        ("mi", MOUSEINPUT),
        ("ki", KEYBDINPUT),
        ("hi", HARDWAREINPUT),
    ]


class INPUT(ctypes.Structure):
    _fields_ = [("type", wintypes.DWORD), ("union", _INPUT_UNION)]


def send_hotkey(*vk_codes: int) -> None:
    """Send a strictly allowlisted keyboard shortcut via Windows SendInput."""
    if sys.platform != "win32":
        raise RuntimeError("Keyboard shortcuts require Windows")
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    inputs = []
    for vk in vk_codes:
        inputs.append(INPUT(type=INPUT_KEYBOARD, union=_INPUT_UNION(ki=KEYBDINPUT(wVk=vk))))
    for vk in reversed(vk_codes):
        inputs.append(
            INPUT(type=INPUT_KEYBOARD, union=_INPUT_UNION(ki=KEYBDINPUT(wVk=vk, dwFlags=KEYEVENTF_KEYUP)))
        )
    arr = (INPUT * len(inputs))(*inputs)
    sent = user32.SendInput(len(inputs), arr, ctypes.sizeof(INPUT))
    if sent != len(inputs):
        err = ctypes.get_last_error()
        if err == 5:
            raise RuntimeError(
                "Windows blocked keystroke to an elevated/protected window (focus Edge/Chrome or run local_assistant.py as Admin)"
            )
        raise RuntimeError(f"Windows SendInput failed (sent {sent}/{len(inputs)}, win32 error {err})")


def get_sandbox_root() -> Path:
    desktop = Path.home() / "Desktop"
    base = desktop if desktop.exists() else Path.home()
    root = (base / "VOXACT_Folders").resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def sanitize_folder_name(raw_name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9 _-]", "", (raw_name or "")).strip()
    cleaned = re.sub(r"\s+", "_", cleaned)
    return (cleaned or "VOXACT_New_Folder")[:40]


def create_safe_folder(raw_name: str) -> Path:
    sandbox_root = get_sandbox_root()
    folder_name = sanitize_folder_name(raw_name)
    target = (sandbox_root / folder_name).resolve()
    if target.parent != sandbox_root:
        raise ValueError("Rejected: invalid folder path")
    target.mkdir(parents=True, exist_ok=True)
    return target


def adjust_volume(direction: str) -> int:
    import comtypes
    from ctypes import POINTER, cast
    from comtypes import CLSCTX_ALL
    from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume

    comtypes.CoInitialize()
    try:
        device = AudioUtilities.GetSpeakers()
        if hasattr(device, "EndpointVolume"):
            iface = device.EndpointVolume
        else:
            raw = device.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
            iface = cast(raw, POINTER(IAudioEndpointVolume))
        current = float(iface.GetMasterVolumeLevelScalar())
        new_level = min(1.0, current + VOLUME_STEP) if direction == "VOLUME_UP" else max(0.0, current - VOLUME_STEP)
        iface.SetMasterVolumeLevelScalar(new_level, None)
        return int(round(new_level * 100))
    finally:
        comtypes.CoUninitialize()


def get_current_volume() -> int:
    import comtypes
    from ctypes import POINTER, cast
    from comtypes import CLSCTX_ALL
    from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume

    comtypes.CoInitialize()
    try:
        device = AudioUtilities.GetSpeakers()
        if hasattr(device, "EndpointVolume"):
            iface = device.EndpointVolume
        else:
            raw = device.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
            iface = cast(raw, POINTER(IAudioEndpointVolume))
        return int(round(float(iface.GetMasterVolumeLevelScalar()) * 100))
    finally:
        comtypes.CoUninitialize()


def get_current_brightness() -> int:
    """Read internal display brightness (0-100) via Windows WMI."""
    if sys.platform != "win32":
        raise RuntimeError("Brightness control requires Windows")
    proc = subprocess.run(
        [
            "powershell",
            "-NoProfile",
            "-Command",
            "(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightness).CurrentBrightness",
        ],
        capture_output=True,
        text=True,
        timeout=5,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        raise RuntimeError("Monitor brightness WMI interface unavailable on this display")
    return max(0, min(100, int(proc.stdout.strip().splitlines()[0])))


def adjust_brightness(direction: str) -> int:
    """Adjust internal laptop screen brightness safely between 0 and 100."""
    current = get_current_brightness()
    target = min(100, current + BRIGHTNESS_STEP) if direction == "BRIGHTNESS_UP" else max(0, current - BRIGHTNESS_STEP)
    target_int = int(target)
    proc = subprocess.run(
        [
            "powershell",
            "-NoProfile",
            "-Command",
            f"(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1, {target_int})",
        ],
        capture_output=True,
        text=True,
        timeout=5,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or "Could not update monitor brightness")
    return target_int


def execute_safe_action(action: str, folder_name: str = "") -> dict:
    """Safety Validation + Allowlisted OS Action dispatcher."""
    if action not in ALLOWED_ACTIONS:
        raise ValueError(f"Rejected by Safety Validation: '{action}' is not allowlisted")

    if action in ("VOLUME_UP", "VOLUME_DOWN"):
        pct = adjust_volume(action)
        return {"ok": True, "action": action, "volume_percent": pct, "message": f"Volume set to {pct}%"}
    if action in ("BRIGHTNESS_UP", "BRIGHTNESS_DOWN"):
        pct = adjust_brightness(action)
        return {"ok": True, "action": action, "brightness_percent": pct, "message": f"Brightness set to {pct}%"}
    if action == "NEXT_TAB":
        send_hotkey(VK_CONTROL, VK_TAB)
        return {"ok": True, "action": action, "message": "Switched to next browser tab (Ctrl+Tab)"}
    if action == "PREV_TAB":
        send_hotkey(VK_CONTROL, VK_SHIFT, VK_TAB)
        return {"ok": True, "action": action, "message": "Switched to previous browser tab (Ctrl+Shift+Tab)"}
    if action == "CLOSE_TAB":
        send_hotkey(VK_CONTROL, VK_W)
        return {"ok": True, "action": action, "message": "Closed active browser tab (Ctrl+W)"}
    if action == "CREATE_FOLDER":
        created = create_safe_folder(folder_name)
        return {"ok": True, "action": action, "path": str(created), "message": f"Created folder {created.name} in VOXACT_Folders"}

    raise ValueError("Unsupported action")


def parse_offline_intent(transcript: str):
    """Intent parser for offline Vosk / CLI voice pipeline."""
    text = transcript.strip().lower()
    if any(k in text for k in ("brightness up", "increase brightness", "brighter", "velicham kootu")):
        return "BRIGHTNESS_UP", ""
    if any(k in text for k in ("brightness down", "decrease brightness", "dim", "velicham kammi")):
        return "BRIGHTNESS_DOWN", ""
    if any(k in text for k in ("volume up", "increase volume", "louder", "satham kootu")):
        return "VOLUME_UP", ""
    if any(k in text for k in ("volume down", "decrease volume", "quieter", "lower volume", "satham kammi")):
        return "VOLUME_DOWN", ""
    if any(k in text for k in ("next tab", "change tab", "switch tab", "adutha tab")):
        return "NEXT_TAB", ""
    if any(k in text for k in ("previous tab", "prev tab", "back tab", "munnadi tab")):
        return "PREV_TAB", ""
    if any(k in text for k in ("close tab", "tab moodu")):
        return "CLOSE_TAB", ""
    match = re.search(r"(?:create|make|new)\s+folder(?:\s+(?:named|called))?\s*([a-z0-9 _-]+)?", text)
    if match:
        return "CREATE_FOLDER", (match.group(1) or "VOXACT_Folder")
    return None, ""


class LocalAssistantHandler(BaseHTTPRequestHandler):
    def _send_json(self, payload: dict, status: int = 200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        print(f"[local-assistant] {format % args}")

    def do_OPTIONS(self):
        self._send_json({"ok": True}, 200)

    def do_GET(self):
        if self.path.rstrip("/") in ("", "/health"):
            try:
                vol = get_current_volume()
            except Exception:
                vol = None
            try:
                bri = get_current_brightness()
            except Exception:
                bri = None
            self._send_json(
                {
                    "ok": True,
                    "service": "VOXACT Local Accessibility & Partner Assistant",
                    "note": "Open the VOXACT web app (e.g. http://localhost:5173) to control this device.",
                    "volume_percent": vol,
                    "brightness_percent": bri,
                    "sandbox_root": str(get_sandbox_root()),
                    "allowed_actions": sorted(ALLOWED_ACTIONS),
                },
                200,
            )
            return
        self._send_json({"error": "Not found"}, 404)

    def do_POST(self):
        if self.path.rstrip("/") != "/action":
            self._send_json({"error": "Not found"}, 404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            body = json.loads(raw.decode("utf-8"))
            action = str(body.get("action", "")).strip()
            folder_name = str(body.get("folder_name", "") or "")
            result = execute_safe_action(action, folder_name)
            print(f"--> Executed {action}: {result['message']}")
            self._send_json(result, 200)
        except ValueError as exc:
            self._send_json({"error": str(exc)}, 400)
        except Exception as exc:
            self._send_json({"error": str(exc)}, 500)


def run_offline_voice_loop(model_path: str):
    """Optional offline pipeline: Audio capture -> VAD -> Vosk STT -> Safety -> OS Action."""
    try:
        import queue
        import sounddevice as sd
        import vosk
    except ImportError:
        print("Offline voice mode requires: pip install sounddevice vosk")
        sys.exit(1)

    if not Path(model_path).exists():
        print(f"Vosk model directory not found: {model_path}")
        sys.exit(1)

    model = vosk.Model(model_path)
    recognizer = vosk.KaldiRecognizer(model, 16000)
    audio_queue: queue.Queue = queue.Queue()

    def callback(indata, frames, time_info, status):
        audio_queue.put(bytes(indata))

    print("Offline VAD + Vosk STT active. Speak a command (Ctrl+C to stop)...")
    with sd.RawInputStream(samplerate=16000, blocksize=8000, dtype="int16", channels=1, callback=callback):
        while True:
            data = audio_queue.get()
            if recognizer.AcceptWaveform(data):
                result = json.loads(recognizer.Result())
                text = result.get("text", "").strip()
                if not text:
                    continue
                print(f"[STT] Heard: {text}")
                action, folder_name = parse_offline_intent(text)
                if not action:
                    print("[Safety] Ignored unrecognized command.")
                    continue
                try:
                    res = execute_safe_action(action, folder_name)
                    print(f"[Feedback] {res['message']}")
                except Exception as exc:
                    print(f"[Blocked/Error] {exc}")
            time.sleep(0.01)


def main():
    parser = argparse.ArgumentParser(description="VOXACT Local Accessibility & Partner Assistant")
    parser.add_argument("--port", type=int, default=8765, help="Localhost port (default 8765)")
    parser.add_argument("--voice", action="store_true", help="Run offline microphone VAD + Vosk STT loop")
    parser.add_argument("--vosk-model", default="vosk-model-small-en-us-0.15", help="Path to offline Vosk model")
    args = parser.parse_args()

    if args.voice:
        run_offline_voice_loop(args.vosk_model)
        return

    server = ThreadingHTTPServer(("127.0.0.1", args.port), LocalAssistantHandler)
    print("=" * 60)
    print("VOXACT Local Accessibility & Partner Device Assistant")
    print(f"Listening : http://127.0.0.1:{args.port}")
    print(f"Folders   : {get_sandbox_root()}")
    print("Allowed   :", ", ".join(sorted(ALLOWED_ACTIONS)))
    print("=" * 60)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nAccessibility assistant stopped.")


if __name__ == "__main__":
    main()
