import { appendFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

function wpsRequestLogger(): Plugin {
  return {
    name: 'wps-request-logger',
    configureServer(server) {
      if (!process.env.WPS_DEBUG_LOG) return;
      server.middlewares.use((req, _res, next) => {
        try {
          mkdirSync('plan', { recursive: true });
          appendFileSync(
            'plan/dev-requests.log',
            `${new Date().toISOString()} ${req.method ?? ''} ${req.url ?? ''}\n`,
          );
        } catch {
          // 请求日志只用于本地调试，写入失败不影响开发服务器。
        }
        next();
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [wpsRequestLogger()],
  build: {
    target: 'es2020',
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        taskpane: resolve(__dirname, 'taskpane.html'),
      },
    },
  },
  server: {
    host: '127.0.0.1',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
