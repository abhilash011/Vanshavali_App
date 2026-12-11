import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), fileURLToPath(new URL('../../packages/icons', import.meta.url))] },
    proxy: {
      '/api': {
        target: 'https://localhost:7061',
        // The local ASP.NET Core development certificate is trusted by the browser separately.
        secure: false,
        changeOrigin: true,
      },
      '/mobile-updates': {
        target: 'https://localhost:7061',
        secure: false,
        changeOrigin: true,
      },
    },
  },
});
