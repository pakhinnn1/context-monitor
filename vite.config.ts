import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite-plus";
import {
  createInlineSingleFileHtmlPlugin,
  createVitePrunePlugin,
} from "./scripts/lib/mcp-prune-plugin.mjs";

const nodeModulesRoot = path.resolve(import.meta.dirname, "node_modules");

export default defineConfig({
  root: path.resolve(import.meta.dirname, "src/ui"),
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  plugins: [
    createVitePrunePlugin(nodeModulesRoot) as Plugin,
    tailwindcss() as unknown as Plugin,
    createInlineSingleFileHtmlPlugin() as Plugin,
  ],
  build: {
    outDir: path.resolve(import.meta.dirname, "dist"),
    emptyOutDir: false,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: 100_000_000,
    rolldownOptions: {
      input: path.resolve(import.meta.dirname, "src/ui/index.html"),
      onwarn(warning, defaultHandler) {
        if (warning.code === "MODULE_LEVEL_DIRECTIVE" && warning.message.includes("use client")) {
          return;
        }
        defaultHandler(warning);
      },
      output: {
        codeSplitting: false,
      },
    },
  },
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: ["dist/**", "release/**", "skills-lock.json", ".ratchet/**"],
  },
  lint: {
    ignorePatterns: ["dist/**", "release/**", "skills-lock.json", ".ratchet/**"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    overrides: [
      {
        files: ["scripts/test-*.mjs"],
        rules: { "typescript/no-floating-promises": "off" },
      },
    ],
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    root: import.meta.dirname,
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
