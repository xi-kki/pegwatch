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
      '/api/pool': {
        target: 'https://api.geckoterminal.com',
        changeOrigin: true,
        headers: { accept: 'application/json;version=20230302' },
        rewrite: (p) => p.replace(/^\/api\/pool\?address=/, '/api/v2/networks/robinhood/tokens/'),
      },
    },
  },
  test: { environment: 'node', testTimeout: 30000 },
});
