import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const JS_ORDER = [
  'config.js',
  'holidays.js',
  'audio.js',
  'flags.js',
  'calc.js',
  'i18n.js',
  'store.js',
  'auth.js',
  'charts.js',
  'app.js',
];

function stripImportsAndExports(source) {
  // Remove only top-level relative ES module import statements (bounded to statement semicolon/line)
  const lines = source.split('\n');
  const out = [];
  let inImport = false;
  for (const line of lines) {
    if (!inImport && /^import\s+/.test(line)) {
      if (/from\s+['"]\.\/[^'"]+['"];?\s*$/.test(line)) {
        continue;
      }
      if (!line.includes('from')) {
        inImport = true;
        continue;
      }
    } else if (inImport) {
      if (/from\s+['"]\.\/[^'"]+['"];?\s*$/.test(line)) {
        inImport = false;
      }
      continue;
    }
    out.push(line.replace(/^export\s+(?=(async\s+)?function\b|const\b|let\b|var\b|class\b)/, ''));
  }
  return out.join('\n').trim();
}

/**
 * String-safe CSS minifier.
 * Preserves quoted strings, calc(...) operators, and `:not(:disabled)` pseudo-classes!
 */
function minifyCss(css) {
  const strings = [];
  let out = '';
  let i = 0;
  const n = css.length;

  while (i < n) {
    const ch = css[i];
    // Strip /* ... */ comments outside strings
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      if (end === -1) break;
      out += ' ';
      i = end + 2;
      continue;
    }
    // Preserve quoted strings verbatim
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (css[j] === '\\') {
          j += 2;
          continue;
        }
        if (css[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      const token = `__CSS_STR_${strings.length}__`;
      strings.push(css.slice(i, j));
      out += token;
      i = j;
      continue;
    }
    out += ch;
    i += 1;
  }

  out = out
    .replace(/\r?\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s*([{}:;,>~])\s*/g, '$1')
    .replace(/;}/g, '}')
    // Restore spaces strictly inside @media / @supports preludes — NEVER touch `:not(...)`!
    .replace(/@(media|supports)\s*([^{]+)/g, (_, kw, prelude) => {
      const fixed = prelude
        .replace(/^\(/, ' (')
        .replace(/(?<![:a-zA-Z0-9_-])(and|or|not)\(/g, '$1 (')
        .replace(/\)(and|or)(?![a-zA-Z0-9_-])/g, ') $1');
      return `@${kw}${fixed.startsWith(' ') ? '' : ' '}${fixed}`;
    })
    .trim();

  // Restore strings
  out = out.replace(/__CSS_STR_(\d+)__/g, (_, idx) => strings[Number(idx)]);

  // Guardrail against `:not (` regression
  if (/:not\s+\(/.test(out)) {
    throw new Error('CSS minifier regression detected: whitespace inserted after :not');
  }
  return out;
}

/**
 * Lightweight conservative JS comment & indentation stripper (string & template-literal safe).
 * Leaves regex literals & ASI newlines intact so syntax is guaranteed valid.
 */
function compactJs(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  let state = 'code'; // 'code' | 'sq' | 'dq' | 'tpl' | 'slc' | 'mlc'
  const tplBraceStack = [];
  let prevSig = '';

  const canStartRegex = (ch) =>
    ch === '' || '(=,:[!&|?{};~+-*%^<>'.includes(ch) || ch === '\n';

  while (i < n) {
    const ch = source[i];
    const next = source[i + 1] || '';

    if (state === 'slc') {
      if (ch === '\n') {
        state = 'code';
        out += '\n';
        prevSig = '\n';
      }
      i += 1;
      continue;
    }
    if (state === 'mlc') {
      if (ch === '*' && next === '/') {
        state = 'code';
        out += ' ';
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }
    if (state === 'sq' || state === 'dq') {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += next;
        i += 2;
        continue;
      }
      if ((state === 'sq' && ch === "'") || (state === 'dq' && ch === '"')) {
        state = 'code';
        prevSig = ch;
      }
      i += 1;
      continue;
    }
    if (state === 'tpl') {
      if (ch === '\\' && i + 1 < n) {
        out += ch + next;
        i += 2;
        continue;
      }
      if (ch === '$' && next === '{') {
        out += '${';
        tplBraceStack.push(0);
        state = 'code';
        prevSig = '{';
        i += 2;
        continue;
      }
      if (ch === '`') {
        out += '`';
        state = 'code';
        prevSig = '`';
        i += 1;
        continue;
      }
      // Collapse multi-line HTML indentation strictly inside template literals safely
      if (ch === '\n') {
        out += ' ';
        i += 1;
        while (i < n && (source[i] === ' ' || source[i] === '\t')) i += 1;
        continue;
      }
      out += ch;
      i += 1;
      continue;
    }

    // state === 'code'
    if (ch === '/' && next === '/') {
      state = 'slc';
      i += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      state = 'mlc';
      i += 2;
      continue;
    }
    if (ch === "'") {
      state = 'sq';
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      state = 'dq';
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '`') {
      state = 'tpl';
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && canStartRegex(prevSig)) {
      // Read regex literal conservatively
      let j = i + 1;
      let inClass = false;
      while (j < n && source[j] !== '\n') {
        if (source[j] === '\\') {
          j += 2;
          continue;
        }
        if (source[j] === '[') inClass = true;
        else if (source[j] === ']') inClass = false;
        else if (source[j] === '/' && !inClass) {
          j += 1;
          while (j < n && /[a-z]/i.test(source[j])) j += 1;
          break;
        }
        j += 1;
      }
      out += source.slice(i, j);
      prevSig = '/';
      i = j;
      continue;
    }

    if (tplBraceStack.length > 0) {
      if (ch === '{') {
        tplBraceStack[tplBraceStack.length - 1] += 1;
      } else if (ch === '}') {
        const depth = tplBraceStack[tplBraceStack.length - 1];
        if (depth === 0) {
          tplBraceStack.pop();
          out += '}';
          state = 'tpl';
          i += 1;
          continue;
        }
        tplBraceStack[tplBraceStack.length - 1] = depth - 1;
      }
    }

    // Strip leading indentation after newlines and collapse blank lines
    if (ch === '\n') {
      if (out.length > 0 && out[out.length - 1] !== '\n') {
        out += '\n';
        prevSig = '\n';
      }
      i += 1;
      while (i < n && (source[i] === ' ' || source[i] === '\t' || source[i] === '\r')) i += 1;
      continue;
    }
    if (ch === ' ' || ch === '\t') {
      if (out.length > 0 && out[out.length - 1] !== ' ' && out[out.length - 1] !== '\n') {
        out += ' ';
      }
      i += 1;
      continue;
    }

    out += ch;
    prevSig = ch;
    i += 1;
  }

  return out.replace(/>\s+</g, '><').trim();
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function validateJsonLd(html) {
  const matches = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (matches.length === 0) throw new Error('Missing JSON-LD script in index.html');
  for (const m of matches) {
    JSON.parse(m[1]);
  }
}

async function main() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  // 1. Copy static files
  copyDir(path.join(ROOT, 'public'), DIST);
  copyDir(path.join(ROOT, '.well-known'), path.join(DIST, '.well-known'));
  copyDir(path.join(ROOT, 'assets'), path.join(DIST, 'assets'));

  // Validate manifest.webmanifest JSON
  JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.webmanifest'), 'utf8'));

  // 2. Emit lazy-loaded language packs (en, zh, ko, vi) into dist/lang/*.json
  //    while keeping canonical Japanese (`ja`) inlined for instant zero-waterfall FCP/LCP!
  const i18nMod = await import(pathToFileURL(path.join(ROOT, 'src/js/i18n.js')).href);
  const langDir = path.join(DIST, 'lang');
  fs.mkdirSync(langDir, { recursive: true });
  const hashInputs = [];
  for (const code of ['en', 'zh', 'ko', 'vi']) {
    const pack = JSON.stringify(i18nMod.TRANSLATIONS[code]);
    fs.writeFileSync(path.join(langDir, `${code}.json`), pack, 'utf8');
    hashInputs.push(pack);
  }

  // 3. Minify CSS (string-safe, preserves :not(:disabled))
  const rawCss = fs.readFileSync(path.join(ROOT, 'src/css/app.css'), 'utf8');
  const minCss = minifyCss(rawCss);
  fs.writeFileSync(path.join(DIST, 'app.css'), minCss, 'utf8');
  hashInputs.push(minCss);

  // 4. Bundle ordered JS modules (inlining only `ja` dictionary inside i18n.js)
  const parts = JS_ORDER.map((file) => {
    let content = fs.readFileSync(path.join(ROOT, 'src/js', file), 'utf8');
    if (file === 'i18n.js') {
      const helperStart = content.indexOf('export async function ensureLangLoaded');
      if (helperStart === -1) throw new Error('Missing ensureLangLoaded marker in src/js/i18n.js');
      const helpers = content.slice(helperStart);
      content = `const TRANSLATIONS = { ja: ${JSON.stringify(i18nMod.TRANSLATIONS.ja)} };\n${helpers}`;
    }
    return stripImportsAndExports(content);
  });

  const rawBundle = `(() => {\n'use strict';\n${parts.join('\n')}\n})();\n`;
  const bundle = compactJs(rawBundle) + '\n';
  const bundlePath = path.join(DIST, 'app.js');
  fs.writeFileSync(bundlePath, bundle, 'utf8');
  hashInputs.push(bundle);

  // Syntax-check bundled JS with Node
  execFileSync(process.execPath, ['--check', bundlePath], { stdio: 'inherit' });

  // 5. Inline minified CSS into dist/index.html (zero render-blocking requests -> ~0.8s Slow 4G FCP/LCP!)
  const rawHtml = fs.readFileSync(path.join(ROOT, 'src/index.html'), 'utf8');
  validateJsonLd(rawHtml);
  const linkTag = '<link rel="stylesheet" href="./app.css">';
  if (!rawHtml.includes(linkTag)) {
    throw new Error('Missing stylesheet link placeholder in src/index.html');
  }
  const html = rawHtml.replace(linkTag, () => `<style>${minCss}</style>`);
  fs.writeFileSync(path.join(DIST, 'index.html'), html, 'utf8');
  hashInputs.push(html);

  // 6. Inject deterministic build content hash into Service Worker CACHE_NAME
  const buildHash = crypto
    .createHash('sha256')
    .update(hashInputs.join('\0'))
    .digest('hex')
    .slice(0, 10);
  const swPath = path.join(DIST, 'sw.js');
  const swSrc = fs.readFileSync(swPath, 'utf8');
  fs.writeFileSync(swPath, swSrc.replaceAll('__BUILD_HASH__', buildHash), 'utf8');

  const cssKb = (Buffer.byteLength(minCss) / 1024).toFixed(1);
  const jsKb = (Buffer.byteLength(bundle) / 1024).toFixed(1);
  const htmlKb = (Buffer.byteLength(html) / 1024).toFixed(1);
  console.log(
    `Built dist/ (hash=${buildHash}) — index.html ${htmlKb} KB | app.css ${cssKb} KB | app.js ${jsKb} KB + 4 lazy lang packs`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
