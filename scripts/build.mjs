// dist/ に読み込み可能な拡張機能を組み立てる（chrome://extensions で「パッケージ化されていない拡張機能を読み込む」）
import { build } from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";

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
console.log("dist/ を組み立てました");
