import crypto from 'node:crypto';
import express from 'express';
import { getDb, runInTransaction } from '../db/database.js';
import { config } from '../config.js';
import { requireAuth, preventIdorByRut } from '../middleware/auth.js';
import { registrarAuditoria, getClientIp } from '../services/auditService.js';
import { sanitizeText } from '../utils/sanitize.js';

const router = express.Router();

// Todas las rutas del portal paciente requieren sesión activa (OWASP A07)
router.use('/paciente', requireAuth);

/**
 * Lista los cupos disponibles para prestaciones de Reserva Automática.
 */
router.get('/paciente/cupos', (req, res) => {
  const prestacionId = Number(req.query.prestacionId);
  if (!Number.isInteger(prestacionId) || prestacionId <= 0) {
    return res.status(400).json({ error: 'prestacionId inválido.' });
  }

  const db = getDb();
  const prestacion = db
    .prepare('SELECT id, nombre, modalidad FROM Prestaciones WHERE id = ?')
    .get(prestacionId);

  if (!prestacion) {
    return res.status(404).json({ error: 'Prestación no encontrada.' });
  }

  const cupos = db
    .prepare(
      `
      SELECT id, prestacion_id, profesional, fecha_hora, box, disponible
      FROM CuposDisponibles
      WHERE prestacion_id = ?
        AND disponible = 1
        AND fecha_hora > ?
      ORDER BY fecha_hora ASC
    `
    )
    .all(prestacionId, new Date().toISOString());

  return res.json({ prestacion, cupos });
});

/**
 * HU03: Agendamiento en Modalidad Automática.
 * Usa transacción BEGIN IMMEDIATE + UPDATE atómico para evitar doble reserva
 * concurrente (doble clic / condición de carrera).
 */
router.post('/paciente/citas/automatica', (req, res) => {
  const prestacionId = Number(req.body?.prestacionId);
  const cupoId = Number(req.body?.cupoId);

  if (!Number.isInteger(prestacionId) || !Number.isInteger(cupoId)) {
    return res
      .status(400)
      .json({ error: 'Debes seleccionar una prestación y un cupo válido.' });
  }

  const db = getDb();
  const prestacion = db
    .prepare('SELECT id, nombre, modalidad FROM Prestaciones WHERE id = ?')
    .get(prestacionId);

  if (!prestacion) {
    return res.status(404).json({ error: 'Prestación no encontrada.' });
  }

  if (prestacion.modalidad !== 'AUTOMATICA') {
    return res.status(400).json({
      error: `La prestación "${prestacion.nombre}" requiere confirmación del personal SOME y no admite reserva automática.`,
    });
  }

  try {
    const citaCreada = runInTransaction(db, () => {
      const cupo = db
        .prepare(
          'SELECT id, prestacion_id, profesional, fecha_hora, box, disponible FROM CuposDisponibles WHERE id = ?'
        )
        .get(cupoId);

      if (!cupo || cupo.prestacion_id !== prestacionId) {
        const err = new Error('El cupo seleccionado no pertenece a esta prestación.');
        err.status = 404;
        throw err;
      }

      if (new Date(cupo.fecha_hora).getTime() <= Date.now()) {
        const err = new Error('No puedes reservar un horario que ya pasó.');
        err.status = 400;
        throw err;
      }

      // Bloqueo atómico del cupo: solo exactamente 1 solicitud concurrente logra changes === 1
      const lockResult = db
        .prepare(
          'UPDATE CuposDisponibles SET disponible = 0 WHERE id = ? AND prestacion_id = ? AND disponible = 1'
        )
        .run(cupoId, prestacionId);

      if (lockResult.changes !== 1) {
        const err = new Error(
          'Este cupo acaba de ser reservado por otro paciente o ya no está disponible.'
        );
        err.status = 409;
        throw err;
      }

      const insertResult = db
        .prepare(
          `
          INSERT INTO Citas (
            paciente_id, prestacion_id, cupo_id, profesional, box, fecha_hora, estado
          ) VALUES (?, ?, ?, ?, ?, ?, 'RESERVADA')
        `
        )
        .run(
          req.user.id,
          prestacionId,
          cupoId,
          cupo.profesional,
          cupo.box,
          cupo.fecha_hora
        );

      return db
        .prepare(
          `
          SELECT c.*, p.nombre AS prestacion_nombre, p.modalidad
          FROM Citas c
          JOIN Prestaciones p ON p.id = c.prestacion_id
          WHERE c.id = ?
        `
        )
        .get(Number(insertResult.lastInsertRowid));
    });

    registrarAuditoria({
      usuarioId: req.user.id,
      rutUsuario: req.user.rut,
      rol: req.user.rol,
      accion: 'RESERVA_AUTOMATICA_CITA',
      recurso: `/api/paciente/citas/${citaCreada.id}`,
      detalle: `Cita automática RESERVADA en ${prestacion.nombre} con ${citaCreada.profesional}.`,
      ipOrigen: getClientIp(req),
    });

    return res.status(201).json({
      message: 'Hora reservada automáticamente con éxito.',
      cita: citaCreada,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    if (String(err.message).includes('UNIQUE constraint failed')) {
      return res.status(409).json({
        error: 'Este cupo ya se encuentra reservado.',
      });
    }
    throw err;
  }
});

/**
 * HU12: Agendamiento en Modalidad Sujeta a Confirmación.
 * Crea una solicitud en estado SOLICITADA con comprobante único y evita
 * duplicar solicitudes pendientes del mismo paciente para la misma prestación.
 */
router.post('/paciente/solicitudes', (req, res) => {
  const prestacionId = Number(req.body?.prestacionId);
  const motivoConsulta = sanitizeText(req.body?.motivoConsulta, 400);
  const preferenciaHoraria = sanitizeText(req.body?.preferenciaHoraria, 100);

  if (!Number.isInteger(prestacionId) || prestacionId <= 0) {
    return res.status(400).json({ error: 'Prestación inválida.' });
  }
  if (motivoConsulta.length < 5) {
    return res.status(400).json({
      error: 'Describe el motivo de tu solicitud (mínimo 5 caracteres).',
    });
  }
  if (preferenciaHoraria.length < 3) {
    return res.status(400).json({
      error: 'Indica una preferencia horaria (ej. Mañana 08:00-12:00).',
    });
  }

  const db = getDb();
  const prestacion = db
    .prepare('SELECT id, nombre, modalidad FROM Prestaciones WHERE id = ?')
    .get(prestacionId);

  if (!prestacion) {
    return res.status(404).json({ error: 'Prestación no encontrada.' });
  }

  if (prestacion.modalidad !== 'CONFIRMACION') {
    return res.status(400).json({
      error: `La prestación "${prestacion.nombre}" es de Reserva Automática; selecciona un cupo directamente.`,
    });
  }

  // Regla HU12: Evitar duplicar solicitudes pendientes para la misma prestación
  const duplicate = db
    .prepare(
      `
      SELECT id, codigo_comprobante
      FROM Solicitudes
      WHERE paciente_id = ? AND prestacion_id = ? AND estado = 'SOLICITADA'
    `
    )
    .get(req.user.id, prestacionId);

  if (duplicate) {
    return res.status(409).json({
      error: `Ya tienes una solicitud pendiente (${duplicate.codigo_comprobante}) para ${prestacion.nombre}.`,
    });
  }

  const codigoComprobante = `SOL-${new Date().getFullYear()}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;

  const result = db
    .prepare(
      `
      INSERT INTO Solicitudes (
        codigo_comprobante, paciente_id, prestacion_id, motivo_consulta, preferencia_horaria, estado, creado_en
      ) VALUES (?, ?, ?, ?, ?, 'SOLICITADA', ?)
    `
    )
    .run(
      codigoComprobante,
      req.user.id,
      prestacionId,
      motivoConsulta,
      preferenciaHoraria,
      new Date().toISOString()
    );

  const solicitud = db
    .prepare(
      `
      SELECT s.*, p.nombre AS prestacion_nombre, p.modalidad
      FROM Solicitudes s
      JOIN Prestaciones p ON p.id = s.prestacion_id
      WHERE s.id = ?
    `
    )
    .get(Number(result.lastInsertRowid));

  registrarAuditoria({
    usuarioId: req.user.id,
    rutUsuario: req.user.rut,
    rol: req.user.rol,
    accion: 'SOLICITUD_CREADA',
    recurso: `/api/paciente/solicitudes/${solicitud.id}`,
    detalle: `Solicitud ${codigoComprobante} enviada para ${prestacion.nombre}.`,
    ipOrigen: getClientIp(req),
  });

  return res.status(201).json({
    message:
      'Solicitud enviada al personal SOME. Recibirás una notificación cuando sea evaluada.',
    solicitud,
  });
});

/**
 * HU04: Vista "Mis Horas y Solicitudes" separando próximas, pendientes y pasadas.
 */
router.get('/paciente/mis-horas', (req, res) => {
  const db = getDb();
  const nowMs = Date.now();

  const citas = db
    .prepare(
      `
      SELECT c.*, p.nombre AS prestacion_nombre, p.modalidad, p.lugar AS prestacion_lugar
      FROM Citas c
      JOIN Prestaciones p ON p.id = c.prestacion_id
      WHERE c.paciente_id = ?
      ORDER BY c.fecha_hora ASC
    `
    )
    .all(req.user.id);

  const solicitudes = db
    .prepare(
      `
      SELECT s.*, p.nombre AS prestacion_nombre, p.modalidad
      FROM Solicitudes s
      JOIN Prestaciones p ON p.id = s.prestacion_id
      WHERE s.paciente_id = ?
      ORDER BY s.creado_en DESC
    `
    )
    .all(req.user.id);

  const proximas = [];
  const pasadas = [];

  for (const cita of citas) {
    const citaMs = new Date(cita.fecha_hora).getTime();
    const horasRestantes = (citaMs - nowMs) / (1000 * 60 * 60);
    const activa = cita.estado === 'RESERVADA' || cita.estado === 'CONFIRMADA';

    if (activa && citaMs >= nowMs) {
      proximas.push({
        ...cita,
        horasRestantes: Number(horasRestantes.toFixed(1)),
        puedeAnular: horasRestantes >= config.minCancelHours,
      });
    } else {
      pasadas.push({
        ...cita,
        tipoRegistro: 'CITA',
      });
    }
  }

  const pendientes = [];
  for (const sol of solicitudes) {
    if (sol.estado === 'SOLICITADA') {
      pendientes.push(sol);
    } else {
      pasadas.push({
        ...sol,
        tipoRegistro: 'SOLICITUD',
      });
    }
  }

  return res.json({
    proximas,
    pendientes,
    pasadas,
    reglas: {
      horasMinimasAnulacion: config.minCancelHours,
      telefonoCesfam: config.cesfamPhone,
    },
  });
});

/**
 * HU04: Retirar una solicitud en estado SOLICITADA (pasa a ANULADA).
 */
router.patch('/paciente/solicitudes/:id/retirar', (req, res) => {
  const solicitudId = Number(req.params.id);
  if (!Number.isInteger(solicitudId) || solicitudId <= 0) {
    return res.status(400).json({ error: 'ID de solicitud inválido.' });
  }

  const db = getDb();
  const sol = db
    .prepare('SELECT * FROM Solicitudes WHERE id = ?')
    .get(solicitudId);

  if (!sol) {
    return res.status(404).json({ error: 'Solicitud no encontrada.' });
  }

  // OWASP A01: Prevenir IDOR
  if (sol.paciente_id !== req.user.id) {
    registrarAuditoria({
      usuarioId: req.user.id,
      rutUsuario: req.user.rut,
      rol: req.user.rol,
      accion: 'INTENTO_IDOR_BLOQUEADO',
      recurso: req.originalUrl,
      detalle: `Intento de retirar solicitud #${solicitudId} perteneciente a otro usuario.`,
      ipOrigen: getClientIp(req),
    });
    return res.status(403).json({
      error: 'No tienes permiso para modificar esta solicitud.',
    });
  }

  if (sol.estado !== 'SOLICITADA') {
    return res.status(400).json({
      error: `Solo se pueden retirar solicitudes en estado SOLICITADA (estado actual: ${sol.estado}).`,
    });
  }

  db.prepare(
    "UPDATE Solicitudes SET estado = 'ANULADA', resuelto_en = ? WHERE id = ?"
  ).run(new Date().toISOString(), solicitudId);

  registrarAuditoria({
    usuarioId: req.user.id,
    rutUsuario: req.user.rut,
    rol: req.user.rol,
    accion: 'SOLICITUD_RETIRADA',
    recurso: `/api/paciente/solicitudes/${solicitudId}`,
    detalle: `Paciente retiró solicitud ${sol.codigo_comprobante}.`,
    ipOrigen: getClientIp(req),
  });

  return res.json({
    ok: true,
    message: 'Solicitud retirada correctamente (estado ANULADA).',
  });
});

/**
 * HU05: Anular una cita RESERVADA o CONFIRMADA solo si faltan >= 24 horas (libera cupo).
 * Si falta menos de 24 horas, bloquea la anulación y muestra el teléfono del CESFAM.
 */
router.patch('/paciente/citas/:id/anular', (req, res) => {
  const citaId = Number(req.params.id);
  if (!Number.isInteger(citaId) || citaId <= 0) {
    return res.status(400).json({ error: 'ID de cita inválido.' });
  }

  const db = getDb();
  const cita = db.prepare('SELECT * FROM Citas WHERE id = ?').get(citaId);
  if (!cita) {
    return res.status(404).json({ error: 'Cita no encontrada.' });
  }

  // OWASP A01: Prevenir IDOR
  if (cita.paciente_id !== req.user.id) {
    registrarAuditoria({
      usuarioId: req.user.id,
      rutUsuario: req.user.rut,
      rol: req.user.rol,
      accion: 'INTENTO_IDOR_BLOQUEADO',
      recurso: req.originalUrl,
      detalle: `Intento de anular cita #${citaId} de otro paciente.`,
      ipOrigen: getClientIp(req),
    });
    return res
      .status(403)
      .json({ error: 'No tienes permiso para anular esta cita.' });
  }

  if (cita.estado !== 'RESERVADA' && cita.estado !== 'CONFIRMADA') {
    return res.status(400).json({
      error: `Esta cita ya no puede anularse (estado actual: ${cita.estado}).`,
    });
  }

  const horasRestantes =
    (new Date(cita.fecha_hora).getTime() - Date.now()) / (1000 * 60 * 60);

  if (horasRestantes < config.minCancelHours) {
    registrarAuditoria({
      usuarioId: req.user.id,
      rutUsuario: req.user.rut,
      rol: req.user.rol,
      accion: 'ANULACION_BLOQUEADA_24H',
      recurso: `/api/paciente/citas/${citaId}`,
      detalle: `Bloqueada anulación con ${horasRestantes.toFixed(1)}h de anticipación (< 24h).`,
      ipOrigen: getClientIp(req),
    });

    return res.status(400).json({
      error: `No es posible anular por la aplicación cuando faltan menos de 24 horas para la atención. Por favor comunícate con el CESFAM al ${config.cesfamPhone}.`,
      telefonoCesfam: config.cesfamPhone,
      horasRestantes: Number(horasRestantes.toFixed(1)),
    });
  }

  runInTransaction(db, () => {
    db.prepare(
      "UPDATE Citas SET estado = 'ANULADA', anulada_en = ? WHERE id = ?"
    ).run(new Date().toISOString(), citaId);

    if (cita.cupo_id) {
      db.prepare('UPDATE CuposDisponibles SET disponible = 1 WHERE id = ?').run(
        cita.cupo_id
      );
    }
  });

  registrarAuditoria({
    usuarioId: req.user.id,
    rutUsuario: req.user.rut,
    rol: req.user.rol,
    accion: 'CITA_ANULADA',
    recurso: `/api/paciente/citas/${citaId}`,
    detalle: `Cita anulada con ${horasRestantes.toFixed(1)}h de anticipación; cupo liberado.`,
    ipOrigen: getClientIp(req),
  });

  return res.json({
    ok: true,
    message: 'Cita anulada correctamente y cupo liberado para otros pacientes.',
  });
});

/**
 * HU06: Resultados de exámenes (estados Disponible y En proceso) + Auditoría RNF03.
 */
router.get('/paciente/examenes', (req, res) => {
  const db = getDb();
  const examenes = db
    .prepare(
      `
      SELECT id, nombre_examen, fecha_toma, estado, resultado_resumen, valores_referencia, profesional_solicita
      FROM ResultadosExamenes
      WHERE paciente_id = ?
      ORDER BY fecha_toma DESC
    `
    )
    .all(req.user.id);

  registrarAuditoria({
    usuarioId: req.user.id,
    rutUsuario: req.user.rut,
    rol: req.user.rol,
    accion: 'CONSULTA_EXAMENES',
    recurso: '/api/paciente/examenes',
    detalle: `Consulta de resultados de exámenes (${examenes.length} registros).`,
    ipOrigen: getClientIp(req),
  });

  res.json({ examenes });
});

/**
 * HU07: Vacunas (Aplicada y Pendiente).
 */
router.get('/paciente/vacunas', (req, res) => {
  const db = getDb();
  const vacunas = db
    .prepare(
      `
      SELECT id, nombre_vacuna, dosis, fecha, estado, lugar
      FROM Vacunas
      WHERE paciente_id = ?
      ORDER BY fecha DESC
    `
    )
    .all(req.user.id);

  res.json({ vacunas });
});

/**
 * HU08: Retiro de medicamentos (destacando retiros en los próximos 3 días).
 */
router.get('/paciente/medicamentos', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `
      SELECT id, nombre_medicamento, dosis_indicacion, fecha_retiro, estado, farmacia_lugar
      FROM MedicamentosRetiro
      WHERE paciente_id = ?
      ORDER BY fecha_retiro ASC
    `
    )
    .all(req.user.id);

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  const medicamentos = rows.map((m) => {
    const fechaRetiro = new Date(`${m.fecha_retiro}T00:00:00`);
    const diffDays = Math.round(
      (fechaRetiro.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24)
    );
    const proximo3Dias =
      m.estado !== 'Entregado' && diffDays >= 0 && diffDays <= 3;

    return {
      ...m,
      diasParaRetiro: diffDays,
      proximoRetiro3Dias: proximo3Dias,
    };
  });

  res.json({ medicamentos });
});

/**
 * HU09: Órdenes médicas digitales con código QR simulado y vigencia + Auditoría RNF03.
 */
router.get('/paciente/ordenes', (req, res) => {
  const db = getDb();
  const ordenes = db
    .prepare(
      `
      SELECT id, codigo_orden, tipo, descripcion, profesional, fecha_emision, fecha_vigencia, qr_payload
      FROM OrdenesMedicas
      WHERE paciente_id = ?
      ORDER BY fecha_emision DESC
    `
    )
    .all(req.user.id);

  registrarAuditoria({
    usuarioId: req.user.id,
    rutUsuario: req.user.rut,
    rol: req.user.rol,
    accion: 'CONSULTA_ORDENES_MEDICAS',
    recurso: '/api/paciente/ordenes',
    detalle: `Consulta de órdenes médicas digitales (${ordenes.length} registros).`,
    ipOrigen: getClientIp(req),
  });

  res.json({ ordenes });
});

/**
 * HU10 & HU14: Bandeja de notificaciones con indicaciones de exámenes.
 */
router.get('/paciente/notificaciones', (req, res) => {
  const db = getDb();
  const notificaciones = db
    .prepare(
      `
      SELECT *
      FROM Notificaciones
      WHERE paciente_id = ?
      ORDER BY creado_en DESC, id DESC
    `
    )
    .all(req.user.id);

  const noLeidas = notificaciones.filter((n) => n.leida === 0).length;
  res.json({ notificaciones, noLeidas });
});

router.patch('/paciente/notificaciones/:id/leer', (req, res) => {
  const notifId = Number(req.params.id);
  if (!Number.isInteger(notifId) || notifId <= 0) {
    return res.status(400).json({ error: 'ID de notificación inválido.' });
  }

  const db = getDb();
  const notif = db
    .prepare('SELECT id, paciente_id FROM Notificaciones WHERE id = ?')
    .get(notifId);

  if (!notif) {
    return res.status(404).json({ error: 'Notificación no encontrada.' });
  }
  if (notif.paciente_id !== req.user.id) {
    return res.status(403).json({ error: 'Acceso denegado.' });
  }

  db.prepare('UPDATE Notificaciones SET leida = 1 WHERE id = ?').run(notifId);
  res.json({ ok: true });
});

/**
 * OWASP A01 (Prevención explícita de IDOR por RUT):
 * Endpoint parametrizado por RUT. Solo el propio paciente o PERSONAL_CESFAM
 * pueden consultar este resumen clínico.
 */
router.get('/pacientes/:rut/clinico', requireAuth, preventIdorByRut, (req, res) => {
  const db = getDb();
  const paciente = db
    .prepare('SELECT id, rut, nombre, correo, telefono FROM Usuarios WHERE rut = ?')
    .get(req.params.rut.replace(/[^0-9kK]/g, '').toUpperCase().replace(/^(\d+)([0-9K])$/, '$1-$2'));

  if (!paciente) {
    return res.status(404).json({ error: 'Paciente no encontrado.' });
  }

  const examenes = db
    .prepare('SELECT * FROM ResultadosExamenes WHERE paciente_id = ?')
    .all(paciente.id);
  const ordenes = db
    .prepare('SELECT * FROM OrdenesMedicas WHERE paciente_id = ?')
    .all(paciente.id);

  registrarAuditoria({
    usuarioId: req.user.id,
    rutUsuario: req.user.rut,
    rol: req.user.rol,
    accion: 'CONSULTA_CLINICA_POR_RUT',
    recurso: req.originalUrl,
    detalle: `Acceso autorizado a ficha clínica resumida de ${paciente.rut}.`,
    ipOrigen: getClientIp(req),
  });

  res.json({ paciente, examenes, ordenes });
});

export default router;
