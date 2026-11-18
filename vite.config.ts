import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, './src/types/index.ts'),
      '@simulation': path.resolve(__dirname, './simulation/index.ts'),
    },
  },
  server: { port: 5173 },
  // `npm run start:web` — serves the built dist/ on 3361. allowedHosts is required by Vite >= 5.4.12,
  // otherwise requests for geointel.astrikos.xyz get "Blocked request. This host is not allowed".
  preview: { host: '0.0.0.0', port: 3361, strictPort: true, allowedHosts: ['geointel.astrikos.xyz', 'localhost'] },
});
