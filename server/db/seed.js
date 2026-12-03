import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { getDb, closeDb } from './database.js';
import { config } from '../config.js';

function addDays(baseDate, days, hour = 9, minute = 0) {
  const d = new Date(baseDate);
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function formatDateOnly(date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Carga datos iniciales completos (seed) para pruebas y demostración.
 * @param {{ reset?: boolean }} options
 */
export function seedDatabase({ reset = true } = {}) {
  const db = getDb();

  if (reset) {
    db.exec(`
      DELETE FROM Notificaciones;
      DELETE FROM OrdenesMedicas;
      DELETE FROM MedicamentosRetiro;
      DELETE FROM Vacunas;
      DELETE FROM ResultadosExamenes;
      DELETE FROM Citas;
      DELETE FROM Solicitudes;
      DELETE FROM CuposDisponibles;
      DELETE FROM Prestaciones;
      DELETE FROM Usuarios;
    `);
  }

  const now = new Date();
  const rounds = process.env.NODE_ENV === 'test' ? 6 : config.bcryptRounds;

  // 1. Usuarios precargados (RUTs chilenos válidos Módulo 11)
  const passwordPaciente = bcrypt.hashSync('Paciente2026!', rounds);
  const passwordSome = bcrypt.hashSync('SomeCesfam2026!', rounds);

  const insertUser = db.prepare(`
    INSERT INTO Usuarios (rut, nombre, correo, telefono, password_hash, rol)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const mariaId = Number(
    insertUser.run(
      '16345890-K',
      'María Elena González Pérez',
      'maria.gonzalez@correo.cl',
      '+56 9 8123 4567',
      passwordPaciente,
      'PACIENTE'
    ).lastInsertRowid
  );

  const carlosId = Number(
    insertUser.run(
      '18456123-9',
      'Carlos Andrés Muñoz Silva',
      'carlos.munoz@correo.cl',
      '+56 9 7654 3210',
      passwordPaciente,
      'PACIENTE'
    ).lastInsertRowid
  );

  const someId = Number(
    insertUser.run(
      '12345678-5',
      'Patricia Rojas Valenzuela',
      'patricia.rojas@cesfamcontigo.cl',
      '+56 2 2555 0141',
      passwordSome,
      'PERSONAL_CESFAM'
    ).lastInsertRowid
  );

  // 2. Catálogo obligatorio de 6 prestaciones en Modalidad Mixta (HU11)
  const insertPrestacion = db.prepare(`
    INSERT INTO Prestaciones (codigo, nombre, descripcion, modalidad, horario_atencion, lugar, duracion_min)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const prestacionesData = [
    [
      'MED-GEN',
      'Medicina General',
      'Atención médica integral de morbilidad, control crónico y derivaciones.',
      'AUTOMATICA',
      'Lunes a Viernes 08:00 - 17:30',
      'Sector Azul - Box 1 y 2',
      20,
    ],
    [
      'ODON',
      'Odontología',
      'Control dental preventivo, urgencias odontológicas y salud bucal.',
      'AUTOMATICA',
      'Lunes a Viernes 08:30 - 17:00',
      'Sector Verde - Clínica Dental 1',
      30,
    ],
    [
      'MATR',
      'Matrona',
      'Control prenatal, salud sexual y reproductiva, y control ginecológico.',
      'CONFIRMACION',
      'Lunes a Viernes 08:30 - 16:30',
      'Sector Rosa - Box 3 y 4',
      30,
    ],
    [
      'PSIC',
      'Psicología',
      'Evaluación psicosocial, psicoterapia breve y acompañamiento familiar.',
      'CONFIRMACION',
      'Lunes a Jueves 09:00 - 17:00 | Viernes 09:00 - 15:00',
      'Sector Amarillo - Box 7 y 8',
      45,
    ],
    [
      'CURA',
      'Curaciones',
      'Curación avanzada de heridas, retiro de puntos y procedimientos de enfermería.',
      'AUTOMATICA',
      'Lunes a Viernes 08:00 - 18:00 | Sábados 09:00 - 12:30',
      'Sector Azul - Sala de Procedimientos',
      20,
    ],
    [
      'EXAM',
      'Exámenes',
      'Toma de muestras sanguíneas, orina, perfil bioquímico y electrocardiogramas.',
      'CONFIRMACION',
      'Lunes a Viernes 07:30 - 11:30 (toma de muestras)',
      'Pabellón Laboratorio - Sala 1',
      15,
    ],
  ];

  const prestacionIds = {};
  for (const row of prestacionesData) {
    const id = Number(insertPrestacion.run(...row).lastInsertRowid);
    prestacionIds[row[0]] = id;
  }

  // 3. Cupos disponibles para prestaciones de Reserva Automática
  const insertCupo = db.prepare(`
    INSERT INTO CuposDisponibles (prestacion_id, profesional, fecha_hora, box, disponible)
    VALUES (?, ?, ?, ?, ?)
  `);

  // Medicina General: varios cupos (> 24h y alguno cercano)
  const medCupo1 = Number(
    insertCupo.run(
      prestacionIds['MED-GEN'],
      'Dra. Javiera Morales',
      addDays(now, 2, 9, 30).toISOString(),
      'Box 1 - Sector Azul',
      1
    ).lastInsertRowid
  );
  insertCupo.run(
    prestacionIds['MED-GEN'],
    'Dr. Andrés Riquelme',
    addDays(now, 2, 11, 0).toISOString(),
    'Box 2 - Sector Azul',
    1
  );
  insertCupo.run(
    prestacionIds['MED-GEN'],
    'Dra. Javiera Morales',
    addDays(now, 3, 15, 30).toISOString(),
    'Box 1 - Sector Azul',
    1
  );

  // Odontología
  insertCupo.run(
    prestacionIds['ODON'],
    'Dr. Sebastián Vega',
    addDays(now, 2, 10, 0).toISOString(),
    'Clínica Dental 1',
    1
  );
  insertCupo.run(
    prestacionIds['ODON'],
    'Dra. Constanza Díaz',
    addDays(now, 4, 14, 30).toISOString(),
    'Clínica Dental 2',
    1
  );

  // Curaciones
  insertCupo.run(
    prestacionIds['CURA'],
    'Enf. Nicolás Contreras',
    addDays(now, 1, 16, 0).toISOString(),
    'Sala Procedimientos 1',
    1
  );
  insertCupo.run(
    prestacionIds['CURA'],
    'TENS Marcela Lagos',
    addDays(now, 3, 10, 30).toISOString(),
    'Sala Procedimientos 1',
    1
  );

  // 4. Citas precargadas para María (1 próxima >=24h, 1 próxima <24h para probar regla 24h, 1 pasada)
  const insertCita = db.prepare(`
    INSERT INTO Citas (paciente_id, prestacion_id, cupo_id, profesional, box, fecha_hora, estado)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  // Cupo ocupado para cita futura (>48h)
  const cupoReservadoMaria = Number(
    insertCupo.run(
      prestacionIds['MED-GEN'],
      'Dr. Andrés Riquelme',
      addDays(now, 3, 9, 0).toISOString(),
      'Box 2 - Sector Azul',
      0
    ).lastInsertRowid
  );
  insertCita.run(
    mariaId,
    prestacionIds['MED-GEN'],
    cupoReservadoMaria,
    'Dr. Andrés Riquelme',
    'Box 2 - Sector Azul',
    addDays(now, 3, 9, 0).toISOString(),
    'RESERVADA'
  );

  // Cita en menos de 24 horas (en 8 horas) para evidenciar bloqueo de anulación <24h
  const citaMenos24h = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const cupoCercano = Number(
    insertCupo.run(
      prestacionIds['CURA'],
      'Enf. Nicolás Contreras',
      citaMenos24h.toISOString(),
      'Sala Procedimientos 1',
      0
    ).lastInsertRowid
  );
  insertCita.run(
    mariaId,
    prestacionIds['CURA'],
    cupoCercano,
    'Enf. Nicolás Contreras',
    'Sala Procedimientos 1',
    citaMenos24h.toISOString(),
    'CONFIRMADA'
  );

  // Cita pasada completada
  insertCita.run(
    mariaId,
    prestacionIds['ODON'],
    null,
    'Dr. Sebastián Vega',
    'Clínica Dental 1',
    addDays(now, -12, 10, 30).toISOString(),
    'COMPLETADA'
  );

  // 5. Solicitudes pendientes (para panel SOME y vista Mis Solicitudes)
  const insertSolicitud = db.prepare(`
    INSERT INTO Solicitudes (codigo_comprobante, paciente_id, prestacion_id, motivo_consulta, preferencia_horaria, estado, creado_en)
    VALUES (?, ?, ?, ?, ?, 'SOLICITADA', ?)
  `);

  insertSolicitud.run(
    'SOL-2026-A101',
    carlosId,
    prestacionIds['MATR'],
    'Control ginecológico anual y renovación de método.',
    'Mañana (08:30 - 12:00)',
    new Date(now.getTime() - 36 * 60 * 60 * 1000).toISOString()
  );

  insertSolicitud.run(
    'SOL-2026-B202',
    mariaId,
    prestacionIds['PSIC'],
    'Evaluación inicial por estrés laboral y trastornos del sueño.',
    'Tarde (14:00 - 17:00)',
    new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString()
  );

  // 6. Resultados de Exámenes (HU06: Disponible y En proceso)
  const insertExamen = db.prepare(`
    INSERT INTO ResultadosExamenes (paciente_id, nombre_examen, fecha_toma, estado, resultado_resumen, valores_referencia, profesional_solicita)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertExamen.run(
    mariaId,
    'Perfil Lipídico y Glicemia en Ayunas',
    formatDateOnly(addDays(now, -7)),
    'Disponible',
    'Glicemia: 91 mg/dL (Normal). Colesterol Total: 184 mg/dL. HDL: 56 mg/dL. Triglicéridos: 118 mg/dL.',
    'Glicemia 70-99 mg/dL | Colesterol < 200 mg/dL',
    'Dra. Javiera Morales'
  );
  insertExamen.run(
    mariaId,
    'Hemograma Completo + VHS',
    formatDateOnly(addDays(now, -7)),
    'Disponible',
    'Hemoglobina: 13.4 g/dL. Leucocitos: 6.800 /mm3. Plaquetas: 245.000 /mm3. Sin alteraciones.',
    'Hb 12.0-16.0 g/dL | Leucocitos 4.500-11.000 /mm3',
    'Dra. Javiera Morales'
  );
  insertExamen.run(
    mariaId,
    'TSH y T4 Libre (Perfil Tiroideo)',
    formatDateOnly(addDays(now, -1)),
    'En proceso',
    'Muestra en análisis en Laboratorio Clínico Comunal.',
    'Resultado estimado en 48 horas hábiles.',
    'Dr. Andrés Riquelme'
  );

  // Examen para Carlos también (para pruebas de IDOR)
  insertExamen.run(
    carlosId,
    'Examen Orina Completa',
    formatDateOnly(addDays(now, -4)),
    'Disponible',
    'Resultado confidencial del paciente Carlos Muñoz: Sin infección urinaria.',
    'Negativo',
    'Dra. Javiera Morales'
  );

  // 7. Vacunas (HU07: Aplicada y Pendiente)
  const insertVacuna = db.prepare(`
    INSERT INTO Vacunas (paciente_id, nombre_vacuna, dosis, fecha, estado, lugar)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertVacuna.run(
    mariaId,
    'Influenza Estacional 2026',
    'Dosis anual',
    formatDateOnly(addDays(now, -60)),
    'Aplicada',
    'Vacunatorio CESFAM Contigo'
  );
  insertVacuna.run(
    mariaId,
    'COVID-19 Refuerzo Bivalente',
    'Refuerzo anual',
    formatDateOnly(addDays(now, -190)),
    'Aplicada',
    'Vacunatorio CESFAM Contigo'
  );
  insertVacuna.run(
    mariaId,
    'dTpa (Difteria, Tétanos, Tos Convulsiva)',
    'Refuerzo adulto',
    formatDateOnly(addDays(now, 15)),
    'Pendiente',
    'Vacunatorio CESFAM Contigo'
  );

  // 8. Retiro de Medicamentos (HU08: destacando retiros en los próximos 3 días)
  const insertMed = db.prepare(`
    INSERT INTO MedicamentosRetiro (paciente_id, nombre_medicamento, dosis_indicacion, fecha_retiro, estado, farmacia_lugar)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertMed.run(
    mariaId,
    'Losartán 50 mg (30 comprimidos)',
    '1 comprimido cada 24 horas en la mañana',
    formatDateOnly(addDays(now, 1)),
    'Listo para retiro',
    'Farmacia CESFAM - Ventanilla 2'
  );
  insertMed.run(
    mariaId,
    'Metformina 850 mg (60 comprimidos)',
    '1 comprimido con desayuno y cena',
    formatDateOnly(addDays(now, 2)),
    'Listo para retiro',
    'Farmacia CESFAM - Ventanilla 2'
  );
  insertMed.run(
    mariaId,
    'Vitamina D3 1000 UI (30 cápsulas)',
    '1 cápsula diaria después del almuerzo',
    formatDateOnly(addDays(now, 14)),
    'Pendiente',
    'Farmacia CESFAM - Ventanilla 1'
  );

  // 9. Órdenes Médicas Digitales con QR y Vigencia (HU09)
  const insertOrden = db.prepare(`
    INSERT INTO OrdenesMedicas (paciente_id, codigo_orden, tipo, descripcion, profesional, fecha_emision, fecha_vigencia, qr_payload)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const emision = formatDateOnly(addDays(now, -5));
  const vigencia = formatDateOnly(addDays(now, 25));
  insertOrden.run(
    mariaId,
    'ORD-CESFAM-2026-0891',
    'Examen de Laboratorio',
    'Ecografía Abdominal + Pruebas Hepáticas de control',
    'Dra. Javiera Morales',
    emision,
    vigencia,
    `CESFAM-CONTIGO|ORD-CESFAM-2026-0891|16345890-K|VIG:${vigencia}`
  );
  insertOrden.run(
    mariaId,
    'ORD-CESFAM-2026-0914',
    'Interconsulta Especialidad',
    'Derivación a Oftalmología - Fondo de ojo preventivo',
    'Dr. Andrés Riquelme',
    formatDateOnly(addDays(now, -2)),
    formatDateOnly(addDays(now, 58)),
    `CESFAM-CONTIGO|ORD-CESFAM-2026-0914|16345890-K|VIG:${formatDateOnly(addDays(now, 58))}`
  );

  insertOrden.run(
    carlosId,
    'ORD-CESFAM-2026-0999',
    'Examen de Laboratorio',
    'Radiografía de Tórax AP/LAT',
    'Dra. Javiera Morales',
    emision,
    vigencia,
    `CESFAM-CONTIGO|ORD-CESFAM-2026-0999|18456123-9|VIG:${vigencia}`
  );

  // 10. Notificaciones con indicaciones detalladas de exámenes (HU10, HU14)
  const insertNotif = db.prepare(`
    INSERT INTO Notificaciones (
      paciente_id, titulo, mensaje, tipo, fecha_cita, hora_cita, lugar,
      indicacion_ayuno, documentos_requeridos, leida, creado_en
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertNotif.run(
    mariaId,
    'Indicaciones para toma de exámenes de sangre',
    'Recuerda presentarte 15 minutos antes de tu hora programada para validación en mesón de laboratorio.',
    'EXAMEN_INDICACION',
    formatDateOnly(addDays(now, 5)),
    '08:15',
    'Pabellón Laboratorio - Sala 1 (Piso 1)',
    'Ayuno estricto de 8 a 12 horas (solo puedes beber agua pura). No consumir café ni lácteos.',
    'Cédula de identidad física y Orden Médica Digital ORD-CESFAM-2026-0891.',
    0,
    now.toISOString()
  );

  insertNotif.run(
    mariaId,
    'Medicamentos listos para retiro en Farmacia',
    'Tienes 2 recetas disponibles para retiro dentro de los próximos 3 días en Ventanilla 2.',
    'GENERAL',
    formatDateOnly(addDays(now, 1)),
    '09:00 - 16:30',
    'Farmacia CESFAM - Ventanilla 2',
    'No aplica.',
    'Cédula de identidad del paciente o tutor autorizado.',
    0,
    new Date(now.getTime() - 3600 * 1000).toISOString()
  );

  return {
    mariaId,
    carlosId,
    someId,
    prestacionIds,
    medCupo1,
  };
}

export function seedDatabaseIfEmpty() {
  const db = getDb();
  const count = db.prepare('SELECT COUNT(*) AS total FROM Prestaciones').get().total;
  if (count === 0) {
    seedDatabase({ reset: false });
  }
}

// Ejecutar directamente si se invoca via `npm run seed`
const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  const summary = seedDatabase({ reset: true });
  console.log('✅ Base de datos CESFAM Contigo inicializada y precargada (seed):');
  console.log('   - Paciente Demo 1: RUT 16.345.890-K | Clave: Paciente2026!');
  console.log('   - Paciente Demo 2: RUT 18.456.123-9 | Clave: Paciente2026!');
  console.log('   - Personal SOME  : RUT 12.345.678-5 | Clave: SomeCesfam2026!');
  console.log('   - Prestaciones   :', Object.keys(summary.prestacionIds).length);
  closeDb();
}
