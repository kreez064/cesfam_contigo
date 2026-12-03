# Historial de Defectos y Remediación QA — CESFAM Contigo

Este documento registra **2 hallazgos iniciales detectados durante las pruebas internas de QA/Seguridad**, su impacto funcional o de integridad, y la corrección aplicada en el código final (verificada automáticamente en `tests/sistema.test.js`).

---

## Hallazgo #1: Rechazo de solicitud SOME aceptaba motivo vacío o solo espacios (HU13)

- **Estado inicial (Antes):**
  En la primera versión del endpoint `POST /api/some/solicitudes/:id/rechazar`, el controlador solo verificaba `if (!req.body.motivo_rechazo)`, permitiendo que cadenas con espacios en blanco (`"   "`) o mensajes demasiado breves (`"no"`) fueran guardadas como motivo de rechazo, incumpliendo HU13 (motivo obligatorio y claro para el paciente).
- **Riesgo / Impacto:**
  El paciente recibía una notificación de rechazo sin explicación útil, generando reclamos en mesón SOME y pérdida de trazabilidad clínica.
- **Corrección aplicada (Después):**
  En `server/routes/someRoutes.js`, se sanitiza el campo con `sanitizeText(req.body.motivo_rechazo, 400)` y se valida explícitamente `motivo.length < 5`. Ante valores vacíos o insuficientes, el servidor responde `HTTP 400 Bad Request` con mensaje claro y no modifica el estado de la solicitud.
- **Prueba automatizada de regresión:**
  `tests/sistema.test.js` -> *"QA Hallazgo #1: rechaza con HTTP 400 si el personal SOME intenta rechazar una solicitud con motivo vacío o espacios"*.

---

## Hallazgo #2: Condición de carrera ante doble clic concurrente en reserva automática (HU03)

- **Estado inicial (Antes):**
  La primera implementación consultaba primero `SELECT disponible FROM CuposDisponibles WHERE id = ?` y luego ejecutaba `UPDATE CuposDisponibles SET disponible = 0` e `INSERT INTO Citas` sin transacción `BEGIN IMMEDIATE` ni condición atómica en el `UPDATE`. Bajo dos clics simultáneos (`Promise.all`), ambas peticiones leían `disponible = 1` antes del `UPDATE`, generando **doble reserva sobre el mismo cupo**.
- **Riesgo / Impacto:**
  Sobreventa de horas médicas para un mismo profesional y horario (inconsistencia grave de agenda clínica).
- **Corrección aplicada (Después):**
  En `server/routes/pacienteRoutes.js`, la reserva automática se envuelve en una transacción SQLite `BEGIN IMMEDIATE` y ejecuta un `UPDATE` atómico condicionado:
  ```sql
  UPDATE CuposDisponibles
  SET disponible = 0
  WHERE id = ? AND prestacion_id = ? AND disponible = 1
  ```
  Luego verifica `result.changes === 1`. Si `changes === 0`, revierte (`ROLLBACK`) y responde `HTTP 409 Conflict`. Además, la tabla `Citas` define `cupo_id INTEGER UNIQUE` (índice único parcial para citas activas o validación explícita al liberar cupo en anulación).
- **Prueba automatizada de regresión:**
  `tests/sistema.test.js` -> *"QA Hallazgo #2: bloquea doble reserva concurrente (Promise.all) permitiendo exactamente 1 éxito y 1 conflicto 409"*.
