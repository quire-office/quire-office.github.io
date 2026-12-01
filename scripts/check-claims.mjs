#!/usr/bin/env node
// check-claims.mjs — 主站過時宣稱＋釘選一致性閘門（防「現實超前於文案」再犯）。
//
// 為什麼需要這支：主站曾長期掛著「瀏覽器外殼唯讀、編輯是下一個里程碑」
// （引擎 v0.1.0-beta.12/13 時點寫法），而編輯器外殼其實已上線
// editor.quireoffice.dev/word.html、引擎也往前到 v0.1.0-beta.17。dead-link
// 與 i18n 閘門都查不出這種錯——連結全活、key 全齊，敘事卻是舊的。
//
// 五類規則（文案來源＝src/i18n/*.json、src/components/*.astro、
// public/playground/*.js、README.md）：
//   1) STALE_PHRASES  黑名單句：只准出現在點名 playground 的語脈行。
//   2) VERSION        引擎版本號：文案只准引用已發 release 清單；基準版＝
//                     playground.assets.json 的 version（唯一信任來源），且必須
//                     是清單最新一筆——釘版落後＝紅燈，逼升版時同步全站文案。
//   3) SIZE           wasm 體積文案：本機有資產檔時實測 raw/gzip MiB，文案裡的
//                     「N MB」必須等於實測值，升版忘改體積句＝紅燈。
//   4) EDITOR_LINK    編輯器外殼 URL 寫法＋全站必須如實提到編輯器已存在。
//   5) DEAD_LINK      dist 存在時扫內部連結（/path → dist 實際檔案），死鏈＝紅燈。
//
// 回塞驗證（證明閘門有鑑別力，不是假綠）：
//   node scripts/check-claims.mjs --self-test
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const problems = [];

// 掃描範圍：文案與静态腳本。dist/ 是建置產物、node_modules 不掃。
const SCAN_DIRS = ['src/i18n', 'src/components', 'src/pages', 'src/layouts', 'public/playground'];
const SCAN_FILES = ['README.md', 'playground.assets.json'];

function* walk(dir) {
  for (const e of readdirSync(dir)) {
    if (['node_modules', '.git', 'dist', '.worktrees', '.astro'].includes(e)) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

const scanFiles = [
  ...SCAN_DIRS.flatMap((d) => [...walk(join(ROOT, d))]),
  ...SCAN_FILES.map((f) => join(ROOT, f)),
].filter((f) => /\.(json|astro|js|md)$/.test(f) && existsSync(f));
const rel = (p) => relative(ROOT, p).replace(/\\/g, '/');

// ---------------------------------------------------------------------------
// 唯一信任來源：playground.assets.json（fetch:wasm 依它拉 release 資產＋驗 sha256）
// ---------------------------------------------------------------------------
const manifest = JSON.parse(readFileSync(join(ROOT, 'playground.assets.json'), 'utf8'));
const BASE = manifest.version; // e.g. "0.1.0-beta.17"

// 已發 release 清單（引擎倉 git tag 對齊；引擎發新版＝這裡加一筆＋更新釘選）。
const RELEASED = [
  '0.1.0-beta.11',
  '0.1.0-beta.12',
  '0.1.0-beta.13',
  '0.1.0-beta.14',
  '0.1.0-beta.15',
  '0.1.0-beta.16',
  '0.1.0-beta.17',
  '0.1.0-beta.18',
  '0.1.0-beta.19',
  '0.1.0-beta.20',
];
const ALLOWED_VERSIONS = new Set(RELEASED);

// 基準版必須是清單最新一筆：釘版落後＝主站拿舊故事介紹新產品。
if (BASE !== RELEASED[RELEASED.length - 1]) {
  problems.push(
    `[pin-behind] playground.assets.json 釘在 ${BASE}，但已發 release 最新是 ${RELEASED[RELEASED.length - 1]}：` +
      '照 README 升版流程更新清單與 sha256＋npm run fetch:wasm，並同步全站體積／版本文案。',
  );
}
if (!ALLOWED_VERSIONS.has(BASE)) {
  problems.push(`[pin-unknown] playground.assets.json 的 ${BASE} 不在已發 release 清單——不可憑空釘版。`);
}

// ---------------------------------------------------------------------------
// 1) 黑名單句：只准出現在點名 playground 的語脈
// ---------------------------------------------------------------------------
// 語義基礎：只有 playground 外殼確實唯讀；編輯器外殼（editor.quireoffice.dev/word.html）
// 是另一個外殼，其存在不可被「外殼唯讀／編輯是下一個里程碑」這類舊句概括。
const STALE_PHRASES = [
  {
    id: 'editing-next-milestone',
    re: /(編輯是下一個里程碑|下一個外殼里程碑|下一個引擎里程碑|把它接進這個外殼是|the next (?:shell|engine) milestone|editing is the next|is the next milestone)/gi,
    why: '編輯器外殼已發布（editor.quireoffice.dev/word.html）；不可再宣稱「編輯是下一個里程碑」。',
  },
  {
    id: 'not-wired-into-shell',
    re: /(尚未接進這個外殼|未接進這個外殼|is not wired into this shell|yet in this shell)/gi,
    why: '「尚未接進」只適用 playground 且須點名 playground；對瀏覽器外殼整體而言編輯外殼已上線。',
    requireLine: /playground|線上體驗/i,
  },
  {
    id: 'hosted-editor-further-out',
    re: /(託管編輯器更遠|A hosted editor is further out)/gi,
    why: '瀏覽器編輯器已發布並部署，不是「更遠的託管編輯器」。',
  },
  {
    id: 'read-only-shell',
    re: /(唯讀渲染|唯讀執行|read[- ]only render(?:ing)?|render(?:s)? read[- ]only|read[- ]only shell)/gi,
    contextLine: /(瀏覽器|外殼|browser|shell|ODT|odt)/,
    requireLine: /playground|線上體驗|odt|WasmOdtView/i,
    why: '瀏覽器外殼整體已不是唯讀渲染：編輯器外殼已上線。唯讀渲染陳述只准出現在 playground／ODT 管線語脈（那些確實唯讀）。',
  },
  {
    id: 'read-only-preview-needs-playground',
    re: /(唯讀預覽|read[- ]only preview)/gi,
    requireLine: /playground|pg\.|線上體驗/i,
    why: '「唯讀預覽」只准出現在 playground 語脈（同一行須點名 playground／pg. key／線上體驗）；不可脫離語脈變成對瀏覽器外殼的整體宣稱。',
  },
];

function detectPhrases(line) {
  const hits = [];
  for (const rule of STALE_PHRASES) {
    rule.re.lastIndex = 0;
    if (!rule.re.test(line)) continue;
    if (rule.contextLine && !rule.contextLine.test(line)) continue;
    if (rule.requireLine && rule.requireLine.test(line)) continue;
    rule.re.lastIndex = 0;
    const m = line.match(rule.re);
    hits.push({ id: rule.id, phrase: m ? m[0] : '?' });
  }
  return hits;
}

for (const f of scanFiles) {
  readFileSync(f, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      // manifest 的 note 欄是發版紀錄（「本版新增…」逐字保留），不當文案掃
      if (rel(f) === 'playground.assets.json' && /"(note|schema)"/.test(line)) return;
      for (const hit of detectPhrases(line)) {
        const rule = STALE_PHRASES.find((r) => r.id === hit.id);
        problems.push(`${rel(f)}:${i + 1} [${hit.id}] 過時宣稱「${hit.phrase}」→ ${rule.why}`);
      }
    });
}

// ---------------------------------------------------------------------------
// 2) 版本號：文案只准引用已發 release
// ---------------------------------------------------------------------------
const VERSION_RE = /v?0\.1\.0-beta\.(\d+)/g;
function detectVersions(line) {
  VERSION_RE.lastIndex = 0;
  const out = [];
  let m;
  while ((m = VERSION_RE.exec(line))) out.push(`0.1.0-beta.${m[1]}`);
  return out;
}
for (const f of scanFiles) {
  readFileSync(f, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const v of detectVersions(line)) {
        if (!ALLOWED_VERSIONS.has(v)) {
          problems.push(`${rel(f)}:${i + 1} [unknown-version] 引用引擎 ${v}，不在已發 release 清單——不可憑空寫版本號。`);
        }
      }
    });
}

// ---------------------------------------------------------------------------
// 3) wasm 體積文案 ＝ 實測值（本機有資產才測；缺資產時明確提示而非假綠）
// ---------------------------------------------------------------------------
const WASM = join(ROOT, 'public/playground/quire_web_bg.wasm');
const MIB = 1024 * 1024;
let rawMiB = null;
let gzMiB = null;
if (existsSync(WASM)) {
  const raw = statSync(WASM).size;
  const gz = Number(execFileSync('gzip', ['-c', WASM], { maxBuffer: 64 * MIB }).length);
  rawMiB = (raw / MIB).toFixed(2);
  gzMiB = (gz / MIB).toFixed(2);
  const MB_NUM_RE = /([0-9]+\.[0-9]{2})\s*MB/g;
  for (const f of scanFiles) {
    readFileSync(f, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        MB_NUM_RE.lastIndex = 0;
        let m;
        while ((m = MB_NUM_RE.exec(line))) {
          if (m[1] !== rawMiB && m[1] !== gzMiB) {
            problems.push(
              `${rel(f)}:${i + 1} [stale-size] 體積文案「${m[1]} MB」與實測不符（引擎 ${BASE}：raw ${rawMiB} MB / gzip ${gzMiB} MB）——升版忘改體積句。`,
            );
          }
        }
      });
  }
} else {
  console.log('[check-claims] 注意：public/playground/quire_web_bg.wasm 不在本機（未跑 npm run fetch:wasm），體積規則跳過——CI 於 prebuild 後執行才會啟用。');
}

// ---------------------------------------------------------------------------
// 4) 編輯器外殼 URL＋存在性
// ---------------------------------------------------------------------------
const EDITOR_URL = 'https://editor.quireoffice.dev/word.html';
const WRONG_EDITOR_RE =
  /https?:\/\/(?:www\.)?quireoffice\.dev\/(?:word|editor)\/?|https?:\/\/editor\.quireoffice\.dev\/[a-z-]+\.html/i;
let editorMentions = 0;
for (const f of scanFiles) {
  readFileSync(f, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (line.includes('editor.quireoffice.dev')) editorMentions += (line.match(/editor\.quireoffice\.dev/g) || []).length;
      const m = line.match(WRONG_EDITOR_RE);
      if (!m || m[0] === EDITOR_URL) return;
      problems.push(`${rel(f)}:${i + 1} [editor-url] 編輯器外殼連結「${m[0]}」不正確，應為 ${EDITOR_URL}`);
    });
}
if (editorMentions === 0) {
  problems.push('[editor-missing] 全站沒有任何檔案如實陳述編輯器外殼（editor.quireoffice.dev）已存在——文案落後於現實。');
}

// ---------------------------------------------------------------------------
// 5) dist 內部連結（build 產物存在才掃；這是 build 後的 CI 站位）
// ---------------------------------------------------------------------------
const DIST = join(ROOT, 'dist');
if (existsSync(DIST)) {
  const htmls = [];
  (function findHtml(dir) {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) findHtml(p);
      else if (f.endsWith('.html')) htmls.push(p);
    }
  })(DIST);
  const existsPage = (urlPath) => {
    const clean = urlPath.replace(/\/+$/, '') || '/index';
    const base = join(DIST, clean);
    return existsSync(`${base}.html`) || existsSync(join(base, 'index.html'));
  };
  for (const f of htmls) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/href="(\/[^"#]*?)\/?"/g)) {
      const p = m[1];
      if (/\.(wasm|js|css|png|jpe?g|svg|ico|webmanifest|xml|txt|json|md|woff2?)$/.test(p)) continue;
      if (!existsPage(p)) problems.push(`${rel(f)} [dead-link] 內部連結 ${p} 在 dist 無對應頁面`);
    }
  }
}

// ---------------------------------------------------------------------------
// 回塞鑑別（--self-test）：證明規則會紅，而不是恰好綠
// ---------------------------------------------------------------------------
if (process.argv.includes('--self-test')) {
  console.log('self-test：注入過時宣稱／不存在版本／錯誤外殼連結，鑑別必須逐條命中；正當寫法必須放行');
  const probes = [
    { text: '把它接進這個外殼是下一個里程碑。', rule: 'editing-next-milestone' },
    { text: 'Read-only beta — the editing API has landed but is not wired into this shell yet.', rule: 'not-wired-into-shell' },
    { text: '託管編輯器更遠——XLSX 先做。', rule: 'hosted-editor-further-out' },
    { text: '瀏覽器外殼仍是唯讀渲染，編輯留待後續。', rule: 'read-only-shell' },
    { text: '整個瀏覽器只提供唯讀預覽。', rule: 'read-only-preview-needs-playground' },
    { text: '引擎已於 v0.1.0-beta.99 落地。', rule: 'unknown-version' },
    { text: '編輯器見 https://quireoffice.dev/editor。', rule: 'editor-url' },
  ];
  let failed = 0;
  for (const p of probes) {
    const hits = detectPhrases(p.text).map((h) => h.id);
    if (detectVersions(p.text).some((v) => !ALLOWED_VERSIONS.has(v))) hits.push('unknown-version');
    const em = p.text.match(WRONG_EDITOR_RE);
    if (em && em[0] !== EDITOR_URL) hits.push('editor-url');
    const ok = hits.includes(p.rule);
    console.log(`  ${ok ? '✔ 紅燈命中' : '✘ 未命中（鑑別力遺失）'}  ${p.rule}  ←「${p.text.slice(0, 30)}…」`);
    if (!ok) failed++;
  }
  const allowed = [
    '「pg.desc」…這個外殼刻意維持唯讀預覽；可編輯的外殼是另一個部署：editor.quireoffice.dev/word.html',
    '「pg.js.renderDone」渲染完成 · 唯讀預覽',
    'the playground on this site renders real files in-tab and stays a read-only preview by design',
    '「roadmap.docx.r15」v0.1.0-beta.17 誠實存檔四出口',
    '「pg.js.paperOdtNote」.odt 檔案為唯讀渲染——ODT 管線目前為唯讀渲染，要更改紙張大小請載入 .docx。',
  ];
  for (const a of allowed) {
    const hits = detectPhrases(a);
    const ok = hits.length === 0;
    console.log(`  ${ok ? '✔ 正當放行之中' : '✘ 誤殺（應放行卻紅）'}  ←「${a.slice(0, 36)}…」`);
    if (!ok) failed++;
  }
  if (failed) {
    console.error(`self-test FAILED：${failed} 條判定不如預期（閘門失去鑑別力或誤殺正當文案）`);
    process.exit(1);
  }
  console.log('self-test: OK — 7 條注入全數被鑑別、5 條正當寫法全數放行');
  process.exit(0);
}

if (problems.length) {
  console.error(`check-claims: FAILED（${problems.length} 條）`);
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}
console.log(
  `check-claims: OK — ${scanFiles.length} 檔、黑名單句／版本釘選／體積／編輯器連結全數對齊（釘選=${BASE}${rawMiB ? `，raw ${rawMiB} MB / gzip ${gzMiB} MB 實測` : '，體積規則跳過'}）`,
);
