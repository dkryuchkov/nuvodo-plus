import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../utils/api.js';
import TaskList from '../components/TaskList.jsx';
import VoiceControls from '../components/VoiceControls.jsx';
import { LogOut, Settings } from 'lucide-react';

export default function Home({ user }) {
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [reminders, setReminders] = useState({});
  const [transcript, setTranscript] = useState('');
  const [status, setStatus] = useState('Ready');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await api('/.netlify/functions/user-items');
        setItems(data.items || []);
      } catch (err) {
        setStatus('Unable to load items');
      }

      try {
        const r = await api('/.netlify/functions/reminders', {
          method: 'POST',
          body: JSON.stringify({ action: 'list' })
        });

        const map = {};
        (r.reminders || []).forEach((rem) => {
          const key = (rem.text || '').toLowerCase();
          if (!key) return;
          map[key] = {
            text: rem.text,
            sendAt: rem.send_at || rem.sendAt
          };
        });
        setReminders(map);
      } catch (err) {
        // soft fail
      }
    };

    load();
  }, []);

  const deleteTask = async (text) => {
    const lowered = text.trim().toLowerCase();
    setItems((prev) => prev.filter((i) => i.trim().toLowerCase() !== lowered));
    setReminders((prev) => {
      const next = { ...prev };
      delete next[lowered];
      return next;
    });

    try {
      await api('/.netlify/functions/user-items?text=' + encodeURIComponent(text), {
        method: 'DELETE'
      });
      setStatus('Deleted');
    } catch (err) {
      setStatus('Delete failed: ' + err.message);
    }
  };

  const saveItems = async (next) => {
    const prev = [...items];
    setItems(next);
    try {
      await api('/.netlify/functions/user-items', {
        method: 'PUT',
        body: JSON.stringify({ items: next })
      });
      setStatus('Saved');
    } catch (err) {
      setStatus('Save failed: ' + err.message);
      setItems(prev);
    }
  };

  const addManual = () => {
    const t = prompt('Enter task:');
    if (!t || !t.trim()) return;
    saveItems([...items, t.trim()]);
  };

  const reconcile = async (finalTranscript) => {
    if (!finalTranscript.trim()) {
      setStatus('Nothing to process');
      return;
    }

    setLoading(true);
    setStatus('Processing…');

    try {
      const cfg = user?.config || {};
      const response = await api('/.netlify/functions/deepseek-proxy', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'reconcile',
          transcript: finalTranscript,
          baseUrl: cfg.baseUrl,
          model: cfg.model,
          apiKey: cfg.apiKey
        })
      });

      const newItems = response.items || [];
      const newReminders = {};
      (response.reminders || []).forEach((r) => {
        const key = (r.text || '').toLowerCase();
        if (!key) return;
        newReminders[key] = {
          text: r.text,
          sendAt: r.send_at || r.sendAt
        };
      });

      setItems(newItems);
      setReminders(newReminders);
      setTranscript('');

      setStatus('Updated');
    } catch (err) {
      setStatus('Error: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    try {
      await api('/.netlify/functions/auth-logout', { method: 'POST' });
    } catch (_) {}
    window.location.href = '/';
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white p-6">
      <div className="max-w-2xl mx-auto px-3 sm:px-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-3xl font-semibold text-slate-100 mb-1">Nuvodo</h1>
            <p className="text-slate-400 text-sm">Voice-first tasks with reliable sync.</p>
            <p className="text-xs text-slate-500 mt-1">{user?.email}</p>
          </div>
          <div className="flex gap-2">
            <button
              className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-200 hover:bg-slate-800"
              onClick={() => navigate('/settings')}
              title="Settings"
            >
              <Settings size={18} />
            </button>
            <button
              className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-200 hover:bg-slate-800"
              onClick={logout}
              title="Logout"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>

        <VoiceControls
          transcript={transcript}
          setTranscript={setTranscript}
          reconcile={reconcile}
          loading={loading}
          status={status}
          setStatus={setStatus}
        />

        <TaskList
          items={items}
          reminders={reminders}
          deleteTask={deleteTask}
          saveItems={saveItems}
          addManual={addManual}
        />

        <p className="text-slate-500 text-sm text-center mt-6">Requires HTTPS or localhost.</p>
      </div>
    </div>
  );
}
