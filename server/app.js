import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import publicRoutes from './routes/publicRoutes.js';
import authRoutes from './routes/authRoutes.js';
import pacienteRoutes from './routes/pacienteRoutes.js';
import someRoutes from './routes/someRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();

  // OWASP Security Headers (helmet)
  app.use(
    helmet({
      contentSecurityPolicy: false, // permite servir build SPA + SVGs locales sin fricción en dev/WebView
    })
  );

  app.use(
    cors({
      origin: true,
      exposedHeaders: ['X-Refreshed-Token'],
    })
  );

  app.use(express.json({ limit: '100kb' }));

  // Rate limiting general contra abuso / fuerza bruta (desactivable solo para entorno test si supera umbral)
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'test' ? 1000 : 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Demasiadas solicitudes desde esta IP. Intenta nuevamente en unos minutos.',
    },
  });
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'CESFAM Contigo API' });
  });

  app.use('/api/public', publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api', pacienteRoutes);
  app.use('/api', someRoutes);

  // Servir frontend compilado en producción si existe dist/
  const distPath = path.resolve(__dirname, '..', 'dist');
  if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get(/^\/(?!api).*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Manejador global de errores sin exponer stacktraces en respuesta
  app.use((err, _req, res, _next) => {
    console.error('[SERVER_ERROR]', err);
    res.status(err.status || 500).json({
      error: err.status ? err.message : 'Error interno del servidor.',
    });
  });

  return app;
}
