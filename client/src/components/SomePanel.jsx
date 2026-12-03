import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle,
  XCircle,
  Clock,
  ShieldAlert,
  RefreshCw,
  UserCheck,
  FileText,
} from 'lucide-react';
import { apiFetch } from '../api';

function formatFechaCL(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('es-CL', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function defaultTomorrowDatetimeLocal() {
  const d = new Date(Date.now() + 48 * 60 * 60 * 1000);
  d.setHours(10, 0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export default function SomePanel({ user }) {
  const [tab, setTab] = useState('pendientes');
  const [pendientes, setPendientes] = useState([]);
  const [historial, setHistorial] = useState([]);
  const [auditoria, setAuditoria] = useState([]);
  const [profesionales, setProfesionales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  // Modal de Confirmación o Rechazo
  const [modalAction, setModalAction] = useState(null); // { type: 'confirmar'|'rechazar', solicitud }
  const [fechaHora, setFechaHora] = useState(defaultTomorrowDatetimeLocal());
  const [profesional, setProfesional] = useState('Mat. Sofía Herrera');
  const [box, setBox] = useState('Box 3 - Salud Sexual');
  const [indicaciones, setIndicaciones] = useState('');
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [solData, recData] = await Promise.all([
        apiFetch('/api/some/solicitudes'),
        apiFetch('/api/some/recursos'),
      ]);
      setPendientes(solData.pendientes);
      setHistorial(solData.historial);
      setProfesionales(recData.profesionales);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAuditoria = useCallback(async () => {
    try {
      const res = await apiFetch('/api/some/auditoria');
      setAuditoria(res.registros);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (tab === 'auditoria') {
      loadAuditoria();
    }
  }, [tab, loadAuditoria]);

  const openConfirmModal = (solicitud) => {
    const match =
      profesionales.find((p) => p.especialidad === solicitud.prestacion_nombre) ||
      profesionales[0];
    setFechaHora(defaultTomorrowDatetimeLocal());
    if (match) {
      setProfesional(match.nombre);
      setBox(match.box);
    }
    setIndicaciones('');
    setModalAction({ type: 'confirmar', solicitud });
  };

  const openRejectModal = (solicitud) => {
    setMotivoRechazo('');
    setModalAction({ type: 'rechazar', solicitud });
  };

  const handleConfirmSubmit = async (e) => {
    e.preventDefault();
    if (!modalAction || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch(
        `/api/some/solicitudes/${modalAction.solicitud.id}/confirmar`,
        {
          method: 'POST',
          body: JSON.stringify({
            fechaHora: new Date(fechaHora).toISOString(),
            profesional,
            box,
            indicaciones,
          }),
        }
      );
      setFeedback({ type: 'success', text: res.message });
      setModalAction(null);
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!modalAction || submitting) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch(
        `/api/some/solicitudes/${modalAction.solicitud.id}/rechazar`,
        {
          method: 'POST',
          body: JSON.stringify({ motivoRechazo }),
        }
      );
      setFeedback({ type: 'success', text: res.message });
      setModalAction(null);
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-900 p-5 text-white shadow">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-0.5 text-xs font-bold text-amber-200">
            <UserCheck className="h-3.5 w-3.5" /> Rol PERSONAL_CESFAM · Panel SOME
          </span>
          <h1 className="mt-1 text-2xl font-extrabold">
            Gestión de Solicitudes y Auditoría
          </h1>
          <p className="text-xs text-slate-300">
            Funcionario: {user.nombre} ({user.rut})
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            loadData();
            if (tab === 'auditoria') loadAuditoria();
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2 text-sm font-bold text-white hover:bg-white/20"
        >
          <RefreshCw className="h-4 w-4" /> Actualizar
        </button>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-xl border p-4 text-sm font-semibold ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
              : 'border-red-300 bg-red-50 text-red-950'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('pendientes')}
          className={`rounded-xl px-4 py-2 text-sm font-bold ${
            tab === 'pendientes'
              ? 'bg-cesfam-700 text-white'
              : 'border border-slate-200 bg-white text-slate-700'
          }`}
        >
          Pendientes por antigüedad ({pendientes.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('historial')}
          className={`rounded-xl px-4 py-2 text-sm font-bold ${
            tab === 'historial'
              ? 'bg-cesfam-700 text-white'
              : 'border border-slate-200 bg-white text-slate-700'
          }`}
        >
          Historial Resuelto ({historial.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('auditoria')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold ${
            tab === 'auditoria'
              ? 'bg-slate-900 text-white'
              : 'border border-slate-200 bg-white text-slate-700'
          }`}
        >
          <ShieldAlert className="h-4 w-4" /> Auditoría (Ley 21.459)
        </button>
      </div>

      {/* Pendientes */}
      {tab === 'pendientes' && (
        <div className="space-y-3">
          {loading ? (
            <p className="text-sm text-slate-600">Cargando cola de solicitudes...</p>
          ) : pendientes.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">
              No hay solicitudes pendientes en estado SOLICITADA.
            </div>
          ) : (
            pendientes.map((s) => (
              <article
                key={s.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-950">
                      {s.codigo_comprobante}
                    </span>
                    <span className="rounded-full bg-cesfam-50 px-2.5 py-0.5 text-xs font-bold text-cesfam-800">
                      {s.prestacion_nombre}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Clock className="h-3.5 w-3.5" /> Ingresada: {formatFechaCL(s.creado_en)}
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {s.paciente_nombre} · RUT {s.paciente_rut}
                  </h3>
                  <p className="text-sm text-slate-700">
                    <strong>Motivo:</strong> {s.motivo_consulta}
                  </p>
                  <p className="text-xs text-slate-600">
                    <strong>Preferencia:</strong> {s.preferencia_horaria} · Teléfono:{' '}
                    {s.paciente_telefono || 'No informado'}
                  </p>
                </div>

                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => openConfirmModal(s)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
                  >
                    <CheckCircle className="h-4 w-4" /> Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => openRejectModal(s)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-bold text-red-900 hover:bg-red-100"
                  >
                    <XCircle className="h-4 w-4" /> Rechazar
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* Historial */}
      {tab === 'historial' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Comprobante</th>
                <th className="px-4 py-3">Paciente</th>
                <th className="px-4 py-3">Prestación</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Detalle / Motivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {historial.map((h) => (
                <tr key={h.id}>
                  <td className="px-4 py-3 font-mono text-xs font-bold">
                    {h.codigo_comprobante}
                  </td>
                  <td className="px-4 py-3">
                    {h.paciente_nombre} ({h.paciente_rut})
                  </td>
                  <td className="px-4 py-3">{h.prestacion_nombre}</td>
                  <td className="px-4 py-3 font-bold">{h.estado}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {h.motivo_rechazo || `Resuelto por ${h.resuelto_por_nombre || 'SOME'}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Auditoría (RNF03 / OWASP A09) */}
      {tab === 'auditoria' && (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <FileText className="h-4 w-4" /> Registro inmutable de trazabilidad (Ley 21.459 / OWASP A09).
          </p>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-white">
                <tr>
                  <th className="px-3 py-2.5">Fecha/Hora</th>
                  <th className="px-3 py-2.5">RUT Usuario</th>
                  <th className="px-3 py-2.5">Rol</th>
                  <th className="px-3 py-2.5">Acción</th>
                  <th className="px-3 py-2.5">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditoria.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-3 py-2 font-mono">
                      {formatFechaCL(a.fecha_hora)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-semibold">
                      {a.rut_usuario || '-'}
                    </td>
                    <td className="px-3 py-2">{a.rol}</td>
                    <td className="px-3 py-2 font-bold text-cesfam-800">{a.accion}</td>
                    <td className="px-3 py-2 text-slate-700">{a.detalle}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Confirmar / Rechazar */}
      {modalAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h2 className="text-lg font-extrabold text-slate-900">
              {modalAction.type === 'confirmar'
                ? 'Confirmar y Asignar Cita'
                : 'Rechazar Solicitud (Motivo Obligatorio)'}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {modalAction.solicitud.codigo_comprobante} · {modalAction.solicitud.paciente_nombre} (
              {modalAction.solicitud.prestacion_nombre})
            </p>

            {modalAction.type === 'confirmar' ? (
              <form onSubmit={handleConfirmSubmit} className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-800">
                    Fecha y Hora de atención
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={fechaHora}
                    onChange={(e) => setFechaHora(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-800">
                    Profesional asignado
                  </label>
                  <select
                    value={profesional}
                    onChange={(e) => {
                      const sel = profesionales.find((p) => p.nombre === e.target.value);
                      setProfesional(e.target.value);
                      if (sel) setBox(sel.box);
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  >
                    {profesionales.map((p) => (
                      <option key={p.nombre} value={p.nombre}>
                        {p.nombre} ({p.especialidad})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-800">
                    Box / Sala
                  </label>
                  <input
                    type="text"
                    required
                    value={box}
                    onChange={(e) => setBox(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-800">
                    Indicaciones adicionales (opcional)
                  </label>
                  <input
                    type="text"
                    value={indicaciones}
                    onChange={(e) => setIndicaciones(e.target.value)}
                    placeholder="Ej: Presentarse 15 min antes en mesón"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalAction(null)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white"
                  >
                    {submitting ? 'Confirmando...' : 'Confirmar Cita'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRejectSubmit} className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-800">
                    Motivo de rechazo (mínimo 5 caracteres)
                  </label>
                  <textarea
                    required
                    minLength={5}
                    rows={3}
                    value={motivoRechazo}
                    onChange={(e) => setMotivoRechazo(e.target.value)}
                    placeholder="Ej: Debe contar con orden médica vigente antes de solicitar este examen."
                    className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalAction(null)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white"
                  >
                    {submitting ? 'Rechazando...' : 'Confirmar Rechazo'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
