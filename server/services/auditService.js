import { getDb } from '../db/database.js';
import { sanitizeText } from '../utils/sanitize.js';

/**
 * OWASP A09 (Security Logging and Monitoring Failures) & Ley 21.459 (Delitos Informáticos):
 * Registra eventos de seguridad y trazabilidad clínica en la tabla inmutable RegistroAuditoria.
 */
export function registrarAuditoria({
  usuarioId = null,
  rutUsuario = null,
  rol = 'ANONIMO',
  accion,
  recurso = null,
  detalle = null,
  ipOrigen = null,
}) {
  try {
    const db = getDb();
    const stmt = db.prepare(`
      INSERT INTO RegistroAuditoria (
        usuario_id, rut_usuario, rol, fecha_hora, accion, recurso, detalle, ip_origen
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      usuarioId,
      rutUsuario ? sanitizeText(rutUsuario, 20) : null,
      sanitizeText(rol || 'ANONIMO', 30),
      new Date().toISOString(),
      sanitizeText(accion, 100),
      recurso ? sanitizeText(recurso, 150) : null,
      detalle ? sanitizeText(detalle, 500) : null,
      ipOrigen ? sanitizeText(ipOrigen, 64) : null
    );
  } catch (err) {
    // No interrumpir flujo principal si falla logging, pero alertar en stderr
    console.error('[AUDIT_ERROR]', err.message);
  }
}

export function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}
