# CESFAM Contigo — Sistema de Gestión de Horas e Información Clínica

Prototipo funcional y seguro para un **Centro de Salud Familiar (CESFAM)** en Chile bajo **Modalidad Mixta**, con vista móvil responsiva para pacientes (compatible con Android Studio WebView) y panel web administrativo para funcionarios **SOME**.

---

## 1. Stack Tecnológico
- **Frontend:** React 18 + Vite + Tailwind CSS + Lucide Icons (diseño mobile-first, alto contraste y navegación inferior móvil).
- **Backend:** Node.js + Express (API REST), `helmet`, `cors`, `express-rate-limit`, `bcryptjs`, `jsonwebtoken`.
- **Base de datos:** SQLite (`node:sqlite`, consultas 100% parametrizadas, transacciones `BEGIN IMMEDIATE` y triggers de inmutabilidad en auditoría).
- **Testing:** Vitest + Supertest (`tests/sistema.test.js`).
- **Móvil (Android Studio):** Proyecto nativo Kotlin + WebView en [`android/`](./android/).

---

## 2. Instrucciones de Ejecución

```bash
# 1. Instalar dependencias
npm install

# 2. Cargar datos de prueba (seed)
npm run seed

# 3. Ejecutar suite de pruebas funcionales, seguridad OWASP y regresión QA
npm test

# 4. Iniciar backend API (puerto 3001) + frontend React (puerto 5173)
npm run dev
```

### Credenciales precargadas (`npm run seed`)
| Rol | RUT | Contraseña |
| :--- | :--- | :--- |
| `PACIENTE` (Demo 1) | `16.345.890-K` | `Paciente2026!` |
| `PACIENTE` (Demo 2) | `18.456.123-9` | `Paciente2026!` |
| `PERSONAL_CESFAM` (SOME) | `12.345.678-5` | `SomeCesfam2026!` |

### Abrir vista móvil en Android Studio
1. Ejecuta `npm run dev` en la raíz del proyecto.
2. En Android Studio abre la subcarpeta `android/`.
3. Ejecuta en un emulador Android (apunta automáticamente a `http://10.0.2.2:5173`).

---

## 3. Controles de Seguridad (OWASP Top 10 & Ley 21.459)
- **A01 Broken Access Control:** Middleware RBAC (`requireRole('PERSONAL_CESFAM')`) y verificación estricta de propiedad / prevención de IDOR (`preventIdorByRut`).
- **A03 Injection:** Sentencias SQL 100% parametrizadas + sanitización de entradas (`server/utils/sanitize.js`) + validación de RUT Módulo 11 (`server/utils/rut.js`).
- **A07 Identification and Authentication Failures:** Contraseñas con hash + sal (`bcryptjs`), bloqueo de cuenta por 15 minutos tras 5 intentos fallidos, y expiración automática tras 10 minutos de inactividad.
- **A09 Security Logging and Monitoring Failures (Ley 21.459):** Tabla `RegistroAuditoria` protegida con triggers `BEFORE UPDATE` y `BEFORE DELETE` para garantizar inmutabilidad.

---

## 4. Historial de Defectos QA (Antes y Después)
Revisa el detalle completo en [docs/HISTORIAL_DEFECTOS.md](./docs/HISTORIAL_DEFECTOS.md).
