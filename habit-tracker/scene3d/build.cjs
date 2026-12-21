#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const args = new Set(process.argv.slice(2));
const noWebgl = args.has('--no-webgl');
const skipBundle = args.has('--skip-bundle');

const APP_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_DIR, '..');
const INDEX_PATH = path.join(APP_DIR, 'index.html');
const OUT_PATH = path.join(REPO_ROOT, noWebgl ? 'Tinh-Son-no-webgl.html' : 'Tinh-Son.html');

const MIME_BY_EXT = {
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

const dataUriCache = new Map();

function toDataUri(relPath) {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (dataUriCache.has(normalized)) return dataUriCache.get(normalized);
  const absPath = path.join(APP_DIR, normalized);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Missing asset referenced during build: ${normalized} (${absPath})`);
  }
  const ext = path.extname(absPath).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) {
    throw new Error(`Unsupported asset extension: ${normalized}`);
  }
  const uri = `data:${mime};base64,${fs.readFileSync(absPath).toString('base64')}`;
  dataUriCache.set(normalized, uri);
  return uri;
}

function inlineAssetRefs(text) {
  return text.replace(
    /(?:assets\/fonts|art)\/[A-Za-z0-9_./-]+\.(?:woff2|png|jpe?g|webp|svg)/g,
    (match) => toDataUri(match)
  );
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function main() {
  if (skipBundle) {
    console.log('Mode: --skip-bundle (using existing scene3d/terrace.bundle.js)');
  } else if (noWebgl) {
    console.log('Mode: --no-webgl (excluding scene3d/terrace.bundle.js)');
  } else {
    console.log('Mode: full self-contained build');
  }

  let html = fs.readFileSync(INDEX_PATH, 'utf8');

  // 1. Collect and inline <link rel="stylesheet" href="..."> in exact order.
  const cssParts = [];
  let rawCssBytes = 0;
  let fontsCssBytes = 0;
  const linkRe = /<link\s+[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>\s*/gi;
  const styleBlocks = [];
  html = html.replace(linkRe, (match, href) => {
    const cssPath = path.join(APP_DIR, href);
    if (!fs.existsSync(cssPath)) {
      throw new Error(`Missing stylesheet: ${href} (${cssPath})`);
    }
    const raw = fs.readFileSync(cssPath, 'utf8');
    rawCssBytes += Buffer.byteLength(raw, 'utf8');
    const inlined = inlineAssetRefs(raw);
    if (path.basename(href) === 'fonts.css') {
      fontsCssBytes += Buffer.byteLength(inlined, 'utf8');
    }
    styleBlocks.push(inlined.trim());
    cssParts.push({ href, rawBytes: Buffer.byteLength(raw, 'utf8'), inlinedBytes: Buffer.byteLength(inlined, 'utf8') });
    return match;
  });

  if (styleBlocks.length === 0) {
    throw new Error('No <link rel="stylesheet"> tags found in index.html');
  }
  const combinedCss = '\n' + styleBlocks.join('\n') + '\n';
  let firstLinkReplaced = false;
  html = html.replace(linkRe, () => {
    if (!firstLinkReplaced) {
      firstLinkReplaced = true;
      return `<style>${combinedCss}</style>\n`;
    }
    return '';
  });

  // 2. Collect and concatenate <script src="..."></script> in exact order.
  const scriptRe = /<script\s+src="([^"]+)"><\/script>\s*/gi;
  const scriptChunks = [];
  let appJsBytes = 0;
  let bundleJsBytes = 0;
  const scriptFiles = [];

  html.replace(scriptRe, (_, src) => {
    scriptFiles.push(src);
    return _;
  });

  if (scriptFiles.length === 0) {
    throw new Error('No <script src="..."> tags found in index.html');
  }

  for (const src of scriptFiles) {
    const isBundle = src.endsWith('terrace.bundle.js');
    if (isBundle) continue;
    const jsPath = path.join(APP_DIR, src);
    if (!fs.existsSync(jsPath)) {
      throw new Error(`Missing script: ${src} (${jsPath})`);
    }
    let code = inlineAssetRefs(fs.readFileSync(jsPath, 'utf8'));
    appJsBytes += Buffer.byteLength(code, 'utf8');
    scriptChunks.push(code.trimEnd());
  }

  // Lazy 3D bundle wrapper: never auto-executes in 2.5D mode; runs once when __TS_BOOT_3D__() is invoked.
  const bundlePath = path.join(APP_DIR, 'scene3d', 'terrace.bundle.js');
  if (noWebgl) {
    scriptChunks.push('window.__TS_HAS_3D__ = false;\nwindow.__TS_BOOT_3D__ = null;');
  } else {
    if (!fs.existsSync(bundlePath)) {
      throw new Error(`Missing 3D bundle: ${bundlePath}`);
    }
    const bundleCode = fs.readFileSync(bundlePath, 'utf8');
    bundleJsBytes = Buffer.byteLength(bundleCode, 'utf8');
    const wrappedBundle =
      'window.__TS_HAS_3D__ = true;\n' +
      '(function () {\n' +
      '  var __tsBooted = false;\n' +
      '  window.__TS_BOOT_3D__ = function () {\n' +
      '    if (__tsBooted) return true;\n' +
      '    __tsBooted = true;\n' +
      bundleCode.trimEnd() + '\n' +
      '    return true;\n' +
      '  };\n' +
      '})();';
    scriptChunks.push(wrappedBundle);
  }

  const combinedScript = '\n' + scriptChunks.join('\n\n;\n') + '\n';
  // Use function replacement so '$' in JS (e.g. const $ = ...) is never interpreted.
  let firstScriptReplaced = false;
  html = html.replace(scriptRe, () => {
    if (!firstScriptReplaced) {
      firstScriptReplaced = true;
      return `<script>${combinedScript}</script>\n`;
    }
    return '';
  });

  // 3. Inline remaining art/** refs inside the HTML body (e.g. item icons).
  // Split around <script>...</script> so we never touch terrace.bundle.js text.
  const scriptTagStart = html.indexOf('<script>');
  const scriptTagEnd = html.lastIndexOf('</script>');
  if (scriptTagStart === -1 || scriptTagEnd === -1) {
    throw new Error('Failed to locate inlined <script> block');
  }
  const beforeScript = inlineAssetRefs(html.slice(0, scriptTagStart));
  const scriptBodyWithTags = html.slice(scriptTagStart, scriptTagEnd + '</script>'.length);
  const afterScript = inlineAssetRefs(html.slice(scriptTagEnd + '</script>'.length));
  html = beforeScript + scriptBodyWithTags + afterScript;

  // 4. Compute exact SHA-256 over the final contents inside <script>...</script> and restore strict CSP.
  const scriptHash = crypto.createHash('sha256').update(combinedScript, 'utf8').digest('base64');
  const strictCsp =
    `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${scriptHash}'; ` +
    `img-src data:; font-src data:; base-uri 'none'; form-action 'none'`;

  const cspRe = /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")[^"]*(")/i;
  if (!cspRe.test(html)) {
    throw new Error('Missing Content-Security-Policy meta tag in index.html');
  }
  html = html.replace(cspRe, (_, prefix, suffix) => `${prefix}${strictCsp}${suffix}`);

  // 5. Write output file.
  fs.writeFileSync(OUT_PATH, html, 'utf8');
  const totalBytes = Buffer.byteLength(html, 'utf8');

  let uniqueAssetRawBytes = 0;
  for (const rel of dataUriCache.keys()) {
    uniqueAssetRawBytes += fs.statSync(path.join(APP_DIR, rel)).size;
  }

  console.log(`Output: ${OUT_PATH}`);
  console.log('Size breakdown:');
  console.log(`  CSS (source)    : ${formatBytes(rawCssBytes)}`);
  console.log(`  Fonts (inlined) : ${formatBytes(fontsCssBytes)}`);
  console.log(`  Unique assets   : ${dataUriCache.size} files (${formatBytes(uniqueAssetRawBytes)} raw)`);
  console.log(`  App JS (inlined): ${formatBytes(appJsBytes)}`);
  console.log(`  3D Bundle       : ${noWebgl ? 'excluded (--no-webgl)' : formatBytes(bundleJsBytes)}`);
  console.log(`  Total HTML      : ${formatBytes(totalBytes)}`);
  console.log(`CSP script-src    : 'sha256-${scriptHash}'`);
}

main();
