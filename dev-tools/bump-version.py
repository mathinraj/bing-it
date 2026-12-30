#!/usr/bin/env python3
"""Bump the extension version everywhere it is shown. Usage: bump-version.py [NEW_VERSION]"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERSION_RE = re.compile(r"^\d+(\.\d+){0,3}$")

# (relative_path, template). Each template must match exactly once in its file.
# manifest.json is the source of truth and is listed first.
POPUP_HEAD = '<span class="popup__ver">v{v}</span></div>\n          <div class="popup__b'
TARGETS = [
    ("manifest.json", '"version": "{v}"'),
    ("README.md", "badge/Version-{v}-"),
    ("README.md", 'alt="Version {v}"'),
    ("popup/popup.html", '<span class="version">v{v}</span>'),
    ("options/options.html", '<span class="ver">v{v}</span>'),
    ("site/index.html", '"softwareVersion": "{v}"'),
    # The three popup mockups share identical markup; the label that follows tells them apart.
    ("site/index.html", POPUP_HEAD + '">\n            <label class="popup__label" for="hc">'),
    ("site/index.html", POPUP_HEAD + ' popup__done">'),
    ("site/index.html", POPUP_HEAD + '">\n            <label class="popup__label" for="cc">'),
]

# Describe one specific release, so they are edited by hand.
SKIPPED = ["pages/whats-new.html (title, subtitle, footer + release notes)"]


def read(rel):
    # newline="" keeps CRLF/LF untouched
    with open(ROOT / rel, encoding="utf-8", newline="") as f:
        return f.read()


def main():
    current = json.loads(read("manifest.json"))["version"]
    print(f"Current version: {current}")

    new = sys.argv[1].strip() if len(sys.argv) > 1 else input("New version (blank to cancel): ").strip()
    if not new:
        print("Cancelled.")
        return 0
    if not VERSION_RE.match(new):
        print(f"Invalid version '{new}': use dotted numbers like 1.4.2.")
        return 1
    if new == current:
        print(f"New version equals the current version ({current}); nothing to do.")
        return 1

    # Validate every target before writing anything.
    contents, edits, errors = {}, [], []
    for rel, tpl in TARGETS:
        text = contents.get(rel) or read(rel)
        old, repl = tpl.replace("{v}", current), tpl.replace("{v}", new)
        n = text.count(old)
        if n != 1:
            errors.append(f"{rel}: expected 1 match for {old!r}, found {n}")
            continue
        contents[rel] = text
        edits.append((rel, old, repl))
    if errors:
        print("Aborting, no files changed:\n  " + "\n  ".join(errors))
        return 1

    files = list(dict.fromkeys(rel for rel, _, _ in edits))
    answer = input(f"Update {len(files)} files from {current} to {new}? [y/N] ").strip().lower()
    if answer != "y":
        print("Cancelled.")
        return 0

    for rel, old, repl in edits:
        contents[rel] = contents[rel].replace(old, repl, 1)
    for rel in files:
        with open(ROOT / rel, "w", encoding="utf-8", newline="") as f:
            f.write(contents[rel])
        print(f"  updated {rel}")

    print(f"Done: {current} -> {new}")
    print("\nEdit by hand (release-specific, not touched):\n  " + "\n  ".join(SKIPPED))
    return 0


if __name__ == "__main__":
    sys.exit(main())
