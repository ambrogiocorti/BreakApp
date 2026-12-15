import { defineConfig, loadEnv } from 'vite';
import { contentSecurityPolicyPlugin } from './scripts/content-security-policy.mjs';

export default defineConfig(({ mode }) => ({
  base: process.env.GITHUB_PAGES_BASE || '/',
  plugins: [
    contentSecurityPolicyPlugin({ ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env }),
    // Test-only build: the page stays hidden until the gate lets the visitor in.
    { name: 'breakapp-test-gate', transformIndexHtml(html) {
      const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
      return String(env.VITE_TEST_ONLY || '').trim().toLowerCase() === 'on'
        ? html.replace(/<body(\s|>)/, '<body data-gate="pending"$1') : html;
    } }
  ],
  server: {
    host: '127.0.0.1',
    // The managed preview forwards requests through this local hostname.
    allowedHosts: ['terminal.local'],
    port: 5173,
    strictPort: true
  },
  preview: {
    host: '127.0.0.1',
    port: 4173
  },
  build: {
    outDir: process.env.BREAKAPP_OUT_DIR || 'dist',
    sourcemap: false
  }
}));
