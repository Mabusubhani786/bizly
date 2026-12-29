import path from "path"
import { createHash } from "node:crypto"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, searchForWorkspaceRoot, type Plugin } from "vite"
import { tanstackRouter } from "@tanstack/router-plugin/vite"

/**
 * Serve the SPA shell for paths Vite cannot percent-decode.
 *
 * A customer_code is free to contain a literal `%`, so a code like
 * `%6pVj!FYaX` is not a valid escape sequence - `p` is not a hex digit.
 * Node hands that raw path to the server untouched, but Vite's SPA fallback
 * runs decodeURIComponent on it, that throws "URI malformed", and the
 * request dies as a bare 404 before any React code runs.
 *
 * This wraps the httpServer's "request" listeners rather than registering
 * through server.middlewares.use(). Under Vite 8 that no longer works:
 * .stack is present but is not what dispatches requests, so a plugin
 * handler parked there is never invoked (verified - no log fired while
 * Vite's own decoder still 404'd). Wrapping the emitted "request" event
 * is the only layer Node actually runs before Vite sees anything.
 *
 * Rewriting to /index.html serves the shell while leaving location.pathname
 * alone, so the router still sees the raw segment and can match
 * /$customer_code/sign-in.
 *
 * Dev only. Whatever serves the built bundle in production hits the same
 * decode failure and needs its own equivalent rule.
 */
const malformedPathFallback = (): Plugin => ({
  name: "bizly:spa-fallback-malformed-paths",
  configureServer(server) {
    const httpServer = server.httpServer
    if (!httpServer) return
    const listeners = httpServer.listeners("request")
    httpServer.removeAllListeners("request")
    httpServer.on("request", (req, res) => {
      try {
        decodeURIComponent((req.url ?? "").split("?")[0])
      } catch {
        req.url = "/index.html"
      }
      for (const listener of listeners) listener(req, res)
    })
  },
})

const offlineDeviceWorker = (): Plugin => ({
  name: "bizly:offline-device-worker",
  apply: "build",
  generateBundle(_options, bundle) {
    const assets = ["/index.html", ...Object.keys(bundle)
      .filter(name => /\.(?:js|css|woff2|ttf)$/.test(name)).sort().map(name => "/" + name)]
    const cache = "bizly-device-" + createHash("sha256").update(JSON.stringify(assets)).digest("hex").slice(0, 20)
    this.emitFile({ type: "asset", fileName: "offline-worker.js", source: `
const cacheName = ${JSON.stringify(cache)};
const assets = new Set(${JSON.stringify(assets)});
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...assets])));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("bizly-device-") && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const fromCache = path => caches.open(cacheName).then(cache => cache.match(path));
  if (event.request.mode === "navigate" && url.pathname === "/offline-device") {
    event.respondWith(fetch(event.request).catch(() => fromCache("/index.html")));
  } else if (assets.has(url.pathname)) {
    event.respondWith(fromCache(url.pathname).then(response => response || fetch(event.request)));
  }
});
` })
  },
})

// https://vite.dev/config/
export default defineConfig({
  server: { fs: { allow: [searchForWorkspaceRoot(__dirname), ...["order-totals", "menu-schedule"]
    .map(helper => path.resolve(__dirname, `../backend/src/helper/${helper}.ts`))] } },
  plugins: [
    malformedPathFallback(),
    offlineDeviceWorker(),
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      codeSplittingOptions: {
        splitBehavior: ({ routeId }) => {
          // Keep cold-entry screens with their loaders while the first match resolves.
          if (routeId === "/offline-device" || routeId === "/__platformLayout/platform/vendors" ||
              routeId === "/__platformLayout/platform/plans") return []
          return undefined
        },
      },
      extraHOCs: ["Route"],
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  optimizeDeps: {
    include: ["@base-ui/react/toggle-group", "cmdk", "react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
})
