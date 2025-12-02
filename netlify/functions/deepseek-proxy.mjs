const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const TEST_PROMPT = 'Return {"ok":true} exactly, in JSON format.';

// _lib/auth.cjs is CommonJS (module.exports = { ... }).
// When importing CJS from ESM, the exports object is the default.
import auth from './_lib/auth.cjs';
const { requireSession, jsonResponse, saveUser, baseHeaders } = auth || {};

const callDeepseek = async ({ endpoint, apiKey, payload }) => {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const raw = await response.text();
  return { response, raw };
};

const tidy = (text) => {
  let t = text.replace(/\s+/g, ' ').trim();
  t = t.replace(/\b(\w+)(?:\s+\1){1,3}\b/gi, '$1');
  if (t) t = t[0].toUpperCase() + t.slice(1);
  return t;
};

const bestFuzzyIndex = (needle, items) => {
  if (!needle || items.length === 0) return -1;
  const low = needle.toLowerCase();
  let best = -1;
  let bestScore = 0;
  for (let i = 0; i < items.length; i++) {
    const a = items[i].toLowerCase();
    const wa = new Set(a.split(/\s+/));
    const wb = new Set(low.split(/\s+/));
    const inter = [...wa].filter((w) => wb.has(w)).length;
    const score = inter / Math.max(wa.size, wb.size);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return bestScore >= 0.45 ? best : -1;
};

export const handler = async (event) => {
  const origin = event.headers?.origin || process.env.APP_BASE_URL || process.env.URL || 'http://localhost:8888';

  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        ...baseHeaders(origin),
        'Access-Control-Allow-Methods': 'POST, OPTIONS'
      },
      body: ''
    };
  }

  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Method Not Allowed' }, origin, baseHeaders(origin));
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch (err) {
    return jsonResponse(400, { ok: false, error: 'Invalid JSON payload' }, origin, baseHeaders(origin));
  }

  const sessionResult = await requireSession(event);
  if (sessionResult.error) {
    return sessionResult.error;
  }

  const { user, userKey } = sessionResult;
  const config = user.config || {};
  const currentItems = Array.isArray(user.items) ? [...user.items] : [];

  const mode = payload?.mode;
  const providedKey = (payload?.apiKey || '').trim();
  const apiKey = providedKey || (config.apiKey || '').trim() || process.env.DEEPSEEK_API_KEY;

  if (!apiKey) {
    return jsonResponse(400, { ok: false, error: 'Missing DeepSeek API key' }, origin, baseHeaders(origin));
  }

  const baseUrl = (payload?.baseUrl || config.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, '');
  const model = payload?.model || config.model || 'deepseek-chat';
  const endpoint = `${baseUrl}/v1/chat/completions`;

  try {
    if (mode === 'test') {
      const { response, raw } = await callDeepseek({
        endpoint,
        apiKey,
        payload: {
          model,
          messages: [{ role: 'user', content: TEST_PROMPT }],
          temperature: 0,
          response_format: { type: 'json_object' },
          max_tokens: 16
        }
      });

      if (!response.ok) {
        return jsonResponse(
          response.status,
          {
            ok: false,
            error: 'DeepSeek test failed',
            statusText: response.statusText,
            body: raw
          },
          origin,
          baseHeaders(origin)
        );
      }

      return {
        statusCode: 200,
        headers: baseHeaders(origin),
        body: JSON.stringify({ ok: true, message: 'DeepSeek OK' })
      };
    }

    if (mode === 'reconcile') {
      const transcript = payload?.transcript || '';
      if (!transcript.trim()) {
        return jsonResponse(400, { ok: false, error: 'Transcript is empty' }, origin, baseHeaders(origin));
      }

      const reconcilePayload = {
        model,
        messages: [
          {
            role: 'system',
            content: `You are a to-do list reconciler. Read CURRENT_ITEMS and TRANSCRIPT.
The current date and time is ${new Date().toISOString()}.
Return ONLY valid JSON with schema:
{"ops":[{"op":"add","text":"..."},{"op":"delete","text":"..."},{"op":"update","old":"...","new":"..."}]}
Optional reminders array:
"reminders":[{"text":"...","send_at":"ISO-8601 timestamp"}]
Rules:
- Multiple ops allowed in one paragraph.
- Synonyms: remove=delete, rename/change/replace => update.
- Fuzzy-match CURRENT_ITEMS (case-insensitive) to prefer update vs add.
- De-duplicate; clean dictation artifacts and stutters.
- "send_at" must be future time in ISO-8601 (UTC) if reminder requested.
- Keep tasks concise and action-oriented.`
          },
          {
            role: 'user',
            content: JSON.stringify({
              CURRENT_ITEMS: currentItems,
              TRANSCRIPT: transcript
            })
          }
        ],
        temperature: 0.2,
        response_format: { type: 'json_object' },
        max_tokens: 500
      };

      const { response, raw } = await callDeepseek({
        endpoint,
        apiKey,
        payload: reconcilePayload
      });

      if (!response.ok) {
        return jsonResponse(
          response.status,
          {
            ok: false,
            error: 'DeepSeek reconciliation failed',
            statusText: response.statusText,
            body: raw
          },
          origin,
          baseHeaders(origin)
        );
      }

      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return jsonResponse(502, { ok: false, error: 'DeepSeek returned non-JSON payload', body: raw }, origin, baseHeaders(origin));
      }

      const content = parsed?.choices?.[0]?.message?.content || '';
      let opsPayload;
      try {
        opsPayload = JSON.parse(content);
      } catch {
        return jsonResponse(502, { ok: false, error: 'DeepSeek returned invalid JSON content', content }, origin, baseHeaders(origin));
      }

      const ops = Array.isArray(opsPayload?.ops) ? opsPayload.ops : [];
      const reminders = Array.isArray(opsPayload?.reminders) ? opsPayload.reminders : [];

      let newItems = [...currentItems];
      const seen = new Set();
      for (const op of ops) {
        const kind = (op?.op || '').toLowerCase();
        if (kind === 'add' && op.text) {
          const key = `add:${tidy(op.text).toLowerCase()}`;
          if (!seen.has(key)) {
            seen.add(key);
            const t = tidy(op.text);
            if (!newItems.some((i) => i.toLowerCase() === t.toLowerCase())) newItems.push(t);
          }
        } else if ((kind === 'delete' || kind === 'remove') && op.text) {
          const key = `del:${tidy(op.text).toLowerCase()}`;
          if (!seen.has(key)) {
            seen.add(key);
            const idx = bestFuzzyIndex(op.text, newItems);
            if (idx !== -1) newItems.splice(idx, 1);
            else newItems = newItems.filter((i) => i.toLowerCase() !== tidy(op.text).toLowerCase());
          }
        } else if (['update', 'rename', 'change', 'replace'].includes(kind) && op.old && op.new) {
          const key = `upd:${tidy(op.old).toLowerCase()}->${tidy(op.new).toLowerCase()}`;
          if (!seen.has(key)) {
            seen.add(key);
            const idx = bestFuzzyIndex(op.old, newItems);
            if (idx !== -1) {
              newItems[idx] = tidy(op.new);
            } else {
              const cand = tidy(op.new);
              if (!newItems.some((i) => i.toLowerCase() === cand.toLowerCase())) newItems.push(cand);
            }
          }
        }
      }

      user.items = newItems;
      await saveUser(userKey, user);

      return {
        statusCode: 200,
        headers: baseHeaders(origin),
        body: JSON.stringify({ ok: true, ops, reminders, items: newItems })
      };
    }

    return jsonResponse(400, { ok: false, error: 'Unknown mode' }, origin, baseHeaders(origin));
  } catch (err) {
    return jsonResponse(
      500,
      { ok: false, error: 'Unexpected server error', details: err.message || String(err) },
      origin,
      baseHeaders(origin)
    );
  }
};
