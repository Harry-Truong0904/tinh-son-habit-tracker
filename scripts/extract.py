#!/usr/bin/env python3
"""Extract the self-contained Tinh-Son.html release into /home/antigravity/tinh-son/habit-tracker/.

Preserves classic <script> load order, deduplicates embedded base64 assets by SHA-256,
and rewrites the development index.html CSP for local file/HTTP serving.
"""

from __future__ import annotations

import base64
import hashlib
import re
import sys
from pathlib import Path

DEFAULT_SOURCE = Path(
    "/home/antigravity/.gemini/jetski/brain/"
    "v1/default/jetski_remote_agents_3p_devbox/911b6c4a-8dc5-4766-8344-9f9e3ae166ac/"
    "scratch/Tinh-Son.html"
)
REPO_ROOT = Path(__file__).resolve().parent.parent
APP_DIR = REPO_ROOT / "habit-tracker"
FONTS_DIR = APP_DIR / "assets" / "fonts"
ART_DIR = APP_DIR / "art"
AVATARS_DIR = ART_DIR / "avatars"
ITEMS_DIR = ART_DIR / "items"
SCENE3D_DIR = APP_DIR / "scene3d"

DEV_CSP = (
    "default-src 'self'; "
    "style-src 'self' 'unsafe-inline'; "
    "script-src 'self'; "
    "img-src 'self' data:; "
    "font-src 'self' data:; "
    "base-uri 'none'; "
    "form-action 'none'; "
    "frame-ancestors 'none'"
)

FONT_FILES = [
    "be-vietnam-pro-400.woff2",
    "be-vietnam-pro-500.woff2",
    "be-vietnam-pro-600.woff2",
    "be-vietnam-pro-700.woff2",
    "charm-700.woff2",
    "cormorant-garamond-600-italic.woff2",
    "cormorant-garamond-600.woff2",
    "cormorant-garamond-700.woff2",
]

# Known 12-char SHA-256 prefixes -> relative paths under habit-tracker/
ASSET_BY_SHA = {
    "a738dc24e84e": "art/landscape.jpg",
    "3e2dee6b23b9": "art/avatars/keeper-sit.png",
    "7882519f7045": "art/avatars/keeper-stand.png",
    "162ff1c58530": "art/avatars/river-sit.png",
    "11ccd7fbb8f5": "art/avatars/river-stand.png",
    "51e11065b0a2": "art/avatars/foe-default.png",
    "111ee8261c6b": "art/items/khai.png",
    "f96cfeff511e": "art/items/anh.png",
    "3a4bcb3f6009": "art/items/ho.png",
    "5ec4ca92e560": "art/items/sword.png",
    "797992da7d8d": "art/items/seal.png",
    "5c285d318f08": "art/items/talisman.png",
    "442a1483382d": "art/items/cauldron.png",
}

DATA_URI_RE = re.compile(r"data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=]+)")

# Exact 1-indexed line ranges inside the inline <script> block.
MODULES = [
    ("archive.js", 1, 284),
    ("rhythm.js", 286, 474),
    ("cultivation.js", 477, 906),
    ("sanctuary.js", 909, 1332),
    ("sanctuary-ui.js", 1335, 1590),
    ("journey.js", 1593, 1910),
    ("journey-effects.js", 1913, 2154),
    ("journey-ui.js", 2157, 2487),
    ("app.js", 2491, 3627),
    ("scene3d/terrace.bundle.js", 3630, 7493),
]


def save_asset(rel_path: str, raw: bytes, written: dict[str, str]) -> str:
    digest = hashlib.sha256(raw).hexdigest()
    target = APP_DIR / rel_path
    if digest in written and written[digest] != rel_path:
        raise RuntimeError(
            f"Duplicate SHA-256 {digest[:12]} for {rel_path} and {written[digest]}"
        )
    if digest not in written:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
        written[digest] = rel_path
    return rel_path


def extract_fonts_css(style_text: str, written: dict[str, str]) -> tuple[str, str]:
    font_end = style_text.find(":root{")
    if font_end == -1:
        raise RuntimeError("Could not find ':root{' delimiter after @font-face rules")
    fonts_raw = style_text[:font_end].strip() + "\n"
    css_raw = style_text[font_end:].lstrip()

    idx = 0

    def replace_font(match: re.Match[str]) -> str:
        nonlocal idx
        mime, b64 = match.group(1), match.group(2)
        if mime != "font/woff2":
            raise RuntimeError(f"Unexpected font mime type: {mime}")
        if idx >= len(FONT_FILES):
            raise RuntimeError("More @font-face data URIs than expected")
        rel = f"assets/fonts/{FONT_FILES[idx]}"
        idx += 1
        raw = base64.b64decode(b64)
        save_asset(rel, raw, written)
        return rel

    fonts_css = DATA_URI_RE.sub(replace_font, fonts_raw)
    if idx != len(FONT_FILES):
        raise RuntimeError(f"Expected {len(FONT_FILES)} fonts, extracted {idx}")
    return fonts_css, css_raw


def replace_known_assets(text: str, written: dict[str, str], label: str) -> str:
    def repl(match: re.Match[str]) -> str:
        _, b64 = match.group(1), match.group(2)
        raw = base64.b64decode(b64)
        sha12 = hashlib.sha256(raw).hexdigest()[:12]
        if sha12 not in ASSET_BY_SHA:
            raise RuntimeError(f"Unknown asset SHA-256 {sha12} in {label}")
        return save_asset(ASSET_BY_SHA[sha12], raw, written)

    return DATA_URI_RE.sub(repl, text)


def main() -> None:
    source_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SOURCE
    html = source_path.read_text(encoding="utf-8")

    style_match = re.search(r"<style>\s*([\s\S]*?)\s*</style>", html)
    script_match = re.search(r"<script>\s*([\s\S]*?)\s*</script>", html)
    if not style_match or not script_match:
        raise RuntimeError("Could not locate <style> and <script> blocks in source HTML")

    for directory in (APP_DIR, FONTS_DIR, ART_DIR, AVATARS_DIR, ITEMS_DIR, SCENE3D_DIR):
        directory.mkdir(parents=True, exist_ok=True)

    written: dict[str, str] = {}

    # 1. CSS & fonts
    fonts_css, style_css_raw = extract_fonts_css(style_match.group(1), written)
    style_css = replace_known_assets(style_css_raw, written, "style.css") + "\n"
    (APP_DIR / "fonts.css").write_text(fonts_css, encoding="utf-8")
    (APP_DIR / "style.css").write_text(style_css, encoding="utf-8")

    # 2. Classic JS modules (1-1 split, keep terrace.bundle.js verbatim)
    script_lines = script_match.group(1).splitlines()
    for rel_name, start_line, end_line in MODULES:
        chunk = "\n".join(script_lines[start_line - 1 : end_line]).strip() + "\n"
        if rel_name != "scene3d/terrace.bundle.js":
            chunk = replace_known_assets(chunk, written, rel_name)
        out_path = APP_DIR / rel_name
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(chunk, encoding="utf-8")

    # 3. index.html (external CSS/JS, dev CSP, extracted item icons)
    before_style = html[: style_match.start()]
    between_style_script = html[style_match.end() : script_match.start()]
    after_script = html[script_match.end() :]

    before_style = re.sub(
        r'(<meta\s+http-equiv="Content-Security-Policy"\s+content=")[^"]*(")',
        rf"\1{DEV_CSP}\2",
        before_style,
        count=1,
        flags=re.IGNORECASE,
    )
    style_links = (
        '<link rel="stylesheet" href="fonts.css">\n  <link rel="stylesheet" href="style.css">'
    )
    between_clean = replace_known_assets(between_style_script, written, "index.html")
    script_tags = "\n".join(
        f'<script src="{rel_name}"></script>' for rel_name, _, _ in MODULES
    )

    index_html = f"{before_style}{style_links}{between_clean}{script_tags}{after_script}"
    (APP_DIR / "index.html").write_text(index_html, encoding="utf-8")

    print(f"Extracted {len(written)} unique assets:")
    for sha, rel in sorted(written.items(), key=lambda kv: kv[1]):
        size = (APP_DIR / rel).stat().st_size
        print(f"  {sha[:12]}  {size:8d} B  {rel}")
    print(f"Wrote {len(MODULES)} JS modules, fonts.css, style.css, and index.html to {APP_DIR}")


if __name__ == "__main__":
    main()
