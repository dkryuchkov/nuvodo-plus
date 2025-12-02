const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const { getStore, connectLambda, adaptStore } = require('./blobs.cjs');

let usersStoreInstance = null;
let sessionsStoreInstance = null;

const isLocalDev =
  process.env.NETLIFY_DEV === 'true' ||
  process.env.NETLIFY_LOCAL === 'true' ||
  process.env.NODE_ENV === 'development';

const ensureBlobStores = (event) => {
  if (event) {
    try {
      connectLambda(event);
    } catch (err) {
      console.warn('Failed to hydrate Netlify Blobs context via connectLambda', err);
    }
  }

  if (!usersStoreInstance) {
    usersStoreInstance = adaptStore(getStore({ name: 'nuvodo-users' }));
  }
  if (!sessionsStoreInstance) {
    sessionsStoreInstance = adaptStore(getStore({ name: 'nuvodo-sessions' }));
  }

  return {
    usersStore: usersStoreInstance,
    sessionsStore: sessionsStoreInstance
  };
};

const DEFAULT_APP_URL = process.env.APP_BASE_URL || process.env.URL || 'http://localhost:8888';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

const toOrigin = (event) => event.headers?.origin || DEFAULT_APP_URL;

const baseHeaders = (origin, overrides = {}) => ({
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Headers': 'Content-Type',
  ...overrides
});

const jsonResponse = (statusCode, body, origin, extraHeaders = {}) => ({
  statusCode,
  headers: baseHeaders(origin, extraHeaders),
  body: JSON.stringify(body)
});

const emptyResponse = (statusCode, origin, extraHeaders = {}) => ({
  statusCode,
  headers: baseHeaders(origin, extraHeaders),
  body: ''
});

const parseJSON = (payload) => {
  if (!payload) return null;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
};

const normalizeEmail = (email) => (email || '').trim().toLowerCase();
const userKey = (email) => `user:${normalizeEmail(email)}`;
const sessionKey = (token) => `session:${token}`;
const devEmail = process.env.DEV_USER_EMAIL || 'localdev@example.com';

const ensureDevUser = async (event) => {
  const { usersStore } = ensureBlobStores(event);
  const key = userKey(devEmail);
  let user = await usersStore.getJSON(key);
  if (!user) {
    const now = new Date().toISOString();
    user = {
      id: 'dev-user',
      email: devEmail,
      confirmed: true,
      createdAt: now,
      updatedAt: now,
      config: {
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-chat',
        apiKey: '',
        telegramBotToken: '',
        telegramChatId: ''
      },
      items: [],
      reminders: []
    };
    await usersStore.setJSON(key, user);
  }
  return { key, user };
};

const getUserByEmail = async (email) => {
  const key = userKey(email);
  const { usersStore } = ensureBlobStores();
  const user = await usersStore.getJSON(key);
  return { key, user };
};

const saveUser = async (key, user) => {
  user.updatedAt = new Date().toISOString();
  const { usersStore } = ensureBlobStores();
  await usersStore.setJSON(key, user);
};

const hashPassword = async (password) => bcrypt.hash(password, 10);
const verifyPassword = async (password, hash) => bcrypt.compare(password, hash);

const createToken = () => crypto.randomUUID();

const parseCookies = (cookieHeader = '') =>
  cookieHeader.split(';').reduce((acc, part) => {
    const [name, ...rest] = part.trim().split('=');
    if (!name) return acc;
    acc[name] = rest.join('=');
    return acc;
  }, {});

const getSessionToken = (event) => {
  const cookies = parseCookies(event.headers?.cookie);
  return cookies.session;
};

const createSession = async (userKeyValue) => {
  const token = createToken();
  const now = Date.now();
  const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();
  const { sessionsStore } = ensureBlobStores();
  await sessionsStore.setJSON(sessionKey(token), {
    token,
    userKey: userKeyValue,
    createdAt: new Date(now).toISOString(),
    expiresAt
  });
  return { token, expiresAt };
};

const destroySession = async (token) => {
  if (!token) return;
  const { sessionsStore } = ensureBlobStores();
  await sessionsStore.delete(sessionKey(token));
};

const requireSession = async (event) => {
  const { sessionsStore, usersStore } = ensureBlobStores(event);
  const origin = toOrigin(event);
  const token = getSessionToken(event);

  if (!token) {
    if (isLocalDev) {
      const { key, user } = await ensureDevUser(event);
      return {
        origin,
        token: 'dev-local',
        session: { userKey: key, dev: true },
        userKey: key,
        user
      };
    }
    return { error: jsonResponse(401, { ok: false, error: 'Not authenticated' }, origin) };
  }

  const session = await sessionsStore.getJSON(sessionKey(token));
  if (!session) {
    return {
      error: jsonResponse(401, { ok: false, error: 'Invalid session' }, origin, {
        'Set-Cookie': 'session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'
      })
    };
  }

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await destroySession(token);
    return {
      error: jsonResponse(401, { ok: false, error: 'Session expired' }, origin, {
        'Set-Cookie': 'session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'
      })
    };
  }

  const user = await usersStore.getJSON(session.userKey);
  if (!user) {
    await destroySession(token);
    return {
      error: jsonResponse(401, { ok: false, error: 'User not found' }, origin, {
        'Set-Cookie': 'session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'
      })
    };
  }

  return {
    origin,
    token,
    session,
    userKey: session.userKey,
    user
  };
};

const safeUser = (user) => {
  if (!user) return null;
  const { passwordHash, confirmationToken, resetToken, resetExpiresAt, ...rest } = user;
  return rest;
};

module.exports = {
  ensureBlobStores,
  jsonResponse,
  emptyResponse,
  parseJSON,
  toOrigin,
  getUserByEmail,
  saveUser,
  hashPassword,
  verifyPassword,
  createToken,
  createSession,
  destroySession,
  requireSession,
  safeUser,
  userKey,
  getSessionToken,
  baseHeaders
};
