import React, { useEffect, useState, useCallback } from 'react';
import {
  CalendarPlus,
  CalendarClock,
  FileHeart,
  Bell,
  Zap,
  ClipboardCheck,
  Phone,
  Pill,
  Syringe,
  FlaskConical,
  QrCode,
  AlertCircle,
  CheckCircle2,
  Clock,
  MapPin,
} from 'lucide-react';
import { apiFetch } from '../api';
import QrCodeSvg from './QrCodeSvg';

function formatDateTimeCL(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('es-CL', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function PatientPortal({ user, prestaciones }) {
  const [tab, setTab] = useState('agendar');
  const [clinicaSubTab, setClinicaSubTab] = useState('examenes');

  const [misHoras, setMisHoras] = useState({
    proximas: [],
    pendientes: [],
    pasadas: [],
    reglas: { horasMinimasAnulacion: 24, telefonoCesfam: '+56 2 2555 0140' },
  });
  const [examenes, setExamenes] = useState([]);
  const [vacunas, setVacunas] = useState([]);
  const [medicamentos, setMedicamentos] = useState([]);
  const [ordenes, setOrdenes] = useState([]);
  const [notificaciones, setNotificaciones] = useState([]);
  const [noLeidas, setNoLeidas] = useState(0);

  // Estado de agendamiento (Automático vs Confirmación)
  const [selectedPrestacion, setSelectedPrestacion] = useState(null);
  const [cupos, setCupos] = useState([]);
  const [loadingCupos, setLoadingCupos] = useState(false);
  const [motivoConsulta, setMotivoConsulta] = useState('');
  const [preferenciaHoraria, setPreferenciaHoraria] = useState('Mañana (08:30 - 12:00)');
  const [submitting, setSubmitting] = useState(false);

  const [feedback, setFeedback] = useState(null); // { type: 'success'|'error', text: string }

  const loadMisHoras = useCallback(async () => {
    const data = await apiFetch('/api/paciente/mis-horas');
    setMisHoras(data);
  }, []);

  const loadNotificaciones = useCallback(async () => {
    const data = await apiFetch('/api/paciente/notificaciones');
    setNotificaciones(data.notificaciones);
    setNoLeidas(data.noLeidas);
  }, []);

  const loadClinica = useCallback(async () => {
    const [ex, va, me, or] = await Promise.all([
      apiFetch('/api/paciente/examenes'),
      apiFetch('/api/paciente/vacunas'),
      apiFetch('/api/paciente/medicamentos'),
      apiFetch('/api/paciente/ordenes'),
    ]);
    setExamenes(ex.examenes);
    setVacunas(va.vacunas);
    setMedicamentos(me.medicamentos);
    setOrdenes(or.ordenes);
  }, []);

  useEffect(() => {
    loadMisHoras().catch(() => {});
    loadNotificaciones().catch(() => {});
  }, [loadMisHoras, loadNotificaciones]);

  useEffect(() => {
    if (tab === 'clinica') {
      loadClinica().catch((err) =>
        setFeedback({ type: 'error', text: err.message })
      );
    }
  }, [tab, loadClinica]);

  const handleSelectPrestacion = async (prestacion) => {
    setFeedback(null);
    setSelectedPrestacion(prestacion);
    if (prestacion.modalidad === 'AUTOMATICA') {
      setLoadingCupos(true);
      try {
        const res = await apiFetch(`/api/paciente/cupos?prestacionId=${prestacion.id}`);
        setCupos(res.cupos);
      } catch (err) {
        setFeedback({ type: 'error', text: err.message });
      } finally {
        setLoadingCupos(false);
      }
    } else {
      setCupos([]);
      setMotivoConsulta('');
    }
  };

  const handleReservarAutomatica = async (cupoId) => {
    if (submitting || !selectedPrestacion) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/paciente/citas/automatica', {
        method: 'POST',
        body: JSON.stringify({
          prestacionId: selectedPrestacion.id,
          cupoId,
        }),
      });
      setFeedback({
        type: 'success',
        text: `${res.message} (${selectedPrestacion.nombre} - ${formatDateTimeCL(res.cita.fecha_hora)})`,
      });
      setSelectedPrestacion(null);
      await loadMisHoras();
      setTab('horas');
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
      // Recargar cupos actualizados
      const updated = await apiFetch(
        `/api/paciente/cupos?prestacionId=${selectedPrestacion.id}`
      ).catch(() => ({ cupos: [] }));
      setCupos(updated.cupos || []);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnviarSolicitud = async (e) => {
    e.preventDefault();
    if (submitting || !selectedPrestacion) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/paciente/solicitudes', {
        method: 'POST',
        body: JSON.stringify({
          prestacionId: selectedPrestacion.id,
          motivoConsulta,
          preferenciaHoraria,
        }),
      });
      setFeedback({
        type: 'success',
        text: `Solicitud enviada con comprobante ${res.solicitud.codigo_comprobante}. Quedó en estado SOLICITADA.`,
      });
      setSelectedPrestacion(null);
      await loadMisHoras();
      setTab('horas');
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetirarSolicitud = async (id) => {
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/paciente/solicitudes/${id}/retirar`, {
        method: 'PATCH',
      });
      setFeedback({ type: 'success', text: res.message });
      await loadMisHoras();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleAnularCita = async (id) => {
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/paciente/citas/${id}/anular`, {
        method: 'PATCH',
      });
      setFeedback({ type: 'success', text: res.message });
      await loadMisHoras();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleMarcarLeida = async (id) => {
    await apiFetch(`/api/paciente/notificaciones/${id}/leer`, { method: 'PATCH' });
    await loadNotificaciones();
  };

  return (
    <div className="mx-auto max-w-5xl pb-24 md:pb-8">
      {/* Saludo Paciente */}
      <div className="mb-5 rounded-2xl bg-cesfam-900 p-5 text-white shadow">
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-200">
          Portal Paciente · RUT {user.rut}
        </p>
        <h1 className="mt-1 text-xl font-extrabold sm:text-2xl">
          Hola, {user.nombre}
        </h1>
        <p className="mt-1 text-xs text-blue-100">
          Recuerda que tu sesión expira automáticamente tras 10 minutos de inactividad.
        </p>
      </div>

      {/* Navegación Desktop */}
      <nav
        aria-label="Secciones del paciente"
        className="mb-5 hidden gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm md:flex"
      >
        {[
          { id: 'agendar', label: 'Agendar Hora', icon: CalendarPlus },
          {
            id: 'horas',
            label: `Mis Horas (${misHoras.proximas.length + misHoras.pendientes.length})`,
            icon: CalendarClock,
          },
          { id: 'clinica', label: 'Información Clínica', icon: FileHeart },
          { id: 'avisos', label: 'Notificaciones', icon: Bell, badge: noLeidas },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setFeedback(null);
              }}
              className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                active
                  ? 'bg-cesfam-700 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Alertas globales */}
      {feedback && (
        <div
          role="alert"
          className={`mb-4 flex items-start gap-2.5 rounded-xl border p-4 text-sm font-semibold ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : 'border-red-300 bg-red-50 text-red-950'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          ) : (
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* TAB 1: AGENDAR (HU11, HU03, HU12) */}
      {tab === 'agendar' && (
        <div className="space-y-5">
          {!selectedPrestacion ? (
            <>
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  Elige una Prestación (Modalidad Mixta)
                </h2>
                <p className="text-sm text-slate-600">
                  Antes de agendar, revisa si el servicio es de Reserva Automática o Sujeto a Confirmación SOME.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {prestaciones.map((p) => {
                  const isAuto = p.modalidad === 'AUTOMATICA';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectPrestacion(p)}
                      className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-5 text-left shadow-sm transition hover:border-cesfam-700 hover:shadow-md"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-extrabold text-slate-900">
                            {p.nombre}
                          </h3>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                              isAuto
                                ? 'bg-emerald-100 text-emerald-900'
                                : 'bg-amber-100 text-amber-950'
                            }`}
                          >
                            {isAuto ? (
                              <>
                                <Zap className="h-3.5 w-3.5" /> Reserva Automática
                              </>
                            ) : (
                              <>
                                <ClipboardCheck className="h-3.5 w-3.5" /> Sujeta a Confirmación
                              </>
                            )}
                          </span>
                        </div>
                        <p className="text-sm text-slate-700">{p.descripcion}</p>
                        <p className="text-xs text-slate-600">
                          <strong>Horario:</strong> {p.horario_atencion}
                        </p>
                      </div>
                      <span className="mt-4 inline-block text-sm font-bold text-cesfam-700">
                        {isAuto ? 'Ver cupos disponibles →' : 'Enviar solicitud SOME →'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <span
                    className={`mb-1 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      selectedPrestacion.modalidad === 'AUTOMATICA'
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-amber-100 text-amber-950'
                    }`}
                  >
                    {selectedPrestacion.modalidad === 'AUTOMATICA'
                      ? 'Reserva Automática'
                      : 'Sujeta a Confirmación SOME'}
                  </span>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    {selectedPrestacion.nombre}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPrestacion(null)}
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-100"
                >
                  ← Cambiar servicio
                </button>
              </div>

              {selectedPrestacion.modalidad === 'AUTOMATICA' ? (
                <div className="space-y-3">
                  <p className="text-sm text-slate-700">
                    Selecciona un cupo disponible. Tu cita quedará{' '}
                    <strong>RESERVADA de inmediato</strong>.
                  </p>
                  {loadingCupos ? (
                    <p className="py-6 text-center text-sm text-slate-500">
                      Buscando cupos disponibles...
                    </p>
                  ) : cupos.length === 0 ? (
                    <p className="rounded-xl bg-slate-100 p-4 text-sm text-slate-700">
                      No hay cupos disponibles en este momento para {selectedPrestacion.nombre}.
                    </p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {cupos.map((c) => (
                        <div
                          key={c.id}
                          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4"
                        >
                          <div className="space-y-1 text-sm">
                            <p className="font-extrabold text-slate-900">
                              {formatDateTimeCL(c.fecha_hora)}
                            </p>
                            <p className="font-medium text-slate-700">{c.profesional}</p>
                            <p className="text-xs text-slate-600">{c.box}</p>
                          </div>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleReservarAutomatica(c.id)}
                            className="mt-3 w-full rounded-xl bg-emerald-700 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            {submitting ? 'Reservando...' : 'Reservar este cupo'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleEnviarSolicitud} className="space-y-4">
                  <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                    Esta prestación requiere validación del personal SOME. Recibirás un
                    comprobante inmediato y una notificación cuando te asignen profesional y hora.
                  </p>
                  <div>
                    <label
                      htmlFor="motivo-sol"
                      className="mb-1 block text-sm font-bold text-slate-800"
                    >
                      Motivo de consulta o examen requerido
                    </label>
                    <textarea
                      id="motivo-sol"
                      required
                      minLength={5}
                      rows={3}
                      value={motivoConsulta}
                      onChange={(e) => setMotivoConsulta(e.target.value)}
                      placeholder="Ej: Control preventivo o solicitud de hora por orden médica..."
                      className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pref-horaria"
                      className="mb-1 block text-sm font-bold text-slate-800"
                    >
                      Preferencia horaria
                    </label>
                    <select
                      id="pref-horaria"
                      value={preferenciaHoraria}
                      onChange={(e) => setPreferenciaHoraria(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900"
                    >
                      <option value="Mañana (08:30 - 12:00)">Mañana (08:30 - 12:00)</option>
                      <option value="Tarde (14:00 - 17:00)">Tarde (14:00 - 17:00)</option>
                      <option value="Cualquier horario disponible">
                        Cualquier horario disponible
                      </option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full rounded-xl bg-cesfam-700 py-3 text-sm font-bold text-white hover:bg-cesfam-800 disabled:opacity-60"
                  >
                    {submitting ? 'Enviando solicitud...' : 'Enviar Solicitud al SOME'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MIS HORAS Y SOLICITUDES (HU04, HU05) */}
      {tab === 'horas' && (
        <div className="space-y-6">
          {/* Próximas */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              Próximas Citas ({misHoras.proximas.length})
            </h2>
            {misHoras.proximas.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
                No tienes citas próximas agendadas.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {misHoras.proximas.map((cita) => (
                  <div
                    key={cita.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-extrabold text-slate-900">
                          {cita.prestacion_nombre}
                        </h3>
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900">
                          {cita.estado}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-cesfam-800">
                        {formatDateTimeCL(cita.fecha_hora)}
                      </p>
                      <p className="text-sm text-slate-700">{cita.profesional}</p>
                      <p className="text-xs text-slate-600">{cita.box}</p>
                    </div>

                    <div className="mt-4 border-t border-slate-100 pt-3">
                      {cita.puedeAnular ? (
                        <button
                          type="button"
                          onClick={() => handleAnularCita(cita.id)}
                          className="w-full rounded-xl border border-red-300 bg-red-50 py-2 text-xs font-bold text-red-900 hover:bg-red-100"
                        >
                          Anular Cita (libera cupo)
                        </button>
                      ) : (
                        <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950">
                          <p className="font-bold">
                            Faltan menos de 24 horas ({cita.horasRestantes}h): anulación bloqueada en app.
                          </p>
                          <p className="mt-1 flex items-center gap-1 font-semibold">
                            <Phone className="h-3.5 w-3.5" /> Llama al CESFAM:{' '}
                            {misHoras.reglas.telefonoCesfam}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Pendientes */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              Solicitudes Pendientes SOME ({misHoras.pendientes.length})
            </h2>
            {misHoras.pendientes.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
                No tienes solicitudes pendientes de confirmación.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {misHoras.pendientes.map((sol) => (
                  <div
                    key={sol.id}
                    className="flex flex-col justify-between rounded-2xl border-2 border-amber-200 bg-amber-50/40 p-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-amber-900">
                          {sol.codigo_comprobante}
                        </span>
                        <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                          {sol.estado}
                        </span>
                      </div>
                      <h3 className="font-extrabold text-slate-900">
                        {sol.prestacion_nombre}
                      </h3>
                      <p className="text-sm text-slate-700">{sol.motivo_consulta}</p>
                      <p className="text-xs text-slate-600">
                        Preferencia: {sol.preferencia_horaria}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRetirarSolicitud(sol.id)}
                      className="mt-3 w-full rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
                    >
                      Retirar Solicitud
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Pasadas e Historial */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              Pasadas e Historial ({misHoras.pasadas.length})
            </h2>
            <div className="space-y-2">
              {misHoras.pasadas.map((item) => (
                <div
                  key={`${item.tipoRegistro}-${item.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5 text-sm"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      {item.prestacion_nombre}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        ({item.tipoRegistro})
                      </span>
                    </p>
                    <p className="text-xs text-slate-600">
                      {item.fecha_hora
                        ? formatDateTimeCL(item.fecha_hora)
                        : formatDateTimeCL(item.creado_en)}
                      {item.motivo_rechazo ? ` · Motivo: ${item.motivo_rechazo}` : ''}
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-800">
                    {item.estado}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: INFORMACIÓN CLÍNICA (HU06, HU07, HU08, HU09) */}
      {tab === 'clinica' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'examenes', label: 'Exámenes', icon: FlaskConical },
              { id: 'vacunas', label: 'Vacunas', icon: Syringe },
              { id: 'medicamentos', label: 'Medicamentos', icon: Pill },
              { id: 'ordenes', label: 'Órdenes QR', icon: QrCode },
            ].map((sub) => {
              const Icon = sub.icon;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setClinicaSubTab(sub.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold ${
                    clinicaSubTab === sub.id
                      ? 'bg-cesfam-700 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {sub.label}
                </button>
              );
            })}
          </div>

          {clinicaSubTab === 'examenes' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {examenes.map((ex) => (
                <div
                  key={ex.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-slate-900">{ex.nombre_examen}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        ex.estado === 'Disponible'
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-blue-100 text-blue-900'
                      }`}
                    >
                      {ex.estado}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Toma: {ex.fecha_toma} · Solicitado por {ex.profesional_solicita}
                  </p>
                  <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-800">
                    {ex.resultado_resumen}
                  </p>
                  <p className="mt-2 text-xs text-slate-600">
                    <strong>Referencia:</strong> {ex.valores_referencia}
                  </p>
                </div>
              ))}
            </div>
          )}

          {clinicaSubTab === 'vacunas' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {vacunas.map((v) => (
                <div
                  key={v.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-slate-900">{v.nombre_vacuna}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        v.estado === 'Aplicada'
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-amber-100 text-amber-950'
                      }`}
                    >
                      {v.estado}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-700">{v.dosis}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Fecha: {v.fecha} · {v.lugar}
                  </p>
                </div>
              ))}
            </div>
          )}

          {clinicaSubTab === 'medicamentos' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {medicamentos.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-2xl border-2 p-4 shadow-sm ${
                    m.proximoRetiro3Dias
                      ? 'border-amber-500 bg-amber-50'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  {m.proximoRetiro3Dias && (
                    <span className="mb-2 inline-block rounded-full bg-amber-700 px-2.5 py-0.5 text-xs font-extrabold text-white">
                      Retiro próximo (en {m.diasParaRetiro} día(s))
                    </span>
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-slate-900">{m.nombre_medicamento}</h3>
                    <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-900">
                      {m.estado}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-700">{m.dosis_indicacion}</p>
                  <p className="mt-2 text-xs font-semibold text-slate-800">
                    Fecha retiro: {m.fecha_retiro} · {m.farmacia_lugar}
                  </p>
                </div>
              ))}
            </div>
          )}

          {clinicaSubTab === 'ordenes' && (
            <div className="grid gap-4 sm:grid-cols-2">
              {ordenes.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-col items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row"
                >
                  <QrCodeSvg payload={o.qr_payload} size={116} />
                  <div className="flex-1 space-y-1 text-sm">
                    <span className="font-mono text-xs font-bold text-cesfam-800">
                      {o.codigo_orden}
                    </span>
                    <h3 className="font-extrabold text-slate-900">{o.tipo}</h3>
                    <p className="text-slate-700">{o.descripcion}</p>
                    <p className="text-xs text-slate-600">Emite: {o.profesional}</p>
                    <p className="text-xs font-bold text-emerald-800">
                      Vigente hasta: {o.fecha_vigencia}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: BANDEJA DE NOTIFICACIONES (HU10, HU14) */}
      {tab === 'avisos' && (
        <div className="space-y-3">
          <h2 className="text-lg font-extrabold text-slate-900">
            Bandeja de Notificaciones e Indicaciones
          </h2>
          {notificaciones.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
              No tienes notificaciones registradas.
            </p>
          ) : (
            notificaciones.map((n) => (
              <div
                key={n.id}
                className={`rounded-2xl border-2 p-4 shadow-sm ${
                  n.leida === 0
                    ? 'border-cesfam-600 bg-blue-50/60'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase text-cesfam-800">
                      {n.tipo.replace('_', ' ')}
                    </span>
                    <h3 className="text-base font-extrabold text-slate-900">{n.titulo}</h3>
                  </div>
                  {n.leida === 0 && (
                    <button
                      type="button"
                      onClick={() => handleMarcarLeida(n.id)}
                      className="rounded-lg bg-cesfam-700 px-3 py-1 text-xs font-bold text-white"
                    >
                      Marcar como leída
                    </button>
                  )}
                </div>
                <p className="mt-2 text-sm text-slate-800">{n.mensaje}</p>
                {(n.fecha_cita || n.lugar || n.indicacion_ayuno || n.documentos_requeridos) && (
                  <div className="mt-3 grid gap-2 rounded-xl bg-white p-3 text-xs text-slate-800 ring-1 ring-slate-200 sm:grid-cols-2">
                    {n.fecha_cita && (
                      <p className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-cesfam-700" />
                        <span>
                          <strong>Fecha y hora:</strong> {n.fecha_cita}{' '}
                          {n.hora_cita || ''}
                        </span>
                      </p>
                    )}
                    {n.lugar && (
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-cesfam-700" />
                        <span>
                          <strong>Lugar:</strong> {n.lugar}
                        </span>
                      </p>
                    )}
                    {n.indicacion_ayuno && (
                      <p className="sm:col-span-2">
                        <strong>Ayuno / Preparación:</strong> {n.indicacion_ayuno}
                      </p>
                    )}
                    {n.documentos_requeridos && (
                      <p className="sm:col-span-2">
                        <strong>Documentos requeridos:</strong> {n.documentos_requeridos}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Barra de navegación inferior fija para vista móvil (Android WebView / Mobile-first) */}
      <nav
        aria-label="Navegación móvil"
        className="fixed bottom-0 left-0 right-0 z-40 flex border-t border-slate-200 bg-white shadow-lg md:hidden"
      >
        {[
          { id: 'agendar', label: 'Agendar', icon: CalendarPlus },
          { id: 'horas', label: 'Mis Horas', icon: CalendarClock },
          { id: 'clinica', label: 'Clínica', icon: FileHeart },
          { id: 'avisos', label: 'Avisos', icon: Bell, badge: noLeidas },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative flex flex-1 flex-col items-center py-2.5 text-[11px] font-bold ${
                active ? 'text-cesfam-700' : 'text-slate-600'
              }`}
            >
              <Icon className="mb-0.5 h-5 w-5" />
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className="absolute right-4 top-1.5 rounded-full bg-red-600 px-1.5 text-[10px] text-white">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
