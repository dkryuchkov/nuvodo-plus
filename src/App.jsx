import React, { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { api } from './utils/api.js';
import Home from './pages/Home.jsx';
import Settings from './pages/Settings.jsx';

function AuthScreen({ state }) {
  if (state === 'loading') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        Checking session…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
      <div className="max-w-md bg-slate-900 border border-slate-800 p-6 rounded-lg w-full shadow-sm">
        <h1 className="text-2xl mb-4 text-center">Nuvodo</h1>
        <p className="text-sm text-slate-300 text-center mb-4">
          Sign in with Google to access your tasks and reminders.
        </p>
        <button
          className="w-full py-2 bg-cyan-600 hover:bg-cyan-700 rounded font-semibold"
          onClick={() => (window.location.href = '/.netlify/functions/auth-google-start')}
        >
          Continue with Google
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const navigate = useNavigate();
  const [authState, setAuthState] = useState('loading'); // loading | login | app
  const [user, setUser] = useState(null);

  useEffect(() => {
    const loadSession = async () => {
      try {
        const res = await api('/.netlify/functions/auth-session');
        setUser(res.user);
        setAuthState('app');
        const setupDone = res?.user?.config?.completedSetup === true;
        if (!setupDone) navigate('/settings', { replace: true });
      } catch {
        setAuthState('login');
      }
    };
    loadSession();
  }, [navigate]);

  if (authState !== 'app') {
    return <AuthScreen state={authState} />;
  }

  const setupDone = user?.config?.completedSetup === true;

  return (
    <Routes>
      <Route
        path="/"
        element={setupDone ? <Home user={user} /> : <Navigate to="/settings" replace />}
      />
      <Route path="/settings" element={<Settings user={user} onUserUpdate={setUser} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
