import path from "path"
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

// https://vite.dev/config/
export default defineConfig({
  server: { fs: { allow: [searchForWorkspaceRoot(__dirname), path.resolve(__dirname, "../backend/src/helper/order-totals.ts")] } },
  plugins: [
    malformedPathFallback(),
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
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
    include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime"],
  },
})
