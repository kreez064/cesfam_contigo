import express from 'express';
import { getDb } from '../db/database.js';
import { config } from '../config.js';

const router = express.Router();

/**
 * HU02: Acceso público a horarios de atención por servicio del CESFAM
 * y visualización previa de modalidad (Automática vs Confirmación).
 */
router.get('/info', (_req, res) => {
  const db = getDb();
  const prestaciones = db
    .prepare(
      `
      SELECT
        p.id,
        p.codigo,
        p.nombre,
        p.descripcion,
        p.modalidad,
        p.horario_atencion,
        p.lugar,
        p.duracion_min,
        (
          SELECT COUNT(*)
          FROM CuposDisponibles c
          WHERE c.prestacion_id = p.id
            AND c.disponible = 1
            AND c.fecha_hora > ?
        ) AS cupos_disponibles
      FROM Prestaciones p
      ORDER BY p.id ASC
    `
    )
    .all(new Date().toISOString());

  res.json({
    cesfam: {
      nombre: config.cesfamName,
      direccion: config.cesfamAddress,
      telefono: config.cesfamPhone,
      horarioGeneral: 'Lunes a Viernes 08:00 - 20:00 | Sábados 09:00 - 13:00 (Urgencia)',
    },
    prestaciones,
  });
});

router.get('/prestaciones', (_req, res) => {
  const db = getDb();
  const prestaciones = db
    .prepare(
      `
      SELECT id, codigo, nombre, descripcion, modalidad, horario_atencion, lugar, duracion_min
      FROM Prestaciones
      ORDER BY id ASC
    `
    )
    .all();

  res.json({ prestaciones });
});

export default router;
