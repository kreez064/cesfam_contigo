import express from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/database.js';
import { config } from '../config.js';
import { validateRut } from '../utils/rut.js';
import {
  sanitizeText,
  isValidEmail,
  validatePasswordStrength,
} from '../utils/sanitize.js';
import {
  createSessionToken,
  requireAuth,
  revokeSessionToken,
} from '../middleware/auth.js';
import { registrarAuditoria, getClientIp } from '../services/auditService.js';

const router = express.Router();

/**
 * HU01 & RNF01: Registro de nuevos pacientes con RUT chileno validado
 * y contraseña almacenada con hash + sal (bcrypt).
 */
router.post('/register', (req, res) => {
  const { rut, nombre, correo, telefono, password } = req.body || {};

  const rutCheck = validateRut(rut);
  if (!rutCheck.valid) {
    return res.status(400).json({ error: rutCheck.error });
  }

  const cleanNombre = sanitizeText(nombre, 100);
  if (cleanNombre.length < 3) {
    return res
      .status(400)
      .json({ error: 'El nombre completo debe tener al menos 3 caracteres.' });
  }

  const cleanCorreo = sanitizeText(correo, 120);
  if (!isValidEmail(cleanCorreo)) {
    return res.status(400).json({ error: 'El correo electrónico no es válido.' });
  }

  const cleanTelefono = sanitizeText(telefono, 25);

  const passCheck = validatePasswordStrength(password);
  if (!passCheck.valid) {
    return res.status(400).json({ error: passCheck.error });
  }

  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM Usuarios WHERE rut = ?')
    .get(rutCheck.normalized);

  if (existing) {
    return res
      .status(409)
      .json({ error: 'Ya existe una cuenta registrada con este RUT.' });
  }

  // OWASP A07: Hash seguro con sal automática (bcryptjs)
  const passwordHash = bcrypt.hashSync(password, config.bcryptRounds);

  // OWASP A01: El rol en autorregistro siempre es PACIENTE
  const result = db
    .prepare(
      `
      INSERT INTO Usuarios (rut, nombre, correo, telefono, password_hash, rol)
      VALUES (?, ?, ?, ?, ?, 'PACIENTE')
    `
    )
    .run(
      rutCheck.normalized,
      cleanNombre,
      cleanCorreo || null,
      cleanTelefono || null,
      passwordHash
    );

  const newUserId = Number(result.lastInsertRowid);

  registrarAuditoria({
    usuarioId: newUserId,
    rutUsuario: rutCheck.normalized,
    rol: 'PACIENTE',
    accion: 'REGISTRO_USUARIO',
    recurso: '/api/auth/register',
    detalle: 'Registro exitoso de nuevo paciente.',
    ipOrigen: getClientIp(req),
  });

  return res.status(201).json({
    message: 'Cuenta creada correctamente. Ya puedes iniciar sesión con tu RUT.',
    user: {
      id: newUserId,
      rut: rutCheck.normalized,
      nombre: cleanNombre,
      correo: cleanCorreo || null,
      telefono: cleanTelefono || null,
      rol: 'PACIENTE',
    },
  });
});

/**
 * HU01, RNF01, RNF02, OWASP A03/A07/A09:
 * Inicio de sesión con RUT chileno y contraseña.
 * Bloquea la cuenta por 15 minutos tras 5 intentos fallidos consecutivos.
 */
router.post('/login', (req, res) => {
  const { rut, password } = req.body || {};
  const ip = getClientIp(req);

  const rutCheck = validateRut(rut);
  if (!rutCheck.valid) {
    registrarAuditoria({
      rutUsuario: sanitizeText(String(rut || ''), 30),
      rol: 'ANONIMO',
      accion: 'LOGIN_RUT_INVALIDO',
      recurso: '/api/auth/login',
      detalle: `Intento de login con formato de RUT inválido o posible inyección.`,
      ipOrigen: ip,
    });
    return res.status(400).json({ error: rutCheck.error });
  }

  if (typeof password !== 'string' || password.length === 0) {
    return res.status(400).json({ error: 'Debes ingresar tu contraseña.' });
  }

  const db = getDb();
  // OWASP A03: Consulta 100% parametrizada
  const user = db
    .prepare(
      `
      SELECT id, rut, nombre, correo, telefono, password_hash, rol, intentos_fallidos, bloqueado_hasta
      FROM Usuarios
      WHERE rut = ?
    `
    )
    .get(rutCheck.normalized);

  if (!user) {
    registrarAuditoria({
      rutUsuario: rutCheck.normalized,
      rol: 'ANONIMO',
      accion: 'LOGIN_FALLIDO',
      recurso: '/api/auth/login',
      detalle: 'RUT no registrado.',
      ipOrigen: ip,
    });
    return res.status(401).json({ error: 'RUT o contraseña incorrectos.' });
  }

  const now = Date.now();
  if (user.bloqueado_hasta) {
    const lockUntilMs = new Date(user.bloqueado_hasta).getTime();
    if (lockUntilMs > now) {
      const remainingMinutes = Math.max(1, Math.ceil((lockUntilMs - now) / 60000));
      registrarAuditoria({
        usuarioId: user.id,
        rutUsuario: user.rut,
        rol: user.rol,
        accion: 'LOGIN_BLOQUEADO',
        recurso: '/api/auth/login',
        detalle: `Intento sobre cuenta bloqueada. Restan ${remainingMinutes} min.`,
        ipOrigen: ip,
      });
      return res.status(423).json({
        error: `Cuenta bloqueada temporalmente por superar ${config.maxFailedLoginAttempts} intentos fallidos. Intenta nuevamente en ${remainingMinutes} minuto(s).`,
        bloqueadoHasta: user.bloqueado_hasta,
        minutosRestantes: remainingMinutes,
      });
    }
  }

  const passwordValid = bcrypt.compareSync(password, user.password_hash);
  if (!passwordValid) {
    const nextAttempts =
      user.bloqueado_hasta && new Date(user.bloqueado_hasta).getTime() <= now
        ? 1
        : user.intentos_fallidos + 1;

    if (nextAttempts >= config.maxFailedLoginAttempts) {
      const bloqueadoHasta = new Date(now + config.lockoutDurationMs).toISOString();
      db.prepare(
        'UPDATE Usuarios SET intentos_fallidos = ?, bloqueado_hasta = ? WHERE id = ?'
      ).run(nextAttempts, bloqueadoHasta, user.id);

      registrarAuditoria({
        usuarioId: user.id,
        rutUsuario: user.rut,
        rol: user.rol,
        accion: 'CUENTA_BLOQUEADA_15M',
        recurso: '/api/auth/login',
        detalle: `Cuenta bloqueada por 15 minutos tras ${nextAttempts} intentos fallidos consecutivos.`,
        ipOrigen: ip,
      });

      return res.status(423).json({
        error: `Has superado el máximo de ${config.maxFailedLoginAttempts} intentos fallidos. Tu cuenta ha sido bloqueada por 15 minutos por seguridad.`,
        bloqueadoHasta,
        minutosRestantes: 15,
      });
    }

    db.prepare(
      'UPDATE Usuarios SET intentos_fallidos = ?, bloqueado_hasta = NULL WHERE id = ?'
    ).run(nextAttempts, user.id);

    const remainingAttempts = config.maxFailedLoginAttempts - nextAttempts;
    registrarAuditoria({
      usuarioId: user.id,
      rutUsuario: user.rut,
      rol: user.rol,
      accion: 'LOGIN_FALLIDO',
      recurso: '/api/auth/login',
      detalle: `Contraseña incorrecta (intento ${nextAttempts}/${config.maxFailedLoginAttempts}).`,
      ipOrigen: ip,
    });

    return res.status(401).json({
      error: `RUT o contraseña incorrectos. Te quedan ${remainingAttempts} intento(s) antes del bloqueo por 15 minutos.`,
      intentosFallidos: nextAttempts,
      intentosRestantes: remainingAttempts,
    });
  }

  // Login exitoso: reiniciar contador y emitir JWT
  db.prepare(
    'UPDATE Usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL, ultimo_acceso = ? WHERE id = ?'
  ).run(new Date(now).toISOString(), user.id);

  const token = createSessionToken(user);

  registrarAuditoria({
    usuarioId: user.id,
    rutUsuario: user.rut,
    rol: user.rol,
    accion: 'LOGIN_EXITOSO',
    recurso: '/api/auth/login',
    detalle: 'Inicio de sesión validado correctamente.',
    ipOrigen: ip,
  });

  return res.json({
    token,
    inactivityTimeoutMinutes: Math.round(config.sessionInactivityMs / 60000),
    user: {
      id: user.id,
      rut: user.rut,
      nombre: user.nombre,
      correo: user.correo,
      telefono: user.telefono,
      rol: user.rol,
    },
  });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post('/logout', requireAuth, (req, res) => {
  revokeSessionToken(req.authJti);
  registrarAuditoria({
    usuarioId: req.user.id,
    rutUsuario: req.user.rut,
    rol: req.user.rol,
    accion: 'LOGOUT',
    recurso: '/api/auth/logout',
    detalle: 'Cierre de sesión voluntario.',
    ipOrigen: getClientIp(req),
  });
  res.json({ ok: true, message: 'Sesión cerrada correctamente.' });
});

export default router;
