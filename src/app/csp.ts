import type { Plugin } from "vite";

/**
 * Content Security Policy for the built web app. Everything is served from the page's
 * own origin: no inline scripts or styles, no network requests, no plugins and no
 * form posts. Images may come from blob: URLs (photos read in the browser).
 * `frame-ancestors` cannot be set from a meta tag, and GitHub Pages sets no headers.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob:",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join("; ");

/**
 * Add the policy as a meta tag at build time only: the dev server injects inline
 * styles and would not work under it.
 */
export function contentSecurityPolicy(): Plugin {
  return {
    name: "qris-kit-csp",
    apply: "build",
    transformIndexHtml: {
      order: "pre",
      handler: () => [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
          injectTo: "head-prepend",
        },
      ],
    },
  };
}
