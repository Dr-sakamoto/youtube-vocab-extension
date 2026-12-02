// dist/ に次の2つを組み立てる。
//   - Chrome 拡張機能（dist/ をそのまま「パッケージ化されていない拡張機能」として読み込める）
//   - Tampermonkey 用スクリプト（dist/youtube-vocab.user.js）
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const USERSCRIPT_FILE = "youtube-vocab.user.js";
/** 配布先（dist ブランチの生ファイル）。Tampermonkey はここを見て自動更新する */
const repository = process.env.GITHUB_REPOSITORY ?? "Dr-sakamoto/youtube-vocab-extension";
const distUrl = `https://raw.githubusercontent.com/${repository}/dist/${USERSCRIPT_FILE}`;

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

const common = {
  bundle: true,
  format: "iife",
  target: "chrome111",
  minify: true,
  logLevel: "info",
};

// --- Chrome 拡張機能 ---
await build({
  ...common,
  entryPoints: { hook: "src/page/index.ts", content: "src/content/main.ts" },
  outdir: "dist",
});
await cp("public", "dist", { recursive: true });

// CI のビルド番号を版の末尾に付ける（0.1.0 → 0.1.0.42）。
// 更新が届いたかを利用者が確かめられるようにする。
const buildNumber = process.env.BUILD_NUMBER;
if (buildNumber && (!/^\d+$/.test(buildNumber) || Number(buildNumber) > 65535)) {
  throw new Error(`BUILD_NUMBER は 0〜65535 の整数: ${buildNumber}`);
}
const manifest = JSON.parse(await readFile("dist/manifest.json", "utf8"));
if (buildNumber) manifest.version = `${manifest.version}.${buildNumber}`;
await writeFile("dist/manifest.json", JSON.stringify(manifest, null, 2) + "\n");

// --- Tampermonkey 用スクリプト ---
// 保存先を chrome.storage から localStorage に差し替える
const useLocalStorage = {
  name: "local-storage-backend",
  setup(b) {
    b.onResolve({ filter: /\/backend\/chrome$/ }, () => ({
      path: path.resolve("src/content/backend/local.ts"),
    }));
  },
};
const header = [
  "// ==UserScript==",
  "// @name         YouTube Vocab",
  "// @namespace    https://github.com/" + repository,
  `// @version      ${manifest.version}`,
  `// @description  ${manifest.description}`,
  "// @match        https://www.youtube.com/*",
  // iPhone の Safari（Tampermonkey / Userscripts）はスマホ版のページを開く
  "// @match        https://m.youtube.com/*",
  "// @run-at       document-start",
  "// @grant        none",
  // ページ本体と同じ場所で動かす（字幕の通信とプレイヤーの関数に触れるため）
  "// @sandbox      raw",
  // iPhone の Userscripts アプリ向け（同じ意味。Tampermonkey は @sandbox を見る）
  "// @inject-into  page",
  "// @noframes",
  `// @updateURL    ${distUrl}`,
  `// @downloadURL  ${distUrl}`,
  "// ==/UserScript==",
  "",
].join("\n");
await build({
  ...common,
  entryPoints: ["src/userscript.ts"],
  outfile: `dist/${USERSCRIPT_FILE}`,
  plugins: [useLocalStorage],
  banner: { js: header },
});

console.log(`dist/ を組み立てました（版 ${manifest.version}）`);
