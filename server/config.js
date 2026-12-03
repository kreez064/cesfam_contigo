import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const config = {
  port: Number(process.env.PORT || 3001),
  // En producción debe definirse mediante variable de entorno segura
  jwtSecret: process.env.JWT_SECRET || 'cesfam_contigo_dev_secret_key_ley21459_2026',
  // OWASP A07: Expiración de sesión por inactividad (10 minutos)
  sessionInactivityMs: Number(process.env.SESSION_INACTIVITY_MS || 10 * 60 * 1000),
  jwtExpiresIn: '10m',
  // RNF02: Bloqueo de cuenta por 15 minutos tras 5 intentos fallidos
  maxFailedLoginAttempts: 5,
  lockoutDurationMs: 15 * 60 * 1000,
  // HU05: Regla de 24 horas mínimas para anulación por paciente
  minCancelHours: 24,
  cesfamPhone: '+56 2 2555 0140',
  cesfamName: 'CESFAM Contigo - Centro de Salud Familiar',
  cesfamAddress: 'Av. Salud Pública 1450, Santiago, Chile',
  dbPath: process.env.DB_PATH || path.resolve(__dirname, 'db', 'cesfam.sqlite'),
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
};
