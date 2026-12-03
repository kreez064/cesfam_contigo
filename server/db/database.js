import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

let dbInstance = null;

/**
 * Inicializa (o retorna) la conexión SQLite con esquema y reglas de integridad.
 * Todas las consultas de la aplicación usan sentencias preparadas parametrizadas
 * (OWASP A03: Injection).
 */
export function getDb(customPath = null) {
  const targetPath = customPath || process.env.DB_PATH || config.dbPath;
  if (dbInstance && dbInstance.__dbPath === targetPath) {
    return dbInstance;
  }

  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignorar cierre previo
    }
    dbInstance = null;
  }

  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.__dbPath = targetPath;

  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  if (targetPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  initSchema(db);
  dbInstance = db;
  return db;
}

export function closeDb() {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignorar
    }
    dbInstance = null;
  }
}

/**
 * Ejecuta una función dentro de una transacción inmediata (BEGIN IMMEDIATE)
 * para garantizar atomicidad y prevenir condiciones de carrera en SQLite.
 */
export function runInTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ya revertida
    }
    throw err;
  }
}

export function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rut TEXT UNIQUE NOT NULL,
      nombre TEXT NOT NULL,
      correo TEXT,
      telefono TEXT,
      password_hash TEXT NOT NULL,
      rol TEXT NOT NULL CHECK(rol IN ('PACIENTE', 'PERSONAL_CESFAM')),
      intentos_fallidos INTEGER NOT NULL DEFAULT 0,
      bloqueado_hasta TEXT,
      ultimo_acceso TEXT,
      creado_en TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Prestaciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo TEXT UNIQUE NOT NULL,
      nombre TEXT NOT NULL,
      descripcion TEXT NOT NULL,
      modalidad TEXT NOT NULL CHECK(modalidad IN ('AUTOMATICA', 'CONFIRMACION')),
      horario_atencion TEXT NOT NULL,
      lugar TEXT NOT NULL,
      duracion_min INTEGER NOT NULL DEFAULT 20
    );

    CREATE TABLE IF NOT EXISTS CuposDisponibles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prestacion_id INTEGER NOT NULL REFERENCES Prestaciones(id) ON DELETE CASCADE,
      profesional TEXT NOT NULL,
      fecha_hora TEXT NOT NULL,
      box TEXT NOT NULL,
      disponible INTEGER NOT NULL DEFAULT 1 CHECK(disponible IN (0, 1))
    );

    CREATE TABLE IF NOT EXISTS Solicitudes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo_comprobante TEXT UNIQUE NOT NULL,
      paciente_id INTEGER NOT NULL REFERENCES Usuarios(id) ON DELETE CASCADE,
      prestacion_id INTEGER NOT NULL REFERENCES Prestaciones(id),
      motivo_consulta TEXT NOT NULL,
      preferencia_horaria TEXT NOT NULL,
      estado TEXT NOT NULL CHECK(estado IN ('SOLICITADA', 'CONFIRMADA', 'RECHAZADA', 'ANULADA')) DEFAULT 'SOLICITADA',
      motivo_rechazo TEXT,
      resuelto_por INTEGER REFERENCES Usuarios(id),
      creado_en TEXT NOT NULL DEFAULT (datetime('now')),
      resuelto_en TEXT
    );

    CREATE TABLE IF NOT EXISTS Citas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paciente_id INTEGER NOT NULL REFERENCES Usuarios(id) ON DELETE CASCADE,
      prestacion_id INTEGER NOT NULL REFERENCES Prestaciones(id),
      cupo_id INTEGER REFERENCES CuposDisponibles(id),
      solicitud_id INTEGER REFERENCES Solicitudes(id),
      profesional TEXT NOT NULL,
      box TEXT NOT NULL,
      fecha_hora TEXT NOT NULL,
      estado TEXT NOT NULL CHECK(estado IN ('RESERVADA', 'CONFIRMADA', 'ANULADA', 'COMPLETADA')) DEFAULT 'RESERVADA',
      creado_en TEXT NOT NULL DEFAULT (datetime('now')),
      anulada_en TEXT
    );

    -- Índice único parcial: evita doble reserva concurrente sobre el mismo cupo activo
    -- mientras permite reutilizar un cupo si la cita previa fue ANULADA.
    CREATE UNIQUE INDEX IF NOT EXISTS idx_citas_cupo_activo
    ON Citas(cupo_id)
    WHERE cupo_id IS NOT NULL AND estado IN ('RESERVADA', 'CONFIRMADA', 'COMPLETADA');

    CREATE TABLE IF NOT EXISTS ResultadosExamenes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paciente_id INTEGER NOT NULL REFERENCES Usuarios(id) ON DELETE CASCADE,
      nombre_examen TEXT NOT NULL,
      fecha_toma TEXT NOT NULL,
      estado TEXT NOT NULL CHECK(estado IN ('Disponible', 'En proceso')),
      resultado_resumen TEXT,
      valores_referencia TEXT,
      profesional_solicita TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Vacunas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paciente_id INTEGER NOT NULL REFERENCES Usuarios(id) ON DELETE CASCADE,
      nombre_vacuna TEXT NOT NULL,
      dosis TEXT NOT NULL,
      fecha TEXT NOT NULL,
      estado TEXT NOT NULL CHECK(estado IN ('Aplicada', 'Pendiente')),
      lugar TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS MedicamentosRetiro (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paciente_id INTEGER NOT NULL REFERENCES Usuarios(id) ON DELETE CASCADE,
      nombre_medicamento TEXT NOT NULL,
      dosis_indicacion TEXT NOT NULL,
      fecha_retiro TEXT NOT NULL,
      estado TEXT NOT NULL CHECK(estado IN ('Listo para retiro', 'Pendiente', 'Entregado')),
      farmacia_lugar TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS OrdenesMedicas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paciente_id INTEGER NOT NULL REFERENCES Usuarios(id) ON DELETE CASCADE,
      codigo_orden TEXT UNIQUE NOT NULL,
      tipo TEXT NOT NULL,
      descripcion TEXT NOT NULL,
      profesional TEXT NOT NULL,
      fecha_emision TEXT NOT NULL,
      fecha_vigencia TEXT NOT NULL,
      qr_payload TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Notificaciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paciente_id INTEGER NOT NULL REFERENCES Usuarios(id) ON DELETE CASCADE,
      titulo TEXT NOT NULL,
      mensaje TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK(tipo IN ('EXAMEN_INDICACION', 'CITA_CONFIRMADA', 'SOLICITUD_RECHAZADA', 'GENERAL')),
      fecha_cita TEXT,
      hora_cita TEXT,
      lugar TEXT,
      indicacion_ayuno TEXT,
      documentos_requeridos TEXT,
      leida INTEGER NOT NULL DEFAULT 0 CHECK(leida IN (0, 1)),
      creado_en TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- OWASP A09 & Ley 21.459: Tabla de auditoría inmutable (solo inserción)
    CREATE TABLE IF NOT EXISTS RegistroAuditoria (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario_id INTEGER,
      rut_usuario TEXT,
      rol TEXT,
      fecha_hora TEXT NOT NULL DEFAULT (datetime('now')),
      accion TEXT NOT NULL,
      recurso TEXT,
      detalle TEXT,
      ip_origen TEXT
    );

    CREATE TRIGGER IF NOT EXISTS trg_auditoria_no_update
    BEFORE UPDATE ON RegistroAuditoria
    BEGIN
      SELECT RAISE(ABORT, 'RegistroAuditoria es inmutable (Ley 21.459)');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_auditoria_no_delete
    BEFORE DELETE ON RegistroAuditoria
    BEGIN
      SELECT RAISE(ABORT, 'RegistroAuditoria es inmutable (Ley 21.459)');
    END;
  `);
}
