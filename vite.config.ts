import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";
import { contentSecurityPolicy } from "./src/app/csp";

// `npm run build:pages` builds for https://ryanputraa.github.io/qris-kit/; every other
// build uses relative paths, so dist/web can be served from any folder.
export default defineConfig(({ mode }) => ({
  plugins: [vue(), contentSecurityPolicy()],
  base: mode === "pages" ? "/qris-kit/" : "./",
  build: { outDir: "dist/web", emptyOutDir: true },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.ts", "src/cli/**/*.ts"],
      exclude: ["**/*.test.ts", "src/lib/fixtures.ts", "src/lib/test-helpers.ts", "src/cli/index.ts"],
      reporter: ["text", "html"],
      thresholds: { statements: 95, branches: 90, functions: 95, lines: 95 },
    },
  },
}));
