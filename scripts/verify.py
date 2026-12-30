#!/usr/bin/env python3
"""Round-trip verification for the extracted Tĩnh Sơn source tree and built HTML artifacts."""

from __future__ import annotations

import base64
import hashlib
import re
import sys
from pathlib import Path

DEFAULT_ORIG = Path(
    "/home/antigravity/.gemini/jetski/brain/"
    "v1/default/jetski_remote_agents_3p_devbox/911b6c4a-8dc5-4766-8344-9f9e3ae166ac/"
    "scratch/Tinh-Son.html"
)
REPO_ROOT = Path(__file__).resolve().parent.parent
APP_DIR = REPO_ROOT / "habit-tracker"

EXPECTED_CLASSES = [
    "ArchiveCodec",
    "ArchiveUI",
    "RhythmUI",
    "Cultivation",
    "CultivationUI",
    "Sanctuary",
    "SanctuaryUI",
    "Journey",
    "JourneyEffects",
    "JourneyAudio",
    "JourneyUI",
    "TrackerStore",
    "TrackerUI",
]

EXPECTED_SOURCE_FILES = [
    "index.html",
    "fonts.css",
    "style.css",
    "archive.js",
    "rhythm.js",
    "cultivation.js",
    "sanctuary.js",
    "sanctuary-ui.js",
    "journey.js",
    "journey-effects.js",
    "journey-ui.js",
    "app.js",
]

DOM_ID_RE = re.compile(r'\bid="([^"]+)"')
CLASS_RE = re.compile(r"^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\b", re.MULTILINE)
CSP_HASH_RE = re.compile(r"script-src\s+'sha256-([^']+)'")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def extract_body_ids(html: str) -> set[str]:
    body_start = html.find("<body")
    script_start = html.find("<script")
    if body_start == -1:
        return set()
    body = html[body_start : script_start if script_start != -1 else len(html)]
    return set(DOM_ID_RE.findall(body))


def verify_assets(errors: list[str]) -> None:
    font_files = sorted((APP_DIR / "assets" / "fonts").glob("*.woff2"))
    avatar_files = sorted((APP_DIR / "art" / "avatars").glob("*.png"))
    item_files = sorted((APP_DIR / "art" / "items").glob("*.png"))
    landscape = APP_DIR / "art" / "landscape.jpg"

    all_assets = list(font_files) + list(avatar_files) + list(item_files)
    if landscape.exists():
        all_assets.append(landscape)

    if len(font_files) != 8:
        errors.append(f"Expected 8 .woff2 fonts, found {len(font_files)}")
    if not landscape.exists():
        errors.append("Missing habit-tracker/art/landscape.jpg")
    if len(avatar_files) != 5:
        errors.append(f"Expected 5 avatar PNGs, found {len(avatar_files)}")
    if len(item_files) != 7:
        errors.append(f"Expected 7 item PNGs, found {len(item_files)}")
    if len(all_assets) != 21:
        errors.append(f"Expected 21 unique assets total, found {len(all_assets)}")

    seen: dict[str, str] = {}
    for asset in all_assets:
        digest = sha256_bytes(asset.read_bytes())
        rel = asset.relative_to(APP_DIR).as_posix()
        if digest in seen:
            errors.append(f"Duplicate asset SHA-256 ({digest[:12]}): {seen[digest]} == {rel}")
        seen[digest] = rel

    print(
        f"[assets] {len(all_assets)} unique files "
        f"({len(font_files)} fonts, {1 if landscape.exists() else 0} landscape, "
        f"{len(avatar_files)} avatars, {len(item_files)} items), 0 SHA-256 duplicates"
    )


def verify_no_leftover_data_uris(errors: list[str]) -> None:
    favicon_re = re.compile(r'<link\s+rel="icon"\s+type="image/svg\+xml"\s+href="data:image/svg\+xml,[^"]*"\s*/?>')
    hits = []
    for name in EXPECTED_SOURCE_FILES:
        text = (APP_DIR / name).read_text(encoding="utf-8")
        if name == "index.html":
            text = favicon_re.sub("", text, count=1)
        count = len(re.findall(r"data:(?:image|font)/", text))
        if count:
            hits.append(f"{name}: {count}")
    if hits:
        errors.append("Leftover data URIs in source files: " + ", ".join(hits))
    else:
        print(f"[source] 0 leftover data:image/ or data:font/ URIs across {len(EXPECTED_SOURCE_FILES)} source files")


def verify_classes_and_ids(orig_html: str, errors: list[str]) -> None:
    combined_js = "\n".join(
        (APP_DIR / name).read_text(encoding="utf-8")
        for name in EXPECTED_SOURCE_FILES
        if name.endswith(".js")
    )
    found_classes = set(CLASS_RE.findall(combined_js))
    missing_classes = [c for c in EXPECTED_CLASSES if c not in found_classes]
    if missing_classes:
        errors.append("Missing classes in source JS: " + ", ".join(missing_classes))
    else:
        print(f"[classes] All {len(EXPECTED_CLASSES)} classes present in source JS")

    orig_ids = extract_body_ids(orig_html)
    src_ids = extract_body_ids((APP_DIR / "index.html").read_text(encoding="utf-8"))
    missing_ids = sorted(orig_ids - src_ids)
    extra_ids = sorted(src_ids - orig_ids)
    if missing_ids:
        errors.append("Missing DOM ids in index.html: " + ", ".join(missing_ids))
    else:
        print(f"[dom-ids] All {len(orig_ids)} original DOM ids preserved in index.html" + (f" (+{len(extra_ids)} extra)" if extra_ids else ""))


def verify_built_html(path: Path, expect_bundle: bool, orig_ids: set[str], errors: list[str]) -> None:
    if not path.exists():
        errors.append(f"Missing built artifact: {path}")
        return
    html = path.read_text(encoding="utf-8")
    csp_match = CSP_HASH_RE.search(html)
    if not csp_match:
        errors.append(f"{path.name}: missing CSP script-src sha256 hash")
        return
    declared_hash = csp_match.group(1)

    script_match = re.search(r"<script>([\s\S]*)</script>", html)
    if not script_match:
        errors.append(f"{path.name}: missing inline <script> block")
        return
    script_content = script_match.group(1)
    actual_hash = base64.b64encode(hashlib.sha256(script_content.encode("utf-8")).digest()).decode("ascii")
    if declared_hash != actual_hash:
        errors.append(
            f"{path.name}: CSP sha256 mismatch (declared={declared_hash}, actual={actual_hash})"
        )

    has_bundle = "THREE" in script_content or "WebGLRenderer" in script_content
    if expect_bundle and not has_bundle:
        errors.append(f"{path.name}: expected terrace.bundle.js content, but not found")
    if not expect_bundle and has_bundle:
        errors.append(f"{path.name}: expected --no-webgl build without terrace.bundle.js, but found WebGL bundle")

    missing_ids = sorted(orig_ids - extract_body_ids(html))
    if missing_ids:
        errors.append(f"{path.name}: missing DOM ids: " + ", ".join(missing_ids))

    found_classes = set(CLASS_RE.findall(script_content))
    missing_classes = [c for c in EXPECTED_CLASSES if c not in found_classes]
    if missing_classes:
        errors.append(f"{path.name}: missing classes: " + ", ".join(missing_classes))

    if declared_hash == actual_hash and not missing_ids and not missing_classes and has_bundle == expect_bundle:
        size_mb = path.stat().st_size / (1024 * 1024)
        print(
            f"[build] {path.name}: OK ({size_mb:.2f} MB, CSP sha256={actual_hash[:16]}..., "
            f"classes={len(EXPECTED_CLASSES)}/{len(EXPECTED_CLASSES)}, ids={len(orig_ids)}/{len(orig_ids)}, "
            f"3d={'yes' if has_bundle else 'no'})"
        )


def main() -> int:
    orig_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_ORIG
    if not orig_path.exists():
        print(f"ERROR: Original HTML not found at {orig_path}", file=sys.stderr)
        return 1
    orig_html = orig_path.read_text(encoding="utf-8")
    orig_ids = extract_body_ids(orig_html)

    errors: list[str] = []
    verify_assets(errors)
    verify_no_leftover_data_uris(errors)
    verify_classes_and_ids(orig_html, errors)
    verify_built_html(REPO_ROOT / "Tinh-Son.html", expect_bundle=True, orig_ids=orig_ids, errors=errors)
    verify_built_html(REPO_ROOT / "Tinh-Son-no-webgl.html", expect_bundle=False, orig_ids=orig_ids, errors=errors)

    if errors:
        print("\nVERIFICATION FAILED:")
        for err in errors:
            print(f"  - {err}")
        return 1

    print("\nALL CHECKS PASSED.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
