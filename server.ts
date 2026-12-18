import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createExpressApp } from './src/server/app.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const app = createExpressApp();

  // Vite Dev or Production Static Serving
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const hasDist = fs.existsSync(distIndex);
  const isExplicitDev =
    process.env.NODE_ENV === 'development' || process.env.npm_lifecycle_event === 'dev';
  const isExplicitProd =
    process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';
  const useViteDev = isExplicitDev || (!isExplicitProd && !hasDist);

  if (useViteDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndex)) {
        res.sendFile(distIndex);
      } else {
        res.status(503).send('Aplikasi sedang dalam proses build. Silakan coba beberapa saat lagi.');
      }
    });
  }

  const portArgIdx = process.argv.indexOf('--port');
  const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
  const port =
    (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : 0) ||
    Number(process.env.PORT) ||
    3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Tugas Akademikku server listening on http://0.0.0.0:${port}`);
  });
}

main().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
