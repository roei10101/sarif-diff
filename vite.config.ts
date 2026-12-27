import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * The page reads other people's security reports, so the browser itself is
 * told to refuse every connection: 'none' covers fetch, WebSocket, images and
 * frames on other hosts. The development server needs a WebSocket, which is
 * why only the build gets the policy.
 */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  // Relative URLs let the build run from any directory of a static host.
  base: './',
  plugins: [react(), contentSecurityPolicy()],
  build: {
    outDir: 'dist/web',
    // Inlined assets would be data: URLs, which the policy blocks.
    assetsInlineLimit: 0,
    // The polyfill calls fetch, which the policy blocks as well.
    modulePreload: { polyfill: false },
  },
});
