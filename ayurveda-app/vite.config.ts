import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const hasLocalEnv = fs.existsSync(path.resolve(__dirname, '.env'));

export default defineConfig({
  envDir: hasLocalEnv ? '.' : '..',
  plugins: [react(), tailwindcss()],
});
