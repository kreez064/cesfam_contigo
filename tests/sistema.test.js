import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from 'vitest';

const TEST_DB_PATH = path.resolve('server/db/test-cesfam.sqlite');
process.env.NODE_ENV = 'test';
process.env.DB_PATH = TEST_DB_PATH;

const { getDb, closeDb } = await import('../server/db/database.js');
const { seedDatabase } = await import('../server/db/seed.js');
const { createApp } = await import('../server/app.js');
const {
  clearAllSessions,
  _setSessionLastActivityForTest,
} = await import('../server/middleware/auth.js');

const app = createApp();

async function loginAs(rut, password) {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ rut, password });
  return res;
}

describe('CESFAM Contigo — Suite Funcional, Seguridad OWASP y Regresión QA', () => {
  let seedIds;

  beforeAll(() => {
    if (fs.existsSync(TEST_DB_PATH)) {
      fs.rmSync(TEST_DB_PATH, { force: true });
    }
    getDb(TEST_DB_PATH);
  });

  beforeEach(() => {
    clearAllSessions();
    seedIds = seedDatabase({ reset: true });
  });

  afterAll(() => {
    closeDb();
    for (const suffix of ['', '-wal', '-shm']) {
      const target = `${TEST_DB_PATH}${suffix}`;
      if (fs.existsSync(target)) {
        fs.rmSync(target, { force: true });
      }
    }
  });

  // ---------------------------------------------------------------------------
  // 1. PRUEBAS FUNCIONALES
  // ---------------------------------------------------------------------------
  describe('Pruebas Funcionales (HU01 - HU14)', () => {
    it('HU02 & HU11: expone horarios públicos sin sesión y catálogo completo en modalidad mixta', async () => {
      const res = await request(app).get('/api/public/info');
      expect(res.status).toBe(200);
      expect(res.body.cesfam.telefono).toBe('+56 2 2555 0140');

      const mapa = Object.fromEntries(
        res.body.prestaciones.map((p) => [p.nombre, p.modalidad])
      );
      expect(mapa).toEqual({
        'Medicina General': 'AUTOMATICA',
        Odontología: 'AUTOMATICA',
        Matrona: 'CONFIRMACION',
        Psicología: 'CONFIRMACION',
        Curaciones: 'AUTOMATICA',
        Exámenes: 'CONFIRMACION',
      });
    });

    it('HU01 & RNF01: registra paciente con RUT válido, almacena hash bcrypt y permite login', async () => {
      const badRut = await request(app).post('/api/auth/register').send({
        rut: '11.111.111-9',
        nombre: 'Prueba Inválida',
        password: 'Password2026',
      });
      expect(badRut.status).toBe(400);

      const reg = await request(app).post('/api/auth/register').send({
        rut: '11.111.111-1',
        nombre: 'Sofía Castro Morales',
        correo: 'sofia@correo.cl',
        password: 'MiClaveSegura2026',
      });
      expect(reg.status).toBe(201);
      expect(reg.body.user.rol).toBe('PACIENTE');

      const db = getDb();
      const row = db
        .prepare('SELECT password_hash FROM Usuarios WHERE rut = ?')
        .get('11111111-1');
      expect(row.password_hash).not.toBe('MiClaveSegura2026');
      expect(row.password_hash.startsWith('$2')).toBe(true);

      const login = await loginAs('11.111.111-1', 'MiClaveSegura2026');
      expect(login.status).toBe(200);
      expect(login.body.token).toBeTruthy();
      expect(login.body.user.rut).toBe('11111111-1');
    });

    it('HU03 & QA Hallazgo #2: reserva automática inmediata y bloqueo ante doble clic concurrente', async () => {
      const login1 = await loginAs('16.345.890-K', 'Paciente2026!');
      const login2 = await loginAs('18.456.123-9', 'Paciente2026!');

      const prestacionId = seedIds.prestacionIds['MED-GEN'];
      const cupoId = seedIds.medCupo1;

      const [resA, resB] = await Promise.all([
        request(app)
          .post('/api/paciente/citas/automatica')
          .set('Authorization', `Bearer ${login1.body.token}`)
          .send({ prestacionId, cupoId }),
        request(app)
          .post('/api/paciente/citas/automatica')
          .set('Authorization', `Bearer ${login2.body.token}`)
          .send({ prestacionId, cupoId }),
      ]);

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);

      const exitosa = resA.status === 201 ? resA : resB;
      expect(exitosa.body.cita.estado).toBe('RESERVADA');
    });

    it('HU12 & HU04: solicitud con confirmación, prevención de duplicados y retiro por paciente', async () => {
      const login = await loginAs('16.345.890-K', 'Paciente2026!');
      const token = login.body.token;
      const examId = seedIds.prestacionIds.EXAM;

      const crea = await request(app)
        .post('/api/paciente/solicitudes')
        .set('Authorization', `Bearer ${token}`)
        .send({
          prestacionId: examId,
          motivoConsulta: 'Toma de muestra perfil bioquímico en ayunas',
          preferenciaHoraria: 'Mañana (08:30 - 12:00)',
        });
      expect(crea.status).toBe(201);
      expect(crea.body.solicitud.estado).toBe('SOLICITADA');
      expect(crea.body.solicitud.codigo_comprobante).toMatch(/^SOL-/);

      // Segundo intento para misma prestación debe rechazarse (409)
      const dup = await request(app)
        .post('/api/paciente/solicitudes')
        .set('Authorization', `Bearer ${token}`)
        .send({
          prestacionId: examId,
          motivoConsulta: 'Intento duplicado para exámenes',
          preferenciaHoraria: 'Mañana',
        });
      expect(dup.status).toBe(409);

      // Retirar solicitud (pasa a ANULADA)
      const retirar = await request(app)
        .patch(`/api/paciente/solicitudes/${crea.body.solicitud.id}/retirar`)
        .set('Authorization', `Bearer ${token}`);
      expect(retirar.status).toBe(200);

      const misHoras = await request(app)
        .get('/api/paciente/mis-horas')
        .set('Authorization', `Bearer ${token}`);
      const anulada = misHoras.body.pasadas.find(
        (x) => x.tipoRegistro === 'SOLICITUD' && x.id === crea.body.solicitud.id
      );
      expect(anulada?.estado).toBe('ANULADA');
    });

    it('HU05: regla de anulación de 24 horas (permite >= 24h liberando cupo; bloquea < 24h mostrando teléfono)', async () => {
      const login = await loginAs('16.345.890-K', 'Paciente2026!');
      const token = login.body.token;

      const misHoras = await request(app)
        .get('/api/paciente/mis-horas')
        .set('Authorization', `Bearer ${token}`);

      const citaLejana = misHoras.body.proximas.find((c) => c.puedeAnular === true);
      const citaCercana = misHoras.body.proximas.find((c) => c.puedeAnular === false);
      expect(citaLejana).toBeTruthy();
      expect(citaCercana).toBeTruthy();

      // Bloqueada < 24h
      const blockRes = await request(app)
        .patch(`/api/paciente/citas/${citaCercana.id}/anular`)
        .set('Authorization', `Bearer ${token}`);
      expect(blockRes.status).toBe(400);
      expect(blockRes.body.telefonoCesfam).toBe('+56 2 2555 0140');

      // Permitida >= 24h y libera el cupo
      const okRes = await request(app)
        .patch(`/api/paciente/citas/${citaLejana.id}/anular`)
        .set('Authorization', `Bearer ${token}`);
      expect(okRes.status).toBe(200);

      const db = getDb();
      const cupo = db
        .prepare('SELECT disponible FROM CuposDisponibles WHERE id = ?')
        .get(citaLejana.cupo_id);
      expect(cupo.disponible).toBe(1);
    });

    it('HU13 & QA Hallazgo #1: panel SOME ordena por antigüedad, exige motivo al rechazar y confirma creando cita RESERVADA + notificación', async () => {
      const loginSome = await loginAs('12.345.678-5', 'SomeCesfam2026!');
      const someToken = loginSome.body.token;

      const cola = await request(app)
        .get('/api/some/solicitudes')
        .set('Authorization', `Bearer ${someToken}`);
      expect(cola.status).toBe(200);
      expect(cola.body.pendientes.length).toBeGreaterThanOrEqual(2);
      // Ordenado por antigüedad (creado_en ASC)
      const [primera, segunda] = cola.body.pendientes;
      expect(new Date(primera.creado_en).getTime()).toBeLessThanOrEqual(
        new Date(segunda.creado_en).getTime()
      );

      // QA Hallazgo #1: motivo vacío o solo espacios debe fallar con 400
      const rechazoVacio = await request(app)
        .post(`/api/some/solicitudes/${primera.id}/rechazar`)
        .set('Authorization', `Bearer ${someToken}`)
        .send({ motivoRechazo: '   ' });
      expect(rechazoVacio.status).toBe(400);

      // Rechazo válido
      const rechazoOk = await request(app)
        .post(`/api/some/solicitudes/${primera.id}/rechazar`)
        .set('Authorization', `Bearer ${someToken}`)
        .send({
          motivoRechazo: 'Debe adjuntar orden médica vigente antes de solicitar control.',
        });
      expect(rechazoOk.status).toBe(200);

      // Confirmación válida en la segunda solicitud
      const fechaFutura = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
      const confirmarOk = await request(app)
        .post(`/api/some/solicitudes/${segunda.id}/confirmar`)
        .set('Authorization', `Bearer ${someToken}`)
        .send({
          fechaHora: fechaFutura,
          profesional: 'Ps. Rodrigo Alarcón',
          box: 'Box 7 - Salud Mental',
        });
      expect(confirmarOk.status).toBe(200);
      expect(confirmarOk.body.cita.estado).toBe('RESERVADA');

      // Verificar notificación creada para María (dueña de la segunda solicitud)
      const loginMaria = await loginAs('16.345.890-K', 'Paciente2026!');
      const notifs = await request(app)
        .get('/api/paciente/notificaciones')
        .set('Authorization', `Bearer ${loginMaria.body.token}`);
      expect(
        notifs.body.notificaciones.some((n) => n.tipo === 'CITA_CONFIRMADA')
      ).toBe(true);
    });

    it('HU06-HU10 & HU14: entrega exámenes, vacunas, medicamentos (próximos 3 días), órdenes QR y notificaciones', async () => {
      const login = await loginAs('16.345.890-K', 'Paciente2026!');
      const token = login.body.token;

      const [ex, va, me, or, no] = await Promise.all([
        request(app).get('/api/paciente/examenes').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/paciente/vacunas').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/paciente/medicamentos').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/paciente/ordenes').set('Authorization', `Bearer ${token}`),
        request(app).get('/api/paciente/notificaciones').set('Authorization', `Bearer ${token}`),
      ]);

      expect(ex.body.examenes.some((e) => e.estado === 'Disponible')).toBe(true);
      expect(ex.body.examenes.some((e) => e.estado === 'En proceso')).toBe(true);
      expect(va.body.vacunas.some((v) => v.estado === 'Aplicada')).toBe(true);
      expect(va.body.vacunas.some((v) => v.estado === 'Pendiente')).toBe(true);
      expect(me.body.medicamentos.some((m) => m.proximoRetiro3Dias === true)).toBe(true);
      expect(or.body.ordenes[0].qr_payload).toContain('ORD-CESFAM');
      expect(no.body.notificaciones[0].indicacion_ayuno).toBeTruthy();
    });
  });

  // ---------------------------------------------------------------------------
  // 2. PRUEBAS DE SEGURIDAD (OWASP TOP 10 & LEY 21.459)
  // ---------------------------------------------------------------------------
  describe('Pruebas de Seguridad (OWASP A01, A03, A07, A09 & Ley 21.459)', () => {
    it('RNF02 & OWASP A07: bloquea cuenta por 15 minutos tras 5 intentos fallidos consecutivos', async () => {
      for (let i = 1; i <= 4; i += 1) {
        const res = await loginAs('16.345.890-K', 'ClaveErronea');
        expect(res.status).toBe(401);
      }

      const quinto = await loginAs('16.345.890-K', 'ClaveErronea');
      expect(quinto.status).toBe(423);
      expect(quinto.body.error).toContain('15 minutos');

      // 6to intento incluso con contraseña correcta debe seguir bloqueado (423)
      const sexto = await loginAs('16.345.890-K', 'Paciente2026!');
      expect(sexto.status).toBe(423);
    });

    it('OWASP A07: expira sesión tras 10 minutos de inactividad', async () => {
      const login = await loginAs('16.345.890-K', 'Paciente2026!');
      const token = login.body.token;
      const decoded = jwt.decode(token);

      // Simular 11 minutos de inactividad
      _setSessionLastActivityForTest(decoded.jti, Date.now() - 11 * 60 * 1000);

      const res = await request(app)
        .get('/api/paciente/mis-horas')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
      expect(res.body.error).toContain('inactividad');
    });

    it('OWASP A03: rechaza intento de inyección SQL en login', async () => {
      const sqli = await loginAs("' OR '1'='1' --", 'cualquiera');
      expect(sqli.status).toBe(400);
      expect(sqli.body.token).toBeUndefined();
    });

    it('OWASP A01 (Broken Access Control): paciente recibe 403 Forbidden al intentar acceder a endpoints SOME', async () => {
      const loginPaciente = await loginAs('16.345.890-K', 'Paciente2026!');
      const token = loginPaciente.body.token;

      const r1 = await request(app)
        .get('/api/some/solicitudes')
        .set('Authorization', `Bearer ${token}`);
      expect(r1.status).toBe(403);

      const r2 = await request(app)
        .get('/api/some/auditoria')
        .set('Authorization', `Bearer ${token}`);
      expect(r2.status).toBe(403);
    });

    it('OWASP A01 (IDOR): paciente no puede consultar datos clínicos ni modificar registros de otro RUT', async () => {
      const loginMaria = await loginAs('16.345.890-K', 'Paciente2026!');
      const tokenMaria = loginMaria.body.token;

      // María intenta consultar ficha clínica de Carlos (18.456.123-9)
      const idorClinico = await request(app)
        .get('/api/pacientes/18456123-9/clinico')
        .set('Authorization', `Bearer ${tokenMaria}`);
      expect(idorClinico.status).toBe(403);

      // María intenta retirar solicitud de Carlos
      const db = getDb();
      const solCarlos = db
        .prepare("SELECT s.id FROM Solicitudes s JOIN Usuarios u ON u.id = s.paciente_id WHERE u.rut = '18456123-9'")
        .get();
      const idorSol = await request(app)
        .patch(`/api/paciente/solicitudes/${solCarlos.id}/retirar`)
        .set('Authorization', `Bearer ${tokenMaria}`);
      expect(idorSol.status).toBe(403);
    });

    it('RNF03, OWASP A09 & Ley 21.459: auditoría registra eventos críticos y es inmutable en SQLite', async () => {
      const loginMaria = await loginAs('16.345.890-K', 'Paciente2026!');
      await request(app)
        .get('/api/paciente/examenes')
        .set('Authorization', `Bearer ${loginMaria.body.token}`);
      await request(app)
        .get('/api/paciente/ordenes')
        .set('Authorization', `Bearer ${loginMaria.body.token}`);

      const loginSome = await loginAs('12.345.678-5', 'SomeCesfam2026!');
      const auditRes = await request(app)
        .get('/api/some/auditoria')
        .set('Authorization', `Bearer ${loginSome.body.token}`);

      expect(auditRes.status).toBe(200);
      const acciones = auditRes.body.registros.map((r) => r.accion);
      expect(acciones).toContain('LOGIN_EXITOSO');
      expect(acciones).toContain('CONSULTA_EXAMENES');
      expect(acciones).toContain('CONSULTA_ORDENES_MEDICAS');

      // Verificar inmutabilidad en base de datos (triggers Ley 21.459)
      const db = getDb();
      expect(() => db.exec("DELETE FROM RegistroAuditoria WHERE id > 0")).toThrow();
      expect(() =>
        db.exec("UPDATE RegistroAuditoria SET accion = 'ALTERADA' WHERE id > 0")
      ).toThrow();
    });
  });
});
