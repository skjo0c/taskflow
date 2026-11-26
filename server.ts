import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCacheProvider } from './src/server/cache.ts';
import { createRepository } from './src/server/db.ts';
import { createApiRouter } from './src/server/routes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const repo = createRepository();
  const cache = createCacheProvider();

  app.use('/api', createApiRouter(repo, cache));

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `Taskflow server listening on http://0.0.0.0:${port} [storage=${repo.mode}, cache=${cache.mode}]`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Taskflow server:', err);
  process.exit(1);
});
