import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleMentorAssess, handleMentorProbe } from './server/mentorHandlers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Endpoint 1: Strict Socratic Verification / Remedial Probing (Steps 7 & 8)
  app.post('/api/mentor/probe', async (req, res) => {
    const result = await handleMentorProbe(req.body);
    res.status(result.status).json(result.body);
  });

  // Endpoint 2: Comprehensive 6-Dimension Mastery Assessment (Step 9)
  app.post('/api/mentor/assess', async (req, res) => {
    const result = await handleMentorAssess(req.body);
    res.status(result.status).json(result.body);
  });

  const httpServer = http.createServer(app);

  // Dev vs Production static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[Clash Deep Learning Server] listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
