import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTENT_SECURITY_POLICY, contentSecurityPolicy } from "../csp";

const root = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const templates = [
  "index.html",
  "src/app/App.vue",
  ...readdirSync(new URL("src/app/components/", root)).map((f) => `src/app/components/${f}`),
];

describe("content security policy", () => {
  it("allows only the page's own scripts and styles and no network requests", () => {
    expect(CONTENT_SECURITY_POLICY).toContain("default-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("script-src 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain("connect-src 'none'");
    expect(CONTENT_SECURITY_POLICY).not.toMatch(/unsafe-inline|unsafe-eval|https?:|\*/);
  });

  it("is added to the built page only", () => {
    const plugin = contentSecurityPolicy();
    expect(plugin.apply).toBe("build");
    const hook = plugin.transformIndexHtml;
    const handler = typeof hook === "object" && hook !== null && "handler" in hook ? hook.handler : undefined;
    expect(typeof handler).toBe("function");
    const tags = (handler as () => unknown)();
    expect(tags).toEqual([
      expect.objectContaining({
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
        injectTo: "head-prepend",
      }),
    ]);
  });

  // Regression: the print buttons used onclick="window.print()", which the policy blocks.
  it.each(templates)("%s has no inline event handlers or style attributes", (path) => {
    const html = read(path);
    expect(html).not.toMatch(/<[^>]*\son[a-z]+\s*=/i);
    expect(html).not.toMatch(/<[^>]*\sstyle\s*=/i);
  });
});
