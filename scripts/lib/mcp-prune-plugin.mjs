import fs from "node:fs";
import path from "node:path";

export function resolveMcpPruneTargets(nodeModulesRoot) {
  const clientDistDir = path.join(nodeModulesRoot, "@modelcontextprotocol/client/dist");
  const clientIndexMjs = fs.readFileSync(path.join(clientDistDir, "index.mjs"), "utf8");
  const protocolMatch = clientIndexMjs.match(/(\w+)\s+as\s+Protocol\b[^;]*from\s*"(\.\/[^"]+)"/);
  if (!protocolMatch) {
    throw new Error(
      "Could not locate Protocol export in @modelcontextprotocol/client/dist/index.mjs",
    );
  }
  const protocolExportAlias = protocolMatch[1];
  const protocolChunkPath = path.resolve(clientDistDir, protocolMatch[2]);
  const zodLocalesDir = path.join(nodeModulesRoot, "zod/v4/locales");
  const zodEnPath = path.join(zodLocalesDir, "en.js");

  return {
    clientDistDir,
    protocolExportAlias,
    protocolChunkPath,
    zodLocalesDir,
    zodEnPath,
    clientShimCode: `export { ${protocolExportAlias} as Protocol } from ${JSON.stringify(protocolChunkPath)};`,
    zodLocalesShimCode: `export { default as en } from ${JSON.stringify(zodEnPath)};`,
  };
}

export function createVitePrunePlugin(nodeModulesRoot) {
  const targets = resolveMcpPruneTargets(nodeModulesRoot);
  const CLIENT_VIRTUAL_ID = "\0virtual:mcp-client-protocol-only";
  const ZOD_VIRTUAL_ID = "\0virtual:zod-locales-en-only";
  return {
    name: "mcp-ui-prune",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "@modelcontextprotocol/client") {
        return CLIENT_VIRTUAL_ID;
      }
      if (
        importer &&
        importer.includes("zod") &&
        (source.endsWith("locales/index.js") || source === "../locales/index.js")
      ) {
        return ZOD_VIRTUAL_ID;
      }
      return null;
    },
    load(id) {
      if (id === CLIENT_VIRTUAL_ID) {
        return targets.clientShimCode;
      }
      if (id === ZOD_VIRTUAL_ID) {
        return targets.zodLocalesShimCode;
      }
      return null;
    },
  };
}

export function createInlineSingleFileHtmlPlugin() {
  return {
    name: "inline-single-file-html",
    enforce: "post",
    generateBundle(_options, bundle) {
      const entries = Object.values(bundle);
      const htmlEntry = entries.find(
        (item) => item.type === "asset" && item.fileName.endsWith(".html"),
      );
      if (!htmlEntry || htmlEntry.type !== "asset" || typeof htmlEntry.source !== "string") return;

      const jsChunks = entries.filter((item) => item.type === "chunk");
      const cssAssets = entries.filter(
        (item) => item.type === "asset" && item.fileName.endsWith(".css"),
      );

      let html = htmlEntry.source;
      for (const cssAsset of cssAssets) {
        if (cssAsset.type !== "asset") continue;
        const safeCss = String(cssAsset.source).replace(/<\/style>/gi, "<\\/style>");
        const escapedName = cssAsset.fileName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const linkRe = new RegExp(`<link[^>]+href=["'][^"']*${escapedName}["'][^>]*>`, "i");
        html = html.replace(linkRe, () => `<style>${safeCss}</style>`);
        delete bundle[cssAsset.fileName];
      }

      for (const jsChunk of jsChunks) {
        if (jsChunk.type !== "chunk" || !jsChunk.isEntry) continue;
        const safeJs = jsChunk.code.replace(/<\/script>/gi, "<\\/script>");
        const escapedName = jsChunk.fileName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const scriptRe = new RegExp(
          `<script[^>]+src=["'][^"']*${escapedName}["'][^>]*><\\/script>`,
          "i",
        );
        html = html.replace(scriptRe, () => `<script type="module">${safeJs}</script>`);
        delete bundle[jsChunk.fileName];
      }

      htmlEntry.fileName = "app.html";
      htmlEntry.source = html;
    },
  };
}
