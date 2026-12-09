import 'dotenv/config';
import express, { NextFunction, Request, RequestHandler, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createApiApp } from './src/server/createApiApp.js';

function resolveServerPort(isProduction: boolean): number {
  const portArgIndex = process.argv.findIndex((arg) => arg === '--port' || arg.startsWith('--port='));
  if (portArgIndex !== -1) {
    const arg = process.argv[portArgIndex];
    const raw = arg.includes('=') ? arg.split('=')[1] : process.argv[portArgIndex + 1];
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  if (isProduction) {
    return Number(process.env.PORT) || 3000;
  }
  return 3000;
}

async function startServer() {
  const app = createApiApp();

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(path.join(distDir, 'index.html')));

  if (isProduction) {
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'Not found' });
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        return res.sendFile(indexFile);
      }
      return res.status(404).send('Application build not found.');
    });
  } else {
    let viteHandler: RequestHandler | null = null;
    const viteReadyPromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      });
      viteHandler = vite.middlewares;
    })().catch((err) => {
      console.error('[Vite] Failed to initialize middleware:', err);
      throw err;
    });

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (
        req.path.startsWith('/api/') ||
        req.path === '/sitemap.xml' ||
        req.path === '/robots.txt'
      ) {
        return next();
      }
      try {
        await viteReadyPromise;
        if (viteHandler) {
          return viteHandler(req, res, next);
        }
        return next();
      } catch (err) {
        return next(err);
      }
    });
  }

  const PORT = resolveServerPort(isProduction);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`1031matcha server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
