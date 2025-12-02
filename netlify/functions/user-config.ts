// netlify/functions/user-config.ts
// Shared per-user config storage for the Nuvodo app,
// using the same disk+Blobs pattern as the T212 app.

// - Local dev (netlify dev): JSON files under .netlify/data/users
// - Prod: Netlify Blobs store "user-configs"
// - No env vars used for user-level tokens/keys.

import storeHelpers from './_lib/user-config-store.cjs';

const { loadUserRecord, saveUserRecord } = storeHelpers as {
  loadUserRecord: (userId: string) => Promise<StoredUserRecord | null>;
  saveUserRecord: (record: StoredUserRecord) => Promise<void>;
};

interface HandlerResponse {
  statusCode: number;
  body: string;
  headers?: { [name: string]: string };
}
type Handler = (event: any, context: any) => Promise<HandlerResponse>;

interface UserConfig {
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
}

interface StoredUserRecord {
  userId: string;
  email?: string;
  config: UserConfig;
}

// ---- CORS / JSON helpers ----

const HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS'
};

function json(statusCode: number, payload: unknown): HandlerResponse {
  return {
    statusCode,
    headers: HEADERS,
    body: JSON.stringify(payload)
  };
}

// ---- Request parsing helpers ----

async function parseJsonBody<T = any>(event: any): Promise<T | null> {
  if (!event?.body) return null;
  try {
    return JSON.parse(event.body) as T;
  } catch (err) {
    return null;
  }
}

function getUserIdFromQuery(event: any): string | null {
  const qs = event?.queryStringParameters || {};
  if (qs.userId) return String(qs.userId);
  return null;
}

// ---- Handler ----

const handler: Handler = async (event, _context) => {
  // CORS preflight
  if (event?.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: HEADERS,
      body: ''
    };
  }

  const method = (event?.httpMethod || 'GET').toUpperCase();

  // READ via GET: .netlify/functions/user-config?userId=...
  if (method === 'GET') {
    const userId = getUserIdFromQuery(event);
    if (!userId) {
      return json(400, { ok: false, error: 'Missing userId query parameter' });
    }

    const record = await loadUserRecord(userId);
    if (!record) {
      // Default shape if nothing is stored yet
      const empty: StoredUserRecord = {
        userId,
        email: undefined,
        config: {
          baseUrl: '',
          model: 'deepseek-chat',
          apiKey: '',
          telegramBotToken: '',
          telegramChatId: ''
        }
      };
      return json(200, { ok: true, user: empty });
    }

    return json(200, { ok: true, user: record });
  }

  // WRITE via POST or PUT
  if (method === 'POST' || method === 'PUT') {
    const body = await parseJsonBody<{
      userId?: string;
      email?: string;
      config?: UserConfig;
    }>(event);

    if (!body) {
      return json(400, { ok: false, error: 'Invalid JSON body' });
    }

    const userId = body.userId?.trim();
    if (!userId) {
      return json(400, { ok: false, error: 'Missing userId in body' });
    }

    const email = body.email?.trim();

    const incomingConfig: UserConfig = {
      baseUrl: body.config?.baseUrl ?? '',
      model: body.config?.model ?? 'deepseek-chat',
      apiKey: body.config?.apiKey ?? '',
      telegramBotToken: body.config?.telegramBotToken ?? '',
      telegramChatId: body.config?.telegramChatId ?? ''
    };

    // Merge with any existing record (so we don't blow away unknown future fields)
    const existing = (await loadUserRecord(userId)) || {
      userId,
      email,
      config: {}
    };

    const mergedConfig: UserConfig = {
      ...existing.config,
      ...incomingConfig
    };

    const record: StoredUserRecord = {
      userId,
      email: email || existing.email,
      config: mergedConfig
    };

    await saveUserRecord(record);

    // Don’t echo secrets back unnecessarily. We keep full config on the server,
    // but here we can choose to blank sensitive fields if you want.
    const safeConfig: UserConfig = {
      baseUrl: record.config.baseUrl || '',
      model: record.config.model || 'deepseek-chat',
      apiKey: record.config.apiKey || '',
      telegramBotToken: record.config.telegramBotToken || '',
      telegramChatId: record.config.telegramChatId || ''
    };

    return json(200, {
      ok: true,
      user: {
        userId: record.userId,
        email: record.email,
        config: safeConfig
      }
    });
  }

  return json(405, { ok: false, error: `Method ${method} not allowed` });
};

export { handler };
