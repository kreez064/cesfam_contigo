import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { getDb } from '../db/database.js';
import { registrarAuditoria, getClientIp } from '../services/auditService.js';
import { normalizeRut } from '../utils/rut.js';

/**
 * Almacén en memoria de sesiones activas por jti para aplicar expiración
 * estricta por inactividad de 10 minutos (OWASP A07) y revocación en logout.
 */
const activeSessions = new Map();

export function createSessionToken(user) {
  const jti = crypto.randomUUID();
  const now = Date.now();
  activeSessions.set(jti, {
    userId: user.id,
    lastActivity: now,
  });

  const payload = {
    sub: user.id,
    rut: user.rut,
    nombre: user.nombre,
    rol: user.rol,
    jti,
  };

  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

export function revokeSessionToken(jti) {
  if (jti) {
    activeSessions.delete(jti);
  }
}

export function clearAllSessions() {
  activeSessions.clear();
}

/**
 * Permite ajustar la última actividad de un token en pruebas automatizadas
 * para verificar la expiración por inactividad de 10 minutos sin esperar 10 minutos reales.
 */
export function _setSessionLastActivityForTest(jti, timestampMs) {
  const session = activeSessions.get(jti);
  if (session) {
    session.lastActivity = timestampMs;
  }
}

/**
 * OWASP A07 (Identification and Authentication Failures):
 * Verifica JWT válido, comprueba que la sesión no haya expirado por inactividad (10 min)
 * y renueva el token deslizante en cada petición activa.
 */
export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Autenticación requerida. Inicia sesión con tu RUT.',
    });
  }

  const token = authHeader.slice(7).trim();
  let decoded;
  try {
    decoded = jwt.verify(token, config.jwtSecret);
  } catch (err) {
    return res.status(401).json({
      error: 'Tu sesión ha expirado o el token no es válido. Vuelve a ingresar.',
    });
  }

  const session = activeSessions.get(decoded.jti);
  const now = Date.now();

  if (!session) {
    return res.status(401).json({
      error: 'Sesión finalizada o inválida. Vuelve a iniciar sesión.',
    });
  }

  if (now - session.lastActivity > config.sessionInactivityMs) {
    activeSessions.delete(decoded.jti);
    registrarAuditoria({
      usuarioId: decoded.sub,
      rutUsuario: decoded.rut,
      rol: decoded.rol,
      accion: 'SESION_EXPIRADA_INACTIVIDAD',
      recurso: req.originalUrl,
      detalle: 'Sesión cerrada automáticamente tras 10 minutos de inactividad.',
      ipOrigen: getClientIp(req),
    });
    return res.status(401).json({
      error: 'Sesión expirada por 10 minutos de inactividad. Ingresa nuevamente.',
    });
  }

  // Verificar que el usuario siga existiendo en BD (consulta parametrizada)
  const db = getDb();
  const user = db
    .prepare('SELECT id, rut, nombre, correo, telefono, rol FROM Usuarios WHERE id = ?')
    .get(decoded.sub);

  if (!user) {
    activeSessions.delete(decoded.jti);
    return res.status(401).json({ error: 'Usuario no encontrado.' });
  }

  // Actualizar timestamp de última actividad (ventana deslizante de 10 min)
  session.lastActivity = now;

  // Emitir token refrescado manteniendo el mismo jti para extender exp si el usuario sigue activo
  const refreshedToken = jwt.sign(
    {
      sub: user.id,
      rut: user.rut,
      nombre: user.nombre,
      rol: user.rol,
      jti: decoded.jti,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
  res.setHeader('X-Refreshed-Token', refreshedToken);

  req.user = user;
  req.authJti = decoded.jti;
  return next();
}

/**
 * OWASP A01 (Broken Access Control):
 * Middleware de autorización por rol (RBAC). Impide que un PACIENTE acceda
 * al panel o endpoints administrativos de PERSONAL_CESFAM.
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'No autenticado.' });
    }
    if (!allowedRoles.includes(req.user.rol)) {
      registrarAuditoria({
        usuarioId: req.user.id,
        rutUsuario: req.user.rut,
        rol: req.user.rol,
        accion: 'ACCESO_DENEGADO_ROL',
        recurso: req.originalUrl,
        detalle: `Intento de acceso sin privilegios. Rol requerido: ${allowedRoles.join(', ')}`,
        ipOrigen: getClientIp(req),
      });
      return res.status(403).json({
        error: 'Acceso denegado: no tienes permisos para este recurso.',
      });
    }
    return next();
  };
}

/**
 * OWASP A01 (Broken Access Control - Prevención de IDOR):
 * Verifica que el RUT solicitado pertenezca al paciente autenticado,
 * salvo que el solicitante tenga rol PERSONAL_CESFAM.
 */
export function preventIdorByRut(req, res, next) {
  const targetRut = normalizeRut(req.params.rut || '');
  if (!targetRut) {
    return res.status(400).json({ error: 'RUT inválido en la solicitud.' });
  }

  if (req.user.rol !== 'PERSONAL_CESFAM' && req.user.rut !== targetRut) {
    registrarAuditoria({
      usuarioId: req.user.id,
      rutUsuario: req.user.rut,
      rol: req.user.rol,
      accion: 'INTENTO_IDOR_BLOQUEADO',
      recurso: req.originalUrl,
      detalle: `Paciente ${req.user.rut} intentó consultar datos clínicos del RUT ${targetRut}.`,
      ipOrigen: getClientIp(req),
    });
    return res.status(403).json({
      error: 'Acceso denegado: no puedes consultar información de otro paciente.',
    });
  }

  return next();
}
