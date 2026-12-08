"""Apply the fusion features to an existing Antigravity Community Kit 3.1.0 / 3.1.1."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
RELATIONS = {
    "theme/dist/renderer.js": "antigravity/custom_theme/app/renderer.js",
    "injector/custom-theme-main.js": "antigravity/custom_theme/injector/custom-theme-main.js",
}


def digest(data):
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()


def atomic_bytes(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".agy-fusion-", delete=False) as handle:
        pending = Path(handle.name)
        handle.write(data)
    try:
        if path.exists():
            shutil.copymode(path, pending)
        os.replace(pending, path)
    finally:
        pending.unlink(missing_ok=True)


def target_inside(root, path):
    if not path.resolve().is_relative_to(root.resolve()) or path.is_symlink():
        raise RuntimeError(f"Unexpected redirected file: {path}")


def prepare(gemini):
    manifest = json.loads((ROOT / "overlay-manifest.json").read_text(encoding="utf-8"))
    changes = {}
    for relative, hashes in manifest.items():
        dest = gemini / RELATIONS.get(relative, "config/" + relative)
        target_inside(ROOT / "overlay", ROOT / "overlay" / relative)
        target_inside(gemini, dest)
        if not dest.parent.exists() and relative.startswith("plugins/hakimi-pet/") and not (gemini / "config/plugins/hakimi-pet").is_dir():
            continue
        new = (ROOT / "overlay" / relative).read_bytes()
        if digest(new) != hashes["overlay"]:
            raise RuntimeError(f"Overlay checksum mismatch: {relative}")
        old = dest.read_bytes() if dest.is_file() else None
        supported = {hashes["original"], hashes["overlay"], *hashes.get("previous", ())}
        if (digest(old) if old is not None else None) not in supported:
            raise RuntimeError(f"Installed file differs from Community Kit 3.1.0 / 3.1.1: {relative}")
        if not dest.parent.is_dir():
            raise RuntimeError(f"Install Community Kit 3.1.0 / 3.1.1 before applying the overlay: {relative}")
        if old != new:
            changes[dest] = (old, new)
    return changes


def desktop_running():
    command = (
        "Get-CimInstance Win32_Process -Filter \"Name='Antigravity.exe'\" | "
        "Where-Object { $_.CommandLine -notlike '*--import=*' } | Select-Object -First 1 -ExpandProperty ProcessId"
    )
    return bool(subprocess.check_output(
        ["powershell.exe", "-NoProfile", "-Command", "$ErrorActionPreference='Stop'; " + command],
        text=True, timeout=15, creationflags=subprocess.CREATE_NO_WINDOW,
    ).strip())


def apply(gemini, install, changes):
    patcher = gemini / "antigravity/custom_theme/injector/patch_asar_stable.py"
    archive = install / "resources/app.asar"
    state = patcher.parent.parent / "baselines/state.json"
    for path, root in ((patcher, gemini), (state, gemini), (archive, install)):
        target_inside(root, path)

    pulse = gemini / "config/plugins/gemini-pulse/sidecars/pulse"
    key = pulse / "pulse-key.txt"
    target_inside(gemini, key)
    if key.exists() and not re.fullmatch(rb"[0-9a-f]{64}", key.read_bytes().strip()):
        raise RuntimeError("The existing Pulse key is invalid. Preserve it and inspect the installation.")
    if desktop_running():
        raise RuntimeError("Close Antigravity fully before applying the overlay.")

    previous_archive = archive.read_bytes()
    previous_state = state.read_bytes() if state.is_file() else None
    backup = Path(tempfile.mkdtemp(prefix="fusion-backup-", dir=patcher.parent.parent))
    shutil.copy2(archive, backup / "app.asar")
    if previous_state is not None:
        shutil.copy2(state, backup / "state.json")
    for path, (old, _) in changes.items():
        if old is not None:
            dest = backup / "files" / path.relative_to(gemini)
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, dest)

    written = []
    created_key = False
    try:
        for path, (previous, new) in changes.items():
            current = path.read_bytes() if path.exists() else None
            if current != previous:
                raise RuntimeError("Installed community files changed during preparation.")
            atomic_bytes(path, new)
            written.append(path)
        if not key.exists():
            with key.open("xb") as handle:
                created_key = True
                handle.write(secrets.token_hex(32).encode("ascii"))
        if desktop_running():
            raise RuntimeError("Antigravity opened while preparing the overlay.")
        python = sys.executable if Path(sys.executable).is_file() else shutil.which("python.exe")
        if not python:
            raise RuntimeError("An executable Python 3 installation was not found.")
        completed = subprocess.run(
            [python, str(patcher), "--install-dir", str(install), "--ensure"],
            check=True,
        )
        return completed.returncode, backup
    except BaseException:
        for path in reversed(written):
            previous, _ = changes[path]
            if previous is None:
                path.unlink(missing_ok=True)
            else:
                atomic_bytes(path, previous)
        if created_key:
            key.unlink(missing_ok=True)
        if archive.is_file() and archive.read_bytes() != previous_archive:
            # If an official update arrived meanwhile, keep it and retain the local backup.
            current_state = json.loads(state.read_text(encoding="utf-8")) if state.is_file() else {}
            archive_hash = hashlib.sha256(archive.read_bytes()).hexdigest()
            if archive_hash == current_state.get("patched_sha256"):
                atomic_bytes(archive, previous_archive)
                if previous_state is None:
                    state.unlink(missing_ok=True)
                else:
                    atomic_bytes(state, previous_state)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check local files without changing them.")
    args = parser.parse_args()
    if os.name != "nt":
        parser.error("The integration currently supports Windows.")
    home = Path.home()
    gemini = home / ".gemini"
    install = Path(os.environ["LOCALAPPDATA"]) / "Programs/antigravity"
    if not (install / "Antigravity.exe").is_file() or not (install / "resources/app.asar").is_file():
        parser.error("Antigravity was not found in the default per-user installation folder.")
    try:
        changes = prepare(gemini)
        if args.check:
            print(f"Compatibility check passed. Overlay files to refresh: {len(changes)}")
            return
        _, backup = apply(gemini, install, changes)
        print(f"Fusion overlay applied. Local rollback files: {backup}")
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
