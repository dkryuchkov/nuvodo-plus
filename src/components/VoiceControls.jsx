import React, { useEffect, useRef, useState } from 'react';
import { Mic, StopCircle, Check } from 'lucide-react';

export default function VoiceControls({
  transcript,
  setTranscript,
  reconcile,
  loading,
  status,
  setStatus
}) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setStatus('Speech API not supported');
      return;
    }

    const recog = new SR();
    recog.continuous = true;
    recog.interimResults = true;
    recog.lang = 'en-US';

    recog.onstart = () => {
      setListening(true);
      setStatus('Listening…');
    };

    recog.onresult = (e) => {
      let final = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) final += r[0].transcript + ' ';
      }
      setTranscript(final.replace(/\s+/g, ' ').trim());
    };

    recog.onend = () => setListening(false);

    recognitionRef.current = recog;

    return () => {
      try {
        recog.stop();
      } catch (_) {}
    };
  }, [setStatus, setTranscript]);

  const start = () => {
    if (listening) return;
    try {
      recognitionRef.current.start();
    } catch (_) {}
  };

  const stopAndProcess = () => {
    if (!listening) return;
    try {
      recognitionRef.current.stop();
    } catch (_) {}

    if (transcript.trim()) {
      reconcile(transcript);
    }
  };

  return (
    <div className="bg-slate-900 rounded-xl p-6 mb-6 border border-slate-800 shadow-sm">
      <div className="flex gap-3 mb-4 flex-wrap">
        <button
          onClick={start}
          disabled={loading || listening}
          className="flex items-center gap-2 px-5 py-3 bg-cyan-600 hover:bg-cyan-700 rounded-lg font-semibold disabled:opacity-50"
        >
          <Mic size={20} />
          Start Listening
        </button>

        <button
          onClick={stopAndProcess}
          disabled={loading || !listening}
          className="flex items-center gap-2 px-5 py-3 bg-red-600 hover:bg-red-700 rounded-lg font-semibold disabled:opacity-50"
        >
          <StopCircle size={20} />
          Stop & Process
        </button>

        <button
          onClick={() => reconcile(transcript)}
          disabled={loading || !transcript.trim()}
          className="flex items-center gap-2 px-5 py-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg font-semibold disabled:opacity-50"
        >
          <Check size={20} />
          Process Now
        </button>
      </div>

      <div className="flex items-center justify-between mb-3">
        <span
          className={`text-sm ${
            listening ? 'text-green-400' : loading ? 'text-yellow-400' : 'text-slate-400'
          }`}
        >
          {status}
        </span>
        {loading && <div className="w-2 h-2 bg-yellow-400 rounded-full animate-pulse" />}
      </div>

      <textarea
        value={transcript}
        onChange={(e) => setTranscript(e.target.value)}
        rows="4"
        placeholder="Your transcribed speech appears here..."
        className="w-full px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-white resize-none"
      />
    </div>
  );
}
