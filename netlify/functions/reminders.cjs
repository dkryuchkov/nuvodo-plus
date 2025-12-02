const { getStore, connectLambda, adaptStore } = require('./_lib/blobs.cjs');
const { loadUserRecord } = require('./_lib/user-config-store.cjs');
const crypto = require('node:crypto');
const { requireSession, jsonResponse, baseHeaders } = require('./_lib/auth.cjs');

let remindersStoreInstance = null;
const getReminderStore = (event) => {
  if (event) {
    try {
      connectLambda(event);
    } catch (err) {
      console.warn('Failed to hydrate Netlify Blobs context for reminders', err);
    }
  }
  if (!remindersStoreInstance) {
    remindersStoreInstance = adaptStore(getStore({ name: 'nuvodo-reminders' }));
  }
  return remindersStoreInstance;
};

const parseBody = (event) => {
  try {
    return JSON.parse(event.body || '{}');
  } catch (err) {
    throw new Error('Invalid JSON payload');
  }
};

const validateReminder = ({ text, sendAt }) => {
  if (!text) throw new Error('Missing reminder text');
  if (!sendAt) throw new Error('Missing send_at timestamp');

  let date = new Date(sendAt);
  if (Number.isNaN(date.getTime())) throw new Error('Invalid send_at timestamp');

  const now = Date.now();
  // Be forgiving of small clock skew or slightly past timestamps from the LLM:
  // if the requested time is not in the future, push it 1 minute ahead.
  if (date.getTime() <= now) {
    date = new Date(now + 60 * 1000);
  }

  return { text, sendAt: date.toISOString() };
};

exports.handler = async (event) => {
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

  const sessionResult = await requireSession(event);
  if (sessionResult.error) {
    return sessionResult.error;
  }

  const store = getReminderStore(event);
  const { user, userKey } = sessionResult;

  const userId = user?.id || user?.userId || user?.email;
  const configRecord = userId ? await loadUserRecord(userId) : null;
  const rawConfig = configRecord?.config || {};
  const telegramBotToken = (rawConfig.telegramBotToken || '').trim();
  const telegramChatId = (rawConfig.telegramChatId || '').trim();

  let payload;
  try {
    payload = parseBody(event);
  } catch (err) {
    return jsonResponse(400, { ok: false, error: err.message }, origin, baseHeaders(origin));
  }

  const action = payload?.action;

  if (action === 'create') {
    if (!telegramBotToken || !telegramChatId) {
      return jsonResponse(400, { ok: false, error: 'Telegram bot token and chat ID not configured' }, origin, baseHeaders(origin));
    }
    try {
      const reminder = validateReminder({
        text: payload?.text,
        sendAt: payload?.send_at
      });

      const id = payload?.id || crypto.randomUUID();
      const record = {
        id,
        userKey,
        text: reminder.text,
        sendAt: reminder.sendAt,
        createdAt: new Date().toISOString(),
        sent: false,
        telegramBotToken,
        telegramChatId
      };

      await store.setJSON(id, record);
      return jsonResponse(200, { ok: true, reminder: record }, origin, baseHeaders(origin));
    } catch (err) {
      return jsonResponse(400, { ok: false, error: err.message }, origin, baseHeaders(origin));
    }
  }

  if (action === 'list') {
    const { blobs } = await store.list();
    const reminders = [];
    for (const blob of blobs) {
      try {
        const data = await store.getJSON(blob.key);
        if (data?.userKey === userKey) reminders.push(data);
      } catch (_) {
        // ignore malformed entries
      }
    }
    return jsonResponse(200, { ok: true, reminders }, origin, baseHeaders(origin));
  }

  if (action === 'delete') {
    const id = payload?.id;
    if (!id) {
      return jsonResponse(400, { ok: false, error: 'Missing reminder id' }, origin, baseHeaders(origin));
    }
    const record = await store.getJSON(id);
    if (!record || record.userKey !== userKey) {
      return jsonResponse(404, { ok: false, error: 'Reminder not found' }, origin, baseHeaders(origin));
    }
    await store.delete(id);
    return jsonResponse(200, { ok: true, id }, origin, baseHeaders(origin));
  }

  return jsonResponse(400, { ok: false, error: 'Unknown action' }, origin, baseHeaders(origin));
};
