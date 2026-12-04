"""
VOXACT Windows Device Agent
===========================
Runs on a Windows laptop and polls the VOXACT backend for pending volume
commands. It executes ONLY VOLUME_UP / VOLUME_DOWN using the Windows volume
API. It never runs shell commands, and it never accepts arbitrary payloads.

Setup (on the Windows laptop):
  1. Install Python 3.10+ from python.org (tick "Add Python to PATH").
  2. In Command Prompt:
       pip install -r requirements.txt
  3. Set your device credentials below (or via VOXACT_API_URL,
     VOXACT_DEVICE_ID, VOXACT_DEVICE_KEY environment variables / CLI flags).
     Credentials must match DEVICE_CREDENTIALS in
     supabase/functions/device-agent/index.ts.
  4. Run:
       python agent.py

The agent prints every poll and command so you can follow along live during
the demo.
"""

import argparse
import os
import sys
import time

import requests

# ---------------------------------------------------------------------------
# CONFIGURATION — demo credentials. Replace before real deployment.
# These MUST match DEVICE_CREDENTIALS in supabase/functions/device-agent/index.ts
# ---------------------------------------------------------------------------
DEVICE_ID = os.environ.get("VOXACT_DEVICE_ID", "voxact-laptop-01")
DEVICE_KEY = os.environ.get("VOXACT_DEVICE_KEY", "voxact-demo-secret-01")

# Public backend URL of this project's device-agent edge function.
API_URL = os.environ.get(
    "VOXACT_API_URL",
    "https://prlslhfshsftptwodvjm.supabase.co/functions/v1/device-agent",
)

POLL_INTERVAL_SECONDS = 3
REQUEST_TIMEOUT_SECONDS = 15

ALLOWED_COMMANDS = {"VOLUME_UP", "VOLUME_DOWN"}
VOLUME_STEP = 0.05  # 5% per command


def load_audio_dependencies():
    try:
        import comtypes
        from ctypes import POINTER, cast
        from comtypes import CLSCTX_ALL
        from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume

        return comtypes, AudioUtilities, IAudioEndpointVolume, CLSCTX_ALL, cast, POINTER
    except ImportError:
        print("Missing dependency. Run:  pip install requests pycaw comtypes")
        sys.exit(1)


class DryRunVolume:
    """Simulated volume endpoint for --dry-run testing without audio hardware."""

    def __init__(self, initial_level: float = 0.5):
        self._level = initial_level

    def GetMasterVolumeLevelScalar(self) -> float:
        return self._level

    def SetMasterVolumeLevelScalar(self, level: float, _ctx=None) -> None:
        self._level = max(0.0, min(1.0, float(level)))


def get_volume_interface(dry_run: bool = False):
    if dry_run:
        return DryRunVolume(), None

    comtypes, AudioUtilities, IAudioEndpointVolume, CLSCTX_ALL, cast, POINTER = load_audio_dependencies()
    comtypes.CoInitialize()
    device = AudioUtilities.GetSpeakers()
    # pycaw >= 2025 returns an AudioDevice wrapper with .EndpointVolume,
    # whereas older versions return a raw IMMDevice with .Activate().
    if hasattr(device, "EndpointVolume"):
        return device.EndpointVolume, comtypes
    interface = device.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
    return cast(interface, POINTER(IAudioEndpointVolume)), comtypes


def apply_command(command_type: str, volume_iface) -> int:
    """Apply ONLY a known volume command. Anything else is rejected."""
    if command_type not in ALLOWED_COMMANDS:
        raise ValueError(f"Rejected: command type '{command_type}' is not allowed")

    current = float(volume_iface.GetMasterVolumeLevelScalar())
    if command_type == "VOLUME_UP":
        new_level = min(1.0, current + VOLUME_STEP)
    else:
        new_level = max(0.0, current - VOLUME_STEP)

    volume_iface.SetMasterVolumeLevelScalar(new_level, None)
    return int(round(new_level * 100))


def ack_command(api_url: str, headers: dict, command_id: str, status: str, result_note: str):
    return requests.post(
        api_url,
        headers=headers,
        json={
            "command_id": command_id,
            "status": status,
            "result_note": result_note[:300],
        },
        timeout=REQUEST_TIMEOUT_SECONDS,
    )


def poll_once(api_url: str, headers: dict, volume_iface) -> bool:
    """Poll once and process at most one pending command. Returns False if auth failed."""
    response = requests.get(api_url, headers=headers, timeout=REQUEST_TIMEOUT_SECONDS)

    if response.status_code == 401:
        print("!! Authentication failed — check DEVICE_ID / DEVICE_KEY.")
        return False
    if response.status_code != 200:
        print(f"!! Unexpected status {response.status_code}: {response.text[:200]}")
        return True

    body = response.json()
    command = body.get("command")
    if not command:
        return True

    command_id = command.get("id")
    command_type = command.get("command_type")
    print(f"--> Received command {command_type} ({command_id})")

    if command_type not in ALLOWED_COMMANDS:
        msg = f"Rejected unsupported command: {command_type}"
        print(f"    {msg}")
        if command_id:
            ack_command(api_url, headers, command_id, "failed", msg)
        return True

    try:
        new_percent = apply_command(command_type, volume_iface)
        ack = ack_command(
            api_url,
            headers,
            command_id,
            "completed",
            f"Volume set to {new_percent}%",
        )
        print(f"    Volume changed to {new_percent}%  (ack status {ack.status_code})")
    except Exception as exc:
        if command_id:
            try:
                ack_command(api_url, headers, command_id, "failed", str(exc))
            except Exception as ack_exc:
                print(f"    Failed to send error ack: {ack_exc}")
        print(f"    Command failed: {exc}")

    return True


def parse_args():
    parser = argparse.ArgumentParser(description="VOXACT Windows Volume Agent")
    parser.add_argument("--api-url", default=API_URL, help="Device-agent Edge Function URL")
    parser.add_argument("--device-id", default=DEVICE_ID, help="Registered device ID")
    parser.add_argument("--device-key", default=DEVICE_KEY, help="Device secret key")
    parser.add_argument("--interval", type=int, default=POLL_INTERVAL_SECONDS, help="Poll interval in seconds")
    parser.add_argument("--dry-run", action="store_true", help="Simulate volume changes without touching system audio")
    parser.add_argument("--once", action="store_true", help="Poll once and exit")
    return parser.parse_args()


def main():
    args = parse_args()
    if "YOUR_PROJECT_REF" in args.api_url:
        print("!! Configure API_URL in python-agent/agent.py or pass --api-url / VOXACT_API_URL.")
        print("   Expected format: https://<project-ref>.supabase.co/functions/v1/device-agent")
        sys.exit(2)

    headers = {
        "X-Device-Id": args.device_id,
        "X-Device-Key": args.device_key,
        "Content-Type": "application/json",
    }

    print("=" * 60)
    print("VOXACT Device Agent" + (" [DRY RUN]" if args.dry_run else ""))
    print(f"Device ID : {args.device_id}")
    print(f"API URL   : {args.api_url}")
    print("=" * 60)

    volume_iface, comtypes_mod = get_volume_interface(dry_run=args.dry_run)
    try:
        current_percent = int(round(float(volume_iface.GetMasterVolumeLevelScalar()) * 100))
        print(f"Current system volume: {current_percent}%")
        print("Polling for commands... (Ctrl+C to stop)\n")

        while True:
            try:
                auth_ok = poll_once(args.api_url, headers, volume_iface)
                if args.once:
                    break
                if not auth_ok:
                    time.sleep(args.interval * 4)
                    continue
            except requests.exceptions.ConnectionError:
                print("!! Cannot reach the backend. Retrying...")
            except requests.exceptions.Timeout:
                print("!! Backend request timed out. Retrying...")
            except Exception as exc:
                print(f"!! Error: {exc}")

            if args.once:
                break
            time.sleep(args.interval)
    finally:
        if comtypes_mod is not None:
            try:
                comtypes_mod.CoUninitialize()
            except Exception:
                pass


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nAgent stopped.")
