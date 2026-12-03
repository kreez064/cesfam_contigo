import express from 'express';
import { getDb, runInTransaction } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { registrarAuditoria, getClientIp } from '../services/auditService.js';
import { sanitizeText } from '../utils/sanitize.js';

const router = express.Router();

// OWASP A01 (Broken Access Control):
// Todas las rutas /api/some/* son exclusivas para rol PERSONAL_CESFAM.
router.use('/some', requireAuth, requireRole('PERSONAL_CESFAM'));

/**
 * HU13: Lista solicitudes en estado SOLICITADA ordenadas por antigüedad (FIFO),
 * además del historial reciente resuelto para trazabilidad del funcionario SOME.
 */
router.get('/some/solicitudes', (_req, res) => {
  const db = getDb();

  const pendientes = db
    .prepare(
      `
      SELECT
        s.*,
        u.rut AS paciente_rut,
        u.nombre AS paciente_nombre,
        u.telefono AS paciente_telefono,
        p.nombre AS prestacion_nombre,
        p.lugar AS prestacion_lugar
      FROM Solicitudes s
      JOIN Usuarios u ON u.id = s.paciente_id
      JOIN Prestaciones p ON p.id = s.prestacion_id
      WHERE s.estado = 'SOLICITADA'
      ORDER BY s.creado_en ASC, s.id ASC
    `
    )
    .all();

  const historial = db
    .prepare(
      `
      SELECT
        s.*,
        u.rut AS paciente_rut,
        u.nombre AS paciente_nombre,
        p.nombre AS prestacion_nombre,
        res.nombre AS resuelto_por_nombre
      FROM Solicitudes s
      JOIN Usuarios u ON u.id = s.paciente_id
      JOIN Prestaciones p ON p.id = s.prestacion_id
      LEFT JOIN Usuarios res ON res.id = s.resuelto_por
      WHERE s.estado != 'SOLICITADA'
      ORDER BY s.resuelto_en DESC, s.id DESC
      LIMIT 30
    `
    )
    .all();

  res.json({ pendientes, historial });
});

/**
 * Lista profesionales y boxes de referencia para facilitar asignación en panel SOME.
 */
router.get('/some/recursos', (_req, res) => {
  res.json({
    profesionales: [
      { nombre: 'Mat. Sofía Herrera', especialidad: 'Matrona', box: 'Box 3 - Salud Sexual' },
      { nombre: 'Mat. Daniela Paredes', especialidad: 'Matrona', box: 'Box 4 - Control Prenatal' },
      { nombre: 'Ps. Rodrigo Alarcón', especialidad: 'Psicología', box: 'Box 7 - Salud Mental' },
      { nombre: 'Ps. Valentina Soto', especialidad: 'Psicología', box: 'Box 8 - Salud Mental' },
      { nombre: 'Téc. Lab. Camila Fuentes', especialidad: 'Exámenes', box: 'Sala Toma de Muestras 1' },
      { nombre: 'Enf. Felipe Cáceres', especialidad: 'Exámenes', box: 'Sala Toma de Muestras 2' },
    ],
  });
});

/**
 * HU13: Confirmar solicitud pendiente -> asigna fecha, hora, profesional y box,
 * crea Cita en estado RESERVADA y dispara notificación interna al paciente.
 */
router.post('/some/solicitudes/:id/confirmar', (req, res) => {
  const solicitudId = Number(req.params.id);
  if (!Number.isInteger(solicitudId) || solicitudId <= 0) {
    return res.status(400).json({ error: 'ID de solicitud inválido.' });
  }

  const fechaHoraRaw = sanitizeText(req.body?.fechaHora, 40);
  const profesional = sanitizeText(req.body?.profesional, 100);
  const box = sanitizeText(req.body?.box, 80);
  const indicacionesExtra = sanitizeText(req.body?.indicaciones, 300);

  const parsedDate = new Date(fechaHoraRaw);
  if (!fechaHoraRaw || Number.isNaN(parsedDate.getTime())) {
    return res
      .status(400)
      .json({ error: 'Debes indicar una fecha y hora válida.' });
  }
  if (parsedDate.getTime() <= Date.now()) {
    return res
      .status(400)
      .json({ error: 'La fecha y hora asignada debe ser futura.' });
  }
  if (profesional.length < 3 || box.length < 2) {
    return res.status(400).json({
      error: 'Debes indicar el profesional asignado y el box/sala.',
    });
  }

  const db = getDb();

  try {
    const resultado = runInTransaction(db, () => {
      const solicitud = db
        .prepare(
          `
          SELECT s.*, p.nombre AS prestacion_nombre, u.rut AS paciente_rut
          FROM Solicitudes s
          JOIN Prestaciones p ON p.id = s.prestacion_id
          JOIN Usuarios u ON u.id = s.paciente_id
          WHERE s.id = ?
        `
        )
        .get(solicitudId);

      if (!solicitud) {
        const err = new Error('Solicitud no encontrada.');
        err.status = 404;
        throw err;
      }

      if (solicitud.estado !== 'SOLICITADA') {
        const err = new Error(
          `La solicitud ya fue procesada (estado actual: ${solicitud.estado}).`
        );
        err.status = 409;
        throw err;
      }

      const nowIso = new Date().toISOString();
      const fechaIso = parsedDate.toISOString();

      db.prepare(
        `
        UPDATE Solicitudes
        SET estado = 'CONFIRMADA', resuelto_por = ?, resuelto_en = ?
        WHERE id = ?
      `
      ).run(req.user.id, nowIso, solicitudId);

      // HU13: Crea Cita en estado RESERVADA
      const citaRes = db
        .prepare(
          `
          INSERT INTO Citas (
            paciente_id, prestacion_id, solicitud_id, profesional, box, fecha_hora, estado
          ) VALUES (?, ?, ?, ?, ?, ?, 'RESERVADA')
        `
        )
        .run(
          solicitud.paciente_id,
          solicitud.prestacion_id,
          solicitudId,
          profesional,
          box,
          fechaIso
        );

      const fechaStr = fechaIso.slice(0, 10);
      const horaStr = parsedDate.toTimeString().slice(0, 5);
      const esExamen = solicitud.prestacion_nombre.toLowerCase().includes('exámen');

      // Dispara notificación interna al paciente
      db.prepare(
        `
        INSERT INTO Notificaciones (
          paciente_id, titulo, mensaje, tipo, fecha_cita, hora_cita, lugar,
          indicacion_ayuno, documentos_requeridos, creado_en
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      ).run(
        solicitud.paciente_id,
        `Hora confirmada: ${solicitud.prestacion_nombre}`,
        `Tu solicitud ${solicitud.codigo_comprobante} fue confirmada con ${profesional}. ${indicacionesExtra}`.trim(),
        esExamen ? 'EXAMEN_INDICACION' : 'CITA_CONFIRMADA',
        fechaStr,
        horaStr,
        box,
        esExamen ? 'Ayuno de 8 horas si corresponde a exámenes de sangre.' : 'No requiere ayuno.',
        'Cédula de identidad y orden médica vigente (si aplica).',
        nowIso
      );

      const cita = db
        .prepare('SELECT * FROM Citas WHERE id = ?')
        .get(Number(citaRes.lastInsertRowid));

      return { solicitud, cita };
    });

    registrarAuditoria({
      usuarioId: req.user.id,
      rutUsuario: req.user.rut,
      rol: req.user.rol,
      accion: 'SOME_CONFIRMA_SOLICITUD',
      recurso: `/api/some/solicitudes/${solicitudId}`,
      detalle: `Solicitud ${resultado.solicitud.codigo_comprobante} confirmada. Cita #${resultado.cita.id} asignada a ${profesional}.`,
      ipOrigen: getClientIp(req),
    });

    return res.json({
      ok: true,
      message: 'Solicitud confirmada, cita reservada y paciente notificado.',
      cita: resultado.cita,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    throw err;
  }
});

/**
 * HU13: Rechazar solicitud pendiente -> exige motivo obligatorio (mínimo 5 caracteres),
 * pasa a RECHAZADA y dispara notificación al paciente.
 * (Corregido Hallazgo QA #1: validación estricta contra motivos vacíos o en blanco).
 */
router.post('/some/solicitudes/:id/rechazar', (req, res) => {
  const solicitudId = Number(req.params.id);
  if (!Number.isInteger(solicitudId) || solicitudId <= 0) {
    return res.status(400).json({ error: 'ID de solicitud inválido.' });
  }

  const motivoRechazo = sanitizeText(req.body?.motivoRechazo, 400);
  if (motivoRechazo.length < 5) {
    return res.status(400).json({
      error:
        'El motivo de rechazo es obligatorio y debe tener al menos 5 caracteres.',
    });
  }

  const db = getDb();

  try {
    const solicitud = runInTransaction(db, () => {
      const sol = db
        .prepare(
          `
          SELECT s.*, p.nombre AS prestacion_nombre
          FROM Solicitudes s
          JOIN Prestaciones p ON p.id = s.prestacion_id
          WHERE s.id = ?
        `
        )
        .get(solicitudId);

      if (!sol) {
        const err = new Error('Solicitud no encontrada.');
        err.status = 404;
        throw err;
      }
      if (sol.estado !== 'SOLICITADA') {
        const err = new Error(
          `La solicitud ya fue procesada (estado actual: ${sol.estado}).`
        );
        err.status = 409;
        throw err;
      }

      const nowIso = new Date().toISOString();
      db.prepare(
        `
        UPDATE Solicitudes
        SET estado = 'RECHAZADA', motivo_rechazo = ?, resuelto_por = ?, resuelto_en = ?
        WHERE id = ?
      `
      ).run(motivoRechazo, req.user.id, nowIso, solicitudId);

      db.prepare(
        `
        INSERT INTO Notificaciones (
          paciente_id, titulo, mensaje, tipo, creado_en
        ) VALUES (?, ?, ?, 'SOLICITUD_RECHAZADA', ?)
      `
      ).run(
        sol.paciente_id,
        `Solicitud rechazada: ${sol.prestacion_nombre}`,
        `Tu solicitud ${sol.codigo_comprobante} no pudo ser agendada. Motivo indicado por SOME: ${motivoRechazo}`,
        nowIso
      );

      return sol;
    });

    registrarAuditoria({
      usuarioId: req.user.id,
      rutUsuario: req.user.rut,
      rol: req.user.rol,
      accion: 'SOME_RECHAZA_SOLICITUD',
      recurso: `/api/some/solicitudes/${solicitudId}`,
      detalle: `Solicitud ${solicitud.codigo_comprobante} rechazada. Motivo: ${motivoRechazo}`,
      ipOrigen: getClientIp(req),
    });

    return res.json({
      ok: true,
      message: 'Solicitud rechazada y notificación enviada al paciente.',
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    throw err;
  }
});

/**
 * RNF03 & OWASP A09: Visor de auditoría para personal SOME (solo lectura).
 */
router.get('/some/auditoria', (_req, res) => {
  const db = getDb();
  const registros = db
    .prepare(
      `
      SELECT id, usuario_id, rut_usuario, rol, fecha_hora, accion, recurso, detalle, ip_origen
      FROM RegistroAuditoria
      ORDER BY id DESC
      LIMIT 100
    `
    )
    .all();

  res.json({ registros });
});

export default router;
