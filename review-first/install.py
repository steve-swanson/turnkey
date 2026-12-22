"""Create the macOS + XL profile once and update its companion plugin in place."""
import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import time
import uuid

HERE = Path(__file__).resolve().parent
SUPPORT = Path.home() / "Library/Application Support"
SD = SUPPORT / "com.elgato.StreamDeck"
DATA = SUPPORT / "Review First"
PLUGIN = "com.steveswanson.reviewfirst"
BUNDLE = PLUGIN + ".sdPlugin"
NAME = "T3 • Review First"
MODEL = "20GBX9901"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")


def profiles(root, device_id=None):
    devices, existing = {}, {}
    for manifest in root.glob("*.sdProfile/manifest.json"):
        profile = read(manifest)
        device = profile.get("Device", {})
        if device.get("Model") != MODEL or not device.get("UUID"):
            continue
        key = device["UUID"]
        if device_id and key != device_id:
            continue
        devices[key] = device
        if profile.get("Name") == NAME:
            if key in existing:
                raise SystemExit("Multiple Review First profiles on this device. Rename the extras first.")
            existing[key] = manifest.parent
    if not devices:
        raise SystemExit("Create a profile for your Stream Deck + XL in Stream Deck first.")
    if len(devices) > 1:
        raise SystemExit("Select one + XL with --device followed by one of " + ", ".join(devices))
    key, device = next(iter(devices.items()))
    return device, existing.get(key)


def action(index, dial, version):
    return dict(
        ActionID=str(uuid.uuid4()), LinkedTitle=False,
        Name="Review Dial" if dial else "Review Key",
        Plugin=dict(Name="Review First", UUID=PLUGIN, Version=version),
        Resources=None, Settings=dict(index=index), State=0, States=[dict(ShowTitle=False)],
        UUID=PLUGIN + (".dial" if dial else ".key"),
    )


def generate(root, device, version):
    page, base = str(uuid.uuid4()), str(uuid.uuid4())
    for ident, shared in [(page, False), (base, True)]:
        controllers = []
        for kind, n in [("Keypad", 36), ("Encoder", 6)]:
            actions = None if shared else {
                f"{i % 9},{i // 9}": action(i, n == 6, version) for i in range(n)
            }
            controllers.append(dict(Type=kind, Actions=actions))
        write(root / "Profiles" / ident.upper() / "manifest.json",
              dict(Controllers=controllers, Name="" if shared else "Review First", Icon=""))
    write(root / "manifest.json", dict(Device=device, Name=NAME,
          Pages=dict(Default=base, Current=page, Pages=[page]), Version="3.0"))


def running():
    return subprocess.run(["pgrep", "-x", "Stream Deck"], stdout=subprocess.DEVNULL).returncode == 0


def install():
    parser = argparse.ArgumentParser()
    parser.add_argument("--device", help="Stream Deck device UUID when more than one + XL is known")
    parser.add_argument("--dry-run", action="store_true", help="Check detection without changing anything")
    args = parser.parse_args()
    if sys.platform != "darwin":
        raise SystemExit("The profile installer requires macOS.")
    if not (HERE / BUNDLE / "plugin.js").is_file():
        raise SystemExit("Run npm run review:build first.")
    version = read(HERE / BUNDLE / "manifest.json")["Version"]
    device, current = profiles(SD / "ProfilesV3", args.device)
    local = HERE / "display.local.json"
    if local.exists():
        subprocess.run(["node", "--input-type=module", "-e",
                        'import {validateDisplay} from "./display.mjs";'
                        'import {readFileSync} from "node:fs";'
                        'validateDisplay(JSON.parse(readFileSync("display.local.json","utf8")))'],
                       cwd=HERE, check=True)
    print("Found + XL.", "Keeping existing Review First keys." if current else "Will add Review First.")
    if args.dry_run:
        return
    os.umask(0o077)
    backup = DATA / "backups" / datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    backup.mkdir(parents=True)
    if running():
        subprocess.run(["osascript", "-e", 'tell application "Elgato Stream Deck" to quit'],
                       check=True, timeout=20)
        for _ in range(60):
            if not running():
                break
            time.sleep(.25)
        if running():
            raise SystemExit("Stream Deck is still open.")
    try:
        prefs = subprocess.check_output(["defaults", "export", "com.elgato.StreamDeck", "-"])
        d = plistlib.loads(prefs)["Devices"][device["UUID"]]
        target = current or SD / "ProfilesV3" / (str(uuid.uuid4()).upper() + ".sdProfile")
        d["ESDProfilesInfo"]["ESDProfilesPreferred"] = target.stem.lower()
        shutil.copytree(SD / "ProfilesV3", backup / "ProfilesV3")
        (backup / "prefs.plist").write_bytes(prefs)
        print("Saved a private backup in", backup)
        live = SD / "Plugins" / BUNDLE
        live.parent.mkdir(exist_ok=True)
        display = DATA / "display.json"
        if display.exists():
            shutil.copyfile(display, backup / display.name)
        if not current:
            generate(target, device, version)
        if local.exists():
            shutil.copyfile(local, display)
        staging = backup / "staged"
        shutil.copytree(HERE / BUNDLE, staging)
        if live.exists():
            live.rename(backup / BUNDLE)
        try:
            staging.rename(live)
        except OSError:
            if (backup / BUNDLE).exists() and not live.exists():
                (backup / BUNDLE).rename(live)
            raise
        subprocess.run(["defaults", "write", "com.elgato.StreamDeck", "Devices", "-dict-add",
                        json.dumps(device["UUID"]), plistlib.dumps(d).decode()], check=True)
    finally:
        subprocess.run(["open", "-a", "Elgato Stream Deck"], check=True)


if __name__ == "__main__":
    install()
