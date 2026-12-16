import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { EngineError } from './engine/index.js';
import { createApiRouter } from './api/routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_CLIENT_DIST_DIR = path.resolve(__dirname, '../../client/dist');

export function createApp(db, options = {}) {
  const app = express();
  app.disable('x-powered-by');

  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createApiRouter(db, options));

  // Unmatched /api/* endpoints return JSON 404 (never SPA HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({
      ok: false,
      error: {
        code: 'NOT_FOUND',
        message: '找不到指定的 API 端點',
      },
    });
  });

  // Serve built client static files when present
  const serveStatic = options.serveStatic !== false;
  const clientDistDir = options.clientDistDir ?? DEFAULT_CLIENT_DIST_DIR;
  const indexHtmlPath = path.join(clientDistDir, 'index.html');

  if (serveStatic && fs.existsSync(indexHtmlPath)) {
    app.use(express.static(clientDistDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return next();
      }
      return res.sendFile(indexHtmlPath);
    });
  }

  // Centralized error handler (Express 5)
  app.use((err, _req, res, _next) => {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({
        ok: false,
        error: {
          code: 'INVALID_JSON',
          message: '請求格式錯誤，請提供合法的 JSON 內容',
        },
      });
    }

    if (err instanceof EngineError) {
      return res.status(err.httpStatus || 400).json({
        ok: false,
        error: {
          code: err.code || 'ENGINE_ERROR',
          message: err.message,
        },
      });
    }

    if (!options.silentErrors) {
      console.error('[Server Error]', err);
    }

    return res.status(500).json({
      ok: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: '伺服器內部錯誤',
      },
    });
  });

  return app;
}
