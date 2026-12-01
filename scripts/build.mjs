import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { build as viteBuild } from "vite-plus";

export const MAX_APP_HTML_BYTES = 1024 * 1024;

export function assertAppHtmlSize(html, limitBytes = MAX_APP_HTML_BYTES) {
  const bytes = Buffer.byteLength(html, "utf8");
  if (bytes >= limitBytes) {
    throw new Error(
      `dist/app.html size ${bytes} bytes meets or exceeds limit of ${limitBytes} bytes`,
    );
  }
  return bytes;
}

export async function buildBundles(
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
) {
  const distDir = path.join(rootDir, "dist");
  fs.mkdirSync(distDir, { recursive: true });

  // 1. Build single-file client UI HTML via Vite+ (Rolldown + Tailwind CSS v4 + MCP/Zod prune)
  await viteBuild({
    root: path.join(rootDir, "src", "ui"),
    configFile: path.join(rootDir, "vite.config.ts"),
    logLevel: "warn",
  });

  const appHtmlPath = path.join(distDir, "app.html");
  const singleFileHtml = fs.readFileSync(appHtmlPath, "utf8");
  const htmlBytes = assertAppHtmlSize(singleFileHtml);

  // 2. Bundle MCP server as standalone ESM so installed plugin needs no node_modules
  await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "server.ts")],
    outfile: path.join(distDir, "server.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    target: ["node20"],
    minify: false,
    banner: {
      js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
    },
  });

  const serverBytes = fs.statSync(path.join(distDir, "server.mjs")).size;
  return { htmlBytes, serverBytes };
}

const isCli =
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));

if (isCli) {
  try {
    const { htmlBytes, serverBytes } = await buildBundles();
    console.log(
      `Built dist/app.html (${(htmlBytes / 1024).toFixed(1)} KiB) and dist/server.mjs (${(serverBytes / 1024).toFixed(1)} KiB)`,
    );
  } catch (err) {
    console.error(`[FAIL] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
