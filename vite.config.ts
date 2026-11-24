import { defineConfig } from 'vite';

// Dev proxies mirror the vercel.json rewrites so the browser never hits a CORS wall.
export default defineConfig({
  server: {
    proxy: {
      '/rh': {
        target: 'https://api.robinhood.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/rh/, ''),
      },
      '/gt': {
        target: 'https://api.geckoterminal.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/gt/, '/api/v2'),
      },
    },
  },
  test: { environment: 'node', testTimeout: 30000 },
});
