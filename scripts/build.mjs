// dist/ に読み込み可能な拡張機能を組み立てる（chrome://extensions で「パッケージ化されていない拡張機能を読み込む」）
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

await build({
  entryPoints: { hook: "src/page/index.ts", content: "src/content/main.ts" },
  outdir: "dist",
  bundle: true,
  format: "iife",
  target: "chrome111",
  minify: true,
  logLevel: "info",
});

await cp("public", "dist", { recursive: true });

// CI のビルド番号を版の末尾に付ける（0.1.0 → 0.1.0.42）。
// chrome://extensions の表示で、更新が届いたかを利用者が確かめられるようにする。
const buildNumber = process.env.BUILD_NUMBER;
if (buildNumber) {
  if (!/^\d+$/.test(buildNumber) || Number(buildNumber) > 65535) {
    throw new Error(`BUILD_NUMBER は 0〜65535 の整数: ${buildNumber}`);
  }
  const manifest = JSON.parse(await readFile("dist/manifest.json", "utf8"));
  manifest.version = `${manifest.version}.${buildNumber}`;
  await writeFile("dist/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
}
console.log("dist/ を組み立てました");
