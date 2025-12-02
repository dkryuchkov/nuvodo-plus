import React, { useState } from 'react';
import { Trash2, Edit2, Check, Bell, Plus, X } from 'lucide-react';

export default function TaskList({ items, reminders, deleteTask, saveItems, addManual }) {
  const [editIndex, setEditIndex] = useState(-1);
  const [editText, setEditText] = useState('');

  const startEdit = (idx) => {
    setEditIndex(idx);
    setEditText(items[idx]);
  };

  const cancelEdit = () => {
    setEditIndex(-1);
    setEditText('');
  };

  const saveEdit = (idx) => {
    if (!editText.trim()) return;
    const next = [...items];
    next[idx] = editText.trim();
    saveItems(next);
    cancelEdit();
  };

  const rel = (iso) => {
    if (!iso) return 'Reminder';
    const t = new Date(iso);
    const diff = t - Date.now();
    const m = Math.round(diff / 60000);
    if (m <= 0) return 'Due';
    if (m < 60) return `${m}m`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h}h`;
    return `${Math.round(h / 24)}d`;
  };

  return (
    <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden mt-8 shadow-sm">
      <div className="flex items-center justify-between p-5 border-b border-slate-800">
        <h2 className="text-lg font-semibold">Tasks ({items.length})</h2>

        <button
          onClick={addManual}
          className="flex items-center gap-2 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition text-sm"
        >
          <Plus size={16} /> Add
        </button>
      </div>

      <div className="divide-y divide-slate-800">
        {items.length === 0 ? (
          <div className="p-6 text-center text-slate-500">No tasks yet.</div>
        ) : (
          items.map((item, idx) => {
            const rem = reminders[item.trim().toLowerCase()];

            return (
              <div
                key={idx}
                className="p-4 flex items-center justify-between hover:bg-slate-800/60 transition"
              >
                <div className="flex-1">
                  {editIndex === idx ? (
                    <input
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded"
                      value={editText}
                      autoFocus
                      onChange={(e) => setEditText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && saveEdit(idx)}
                    />
                  ) : (
                    <div className="flex items-center gap-2 text-slate-100">
                      <span>{item}</span>

                      {rem && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 rounded-full px-2 py-0.5">
                          <Bell size={12} />
                          {rel(rem.sendAt)}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex gap-2 ml-4">
                  {editIndex === idx ? (
                    <>
                      <button
                        className="p-2 text-green-400 hover:bg-slate-800 rounded"
                        onClick={() => saveEdit(idx)}
                      >
                        <Check size={18} />
                      </button>

                      <button
                        className="p-2 text-slate-400 hover:bg-slate-800 rounded"
                        onClick={cancelEdit}
                      >
                        <X size={18} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded"
                        onClick={() => startEdit(idx)}
                      >
                        <Edit2 size={18} />
                      </button>

                      <button
                        className="p-2 text-red-400 hover:text-red-300 hover:bg-slate-800 rounded"
                        onClick={() => deleteTask(item)}
                      >
                        <Trash2 size={18} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
