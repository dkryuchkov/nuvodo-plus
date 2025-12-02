import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../utils/api.js';
import { LogOut, Settings as SettingsIcon, Eye, EyeOff } from 'lucide-react';

export default function Settings({ user, onUserUpdate }) {
  const navigate = useNavigate();

  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://api.deepseek.com');
  const [model, setModel] = useState('deepseek-chat');
  const [telegramBotToken, setTelegramBotToken] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [showTelegramToken, setShowTelegramToken] = useState(false);

  useEffect(() => {
    async function load() {
      if (!user?.userId && !user?.email) return;
      try {
        const res = await api(
          `/.netlify/functions/user-config?userId=${encodeURIComponent(
            user.userId || user.email
          )}`
        );
        const cfg = res?.user?.config || {};
        setApiKey(cfg.apiKey || '');
        setBaseUrl(cfg.baseUrl || 'https://api.deepseek.com');
        setModel(cfg.model || 'deepseek-chat');
        setTelegramBotToken(cfg.telegramBotToken || '');
        setTelegramChatId(cfg.telegramChatId || '');
      } catch (err) {
        setStatus('Failed to load config: ' + err.message);
      }
    }
    load();
  }, [user]);

  const save = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await api('/.netlify/functions/user-config', {
        method: 'POST',
        body: JSON.stringify({
          userId: user.userId || user.id || user.email,
          email: user.email,
          config: {
            apiKey,
            baseUrl,
            model,
            telegramBotToken,
            telegramChatId,
            completedSetup: true
          }
        })
      });

      const nextUser = {
        ...user,
        config: {
          ...user.config,
          apiKey,
          baseUrl,
          model,
          telegramBotToken,
          telegramChatId,
          completedSetup: true
        }
      };
      onUserUpdate?.(nextUser);
      setStatus('Saved.');
      navigate('/');
    } catch (err) {
      setStatus('Failed: ' + err.message);
    } finally {
      setSaving(false);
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
      <div className="max-w-2xl mx-auto px-3 sm:px-6 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-300">
            <SettingsIcon size={18} />
            <span className="text-sm">Settings</span>
          </div>
          <div className="flex gap-2">
            <button
              className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-200 hover:bg-slate-800"
              onClick={() => navigate('/')}
            >
              Back
            </button>
            <button
              className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-sm text-slate-200 hover:bg-slate-800 flex items-center gap-2"
              onClick={logout}
            >
              <LogOut size={16} />
              Logout
            </button>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl shadow-sm">
          <h1 className="text-2xl font-semibold mb-2 text-slate-100">Account</h1>
          <p className="text-slate-400 text-sm mb-4">{user?.email}</p>

          <div className="space-y-4">
            <div>
              <label className="text-sm text-slate-400 mb-1 block">DeepSeek API Key</label>
              <div className="flex gap-2">
                <input
                  className="w-full bg-slate-800 border border-slate-700 p-2 rounded text-slate-100"
                  placeholder="DeepSeek API Key"
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                />
                <button
                  type="button"
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-slate-200 hover:bg-slate-700 flex items-center gap-1"
                  onClick={() => setShowApiKey((v) => !v)}
                >
                  {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  {showApiKey ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div>
              <label className="text-sm text-slate-400 mb-1 block">Base URL</label>
              <input
                className="w-full bg-slate-800 border border-slate-700 p-2 rounded text-slate-100"
                placeholder="Base URL"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </div>

            <div>
              <label className="text-sm text-slate-400 mb-1 block">Model</label>
              <input
                className="w-full bg-slate-800 border border-slate-700 p-2 rounded text-slate-100"
                placeholder="Model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
            </div>

            <div>
              <label className="text-sm text-slate-400 mb-1 block">Telegram Bot Token</label>
              <div className="flex gap-2">
                <input
                  className="w-full bg-slate-800 border border-slate-700 p-2 rounded text-slate-100"
                  placeholder="Telegram Bot Token"
                  type={showTelegramToken ? 'text' : 'password'}
                  value={telegramBotToken}
                  onChange={(e) => setTelegramBotToken(e.target.value)}
                />
                <button
                  type="button"
                  className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-slate-200 hover:bg-slate-700 flex items-center gap-1"
                  onClick={() => setShowTelegramToken((v) => !v)}
                >
                  {showTelegramToken ? <EyeOff size={16} /> : <Eye size={16} />}
                  {showTelegramToken ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div>
              <label className="text-sm text-slate-400 mb-1 block">Telegram Chat ID</label>
              <input
                className="w-full bg-slate-800 border border-slate-700 p-2 rounded text-slate-100"
                placeholder="Telegram Chat ID"
                value={telegramChatId}
                onChange={(e) => setTelegramChatId(e.target.value)}
              />
            </div>
          </div>

          <button
            className="mt-5 w-full px-4 py-2 bg-cyan-600 hover:bg-cyan-700 rounded font-semibold"
            disabled={saving}
            onClick={save}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>

          {status && <p className="text-slate-400 text-sm mt-2">{status}</p>}
        </div>
      </div>
    </div>
  );
}
