import React from 'react';
import {
  Clock,
  MapPin,
  Phone,
  Zap,
  ClipboardCheck,
  ShieldCheck,
  LogIn,
  UserPlus,
  CalendarHeart,
} from 'lucide-react';

export default function PublicHome({
  cesfam,
  prestaciones,
  loading,
  onOpenAuth,
}) {
  return (
    <div className="space-y-6 pb-10">
      {/* Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-cesfam-900 via-cesfam-800 to-cesfam-700 p-6 text-white shadow-lg sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-blue-100">
              <ShieldCheck className="h-4 w-4" /> Atención Primaria de Salud · Chile
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">
              Bienvenido a CESFAM Contigo
            </h1>
            <p className="text-sm leading-relaxed text-blue-100 sm:text-base">
              Consulta nuestros horarios públicos de atención, conoce qué prestaciones
              tienen reserva automática o confirmación SOME y gestiona tus horas,
              exámenes y medicamentos de forma segura con tu RUT.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-cesfam-900 shadow hover:bg-blue-50"
              >
                <LogIn className="h-4 w-4" />
                Ingresar con RUT
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="inline-flex items-center gap-2 rounded-xl border-2 border-white/80 bg-transparent px-5 py-3 text-sm font-bold text-white hover:bg-white/10"
              >
                <UserPlus className="h-4 w-4" />
                Crear cuenta Paciente
              </button>
            </div>
          </div>

          {cesfam && (
            <div className="rounded-xl border border-white/20 bg-white/10 p-4 text-sm backdrop-blur-sm lg:w-80">
              <h2 className="mb-2 flex items-center gap-2 font-bold text-white">
                <CalendarHeart className="h-4 w-4" /> Información del Centro
              </h2>
              <ul className="space-y-2 text-blue-50">
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-blue-200" />
                  <span>{cesfam.direccion}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-blue-200" />
                  <span>{cesfam.horarioGeneral}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-blue-200" />
                  <span className="font-semibold text-white">{cesfam.telefono}</span>
                </li>
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* Leyenda de Modalidad Mixta (HU11) */}
      <section
        aria-label="Explicación de modalidad mixta"
        className="grid gap-3 sm:grid-cols-2"
      >
        <div className="flex items-start gap-3 rounded-xl border-2 border-emerald-700/20 bg-emerald-50 p-4">
          <div className="rounded-lg bg-emerald-700 p-2 text-white">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-bold text-emerald-950">Reserva Automática</h3>
            <p className="text-sm text-emerald-900">
              Elige un cupo disponible y tu hora queda <strong>RESERVADA al instante</strong>.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-xl border-2 border-amber-700/25 bg-amber-50 p-4">
          <div className="rounded-lg bg-amber-700 p-2 text-white">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-bold text-amber-950">Sujeta a Confirmación SOME</h3>
            <p className="text-sm text-amber-900">
              Envías tu solicitud con comprobante y el equipo SOME asigna profesional, fecha y box.
            </p>
          </div>
        </div>
      </section>

      {/* Catálogo Público de Horarios y Prestaciones (HU02) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              Horarios de Atención por Servicio
            </h2>
            <p className="text-sm text-slate-600">
              Información pública disponible sin necesidad de iniciar sesión (HU02).
            </p>
          </div>
        </div>

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-600">
            Cargando horarios y prestaciones del CESFAM...
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {prestaciones.map((p) => {
              const isAuto = p.modalidad === 'AUTOMATICA';
              return (
                <article
                  key={p.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-cesfam-600"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg font-bold text-slate-900">{p.nombre}</h3>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                          isAuto
                            ? 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-700/30'
                            : 'bg-amber-100 text-amber-950 ring-1 ring-amber-700/30'
                        }`}
                      >
                        {isAuto ? (
                          <>
                            <Zap className="h-3.5 w-3.5" /> Automática
                          </>
                        ) : (
                          <>
                            <ClipboardCheck className="h-3.5 w-3.5" /> Confirmación
                          </>
                        )}
                      </span>
                    </div>

                    <p className="text-sm text-slate-700">{p.descripcion}</p>

                    <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
                      <p className="flex items-start gap-2">
                        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cesfam-700" />
                        <span>
                          <strong>Horario:</strong> {p.horario_atencion}
                        </span>
                      </p>
                      <p className="flex items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cesfam-700" />
                        <span>
                          <strong>Ubicación:</strong> {p.lugar}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="text-xs font-semibold text-slate-600">
                      {isAuto
                        ? `${p.cupos_disponibles ?? 0} cupos disponibles`
                        : 'Gestión por mesón SOME'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login')}
                      className="rounded-lg bg-cesfam-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-cesfam-800"
                    >
                      {isAuto ? 'Reservar hora' : 'Solicitar hora'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
