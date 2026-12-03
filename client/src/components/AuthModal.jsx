import React, { useState } from 'react';
import { X, Lock, UserCheck, AlertTriangle, Shield } from 'lucide-react';
import { apiFetch, saveSession } from '../api';
import { formatRutInput, isValidChileanRut } from '../utils/rut';

export default function AuthModal({ initialMode = 'login', onClose, onSuccess }) {
  const [mode, setMode] = useState(initialMode);
  const [rut, setRut] = useState('');
  const [nombre, setNombre] = useState('');
  const [correo, setCorreo] = useState('');
  const [telefono, setTelefono] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleRutChange = (e) => {
    setRut(formatRutInput(e.target.value));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');

    if (!isValidChileanRut(rut)) {
      setError('El RUT ingresado no es válido. Revisa el dígito verificador.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ rut, password }),
        });
        saveSession(res.token, res.user);
        onSuccess(res.user);
      } else {
        await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ rut, nombre, correo, telefono, password }),
        });
        setInfo('Cuenta creada con éxito. Ahora inicia sesión con tu RUT y contraseña.');
        setMode('login');
        setPassword('');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoRut, demoPass) => {
    setMode('login');
    setRut(demoRut);
    setPassword(demoPass);
    setError('');
    setInfo('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-cesfam-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-blue-200" />
            <h2 id="auth-modal-title" className="text-lg font-bold">
              {mode === 'login' ? 'Ingreso Seguro CESFAM' : 'Registro de Paciente'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="rounded-lg p-1 text-blue-100 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex border-b border-slate-200 text-sm font-bold">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`flex-1 py-3 ${
              mode === 'login'
                ? 'border-b-2 border-cesfam-700 text-cesfam-800'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Iniciar Sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
              setInfo('');
            }}
            className={`flex-1 py-3 ${
              mode === 'register'
                ? 'border-b-2 border-cesfam-700 text-cesfam-800'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Registrarme
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-medium text-red-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm font-medium text-emerald-900">
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>{info}</span>
            </div>
          )}

          <div>
            <label htmlFor="auth-rut" className="mb-1 block text-sm font-bold text-slate-800">
              RUT Chileno
            </label>
            <input
              id="auth-rut"
              type="text"
              required
              placeholder="Ej: 16.345.890-K"
              value={rut}
              onChange={handleRutChange}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-cesfam-700"
            />
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label htmlFor="auth-nombre" className="mb-1 block text-sm font-bold text-slate-800">
                  Nombre completo
                </label>
                <input
                  id="auth-nombre"
                  type="text"
                  required
                  minLength={3}
                  placeholder="Nombre y apellidos"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="auth-correo" className="mb-1 block text-sm font-bold text-slate-800">
                    Correo (opcional)
                  </label>
                  <input
                    id="auth-correo"
                    type="email"
                    placeholder="nombre@correo.cl"
                    value={correo}
                    onChange={(e) => setCorreo(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="auth-tel" className="mb-1 block text-sm font-bold text-slate-800">
                    Teléfono (opcional)
                  </label>
                  <input
                    id="auth-tel"
                    type="tel"
                    placeholder="+56 9 1234 5678"
                    value={telefono}
                    onChange={(e) => setTelefono(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-pass" className="mb-1 block text-sm font-bold text-slate-800">
              Contraseña
            </label>
            <input
              id="auth-pass"
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              placeholder={mode === 'register' ? 'Mínimo 8 caracteres, letras y números' : 'Ingresa tu contraseña'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-cesfam-700 py-3 text-sm font-bold text-white shadow hover:bg-cesfam-800 disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            {loading
              ? 'Verificando...'
              : mode === 'login'
              ? 'Ingresar al Portal'
              : 'Crear mi Cuenta'}
          </button>

          {mode === 'login' && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <p className="mb-2 font-bold text-slate-900">Cuentas de prueba precargadas (seed):</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fillDemo('16.345.890-K', 'Paciente2026!')}
                  className="rounded-lg border border-cesfam-700/30 bg-white px-2.5 py-1.5 font-semibold text-cesfam-800 hover:bg-cesfam-50"
                >
                  Paciente: 16.345.890-K
                </button>
                <button
                  type="button"
                  onClick={() => fillDemo('12.345.678-5', 'SomeCesfam2026!')}
                  className="rounded-lg border border-amber-700/30 bg-white px-2.5 py-1.5 font-semibold text-amber-900 hover:bg-amber-50"
                >
                  Personal SOME: 12.345.678-5
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Seguridad activa: bloqueo de 15 min tras 5 intentos fallidos y cierre por 10 min de inactividad.
              </p>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
