import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// Names private to one machine go in .env.local, which is not checked in.
const { KIN_ALLOWED_HOSTS = "" } = loadEnv("", import.meta.dirname, "KIN_");

// PORT moves src/server.ts too, so a second copy talks to its own server.
const API_URL = `http://127.0.0.1:${process.env.PORT || 3000}`;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist/client",
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        // Libraries change less often than Kin, so they are cached separately.
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
              priority: 1,
            },
            {
              name: "vendor",
              test: /[\\/]node_modules[\\/]/,
            },
          ],
        },
      },
    },
  },
  server: {
    // Other devices on the network can open Kin, by address or by .local name.
    host: true,
    allowedHosts: [".local", ...KIN_ALLOWED_HOSTS.split(",").filter(Boolean)],
    port: 5173,
    proxy: {
      "/api": {
        target: API_URL,
        // When the API restarts, Vite would leave /api/events open but dead.
        // Closing it makes the browser reconnect.
        configure: (proxy) => {
          proxy.on("proxyRes", (proxyRes, _req, res) => {
            proxyRes.on("close", () => {
              if (!proxyRes.complete) res.destroy();
            });
          });
        },
      },
      "/uploads": API_URL,
      "^/t/[^/]+/api": {
        target: API_URL,
        configure: (proxy) => {
          proxy.on("proxyRes", (proxyRes, _req, res) => {
            proxyRes.on("close", () => {
              if (!proxyRes.complete) res.destroy();
            });
          });
        },
      },
      "^/t/[^/]+/uploads": API_URL,
    },
  },
});
