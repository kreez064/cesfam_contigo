import React, { useEffect, useState } from 'react';
import { HeartPulse, LogOut, LogIn } from 'lucide-react';
import {
  apiFetch,
  clearSession,
  getStoredToken,
  getStoredUser,
} from './api';
import PublicHome from './components/PublicHome';
import AuthModal from './components/AuthModal';
import PatientPortal from './components/PatientPortal';
import SomePanel from './components/SomePanel';

export default function App() {
  const [user, setUser] = useState(() => getStoredUser());
  const [cesfamInfo, setCesfamInfo] = useState(null);
  const [prestaciones, setPrestaciones] = useState([]);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [authModalMode, setAuthModalMode] = useState(null); // 'login' | 'register' | null
  const [sessionAlert, setSessionAlert] = useState('');

  useEffect(() => {
    apiFetch('/api/public/info')
      .then((data) => {
        setCesfamInfo(data.cesfam);
        setPrestaciones(data.prestaciones);
      })
      .finally(() => setLoadingPublic(false));

    if (getStoredToken()) {
      apiFetch('/api/auth/me')
        .then((res) => setUser(res.user))
        .catch(() => {
          clearSession();
          setUser(null);
        });
    }

    const onExpired = (ev) => {
      setUser(null);
      setSessionAlert(
        ev.detail || 'Tu sesión expiró por seguridad (10 min de inactividad).'
      );
    };

    window.addEventListener('cesfam:session-expired', onExpired);
    return () => window.removeEventListener('cesfam:session-expired', onExpired);
  }, []);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignorar si ya expiró
    }
    clearSession();
    setUser(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cesfam-800 text-white shadow-sm">
              <HeartPulse className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-extrabold leading-tight text-cesfam-900">
                CESFAM Contigo
              </span>
              <span className="block text-[11px] font-semibold text-slate-500">
                Red de Salud Familiar
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <span className="hidden rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 sm:inline-block">
                  {user.rut} · {user.rol === 'PERSONAL_CESFAM' ? 'SOME' : 'Paciente'}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
                >
                  <LogOut className="h-4 w-4" />
                  Salir
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSessionAlert('');
                  setAuthModalMode('login');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cesfam-700 px-4 py-2 text-xs font-bold text-white hover:bg-cesfam-800"
              >
                <LogIn className="h-4 w-4" />
                Ingresar
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-5">
        {sessionAlert && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm font-semibold text-amber-950"
          >
            {sessionAlert}
          </div>
        )}

        {!user && (
          <PublicHome
            cesfam={cesfamInfo}
            prestaciones={prestaciones}
            loading={loadingPublic}
            onOpenAuth={(mode) => {
              setSessionAlert('');
              setAuthModalMode(mode);
            }}
          />
        )}

        {user && user.rol === 'PACIENTE' && (
          <PatientPortal user={user} prestaciones={prestaciones} />
        )}

        {user && user.rol === 'PERSONAL_CESFAM' && <SomePanel user={user} />}
      </main>

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setAuthModalMode(null)}
          onSuccess={(loggedUser) => {
            setUser(loggedUser);
            setAuthModalMode(null);
            setSessionAlert('');
          }}
        />
      )}
    </div>
  );
}
