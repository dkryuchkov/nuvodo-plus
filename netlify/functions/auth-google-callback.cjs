// netlify/functions/auth-google-callback.cjs
const { URLSearchParams } = require('url');
const {
  ensureBlobStores,
  getUserByEmail,
  saveUser,
  createToken,
  createSession,
  jsonResponse,
  toOrigin
} = require('./_lib/auth.cjs');

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  header.split(';').forEach((part) => {
    const [k, v] = part.split('=');
    if (!k || v === undefined) return;
    out[k.trim()] = decodeURIComponent(v.trim());
  });
  return out;
}

exports.handler = async (event) => {
  // Ensure Netlify Blobs client is hydrated for this lambda invocation
  try {
    ensureBlobStores(event);
  } catch (_) {
    // If hydration fails, the subsequent getUserByEmail will report a clearer error.
  }

  const {
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI,
    APP_BASE_URL
  } = process.env;

  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Google OAuth not fully configured.' })
    };
  }

  const qs = event.queryStringParameters || {};
  const code = qs.code;
  const state = qs.state;

  if (!code || !state) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Missing code/state in callback.' })
    };
  }

  const cookies = parseCookies(event.headers.cookie || '');
  if (!cookies.nuvodo_oauth_state || cookies.nuvodo_oauth_state !== state) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Invalid OAuth state.' })
    };
  }

  // Exchange code for tokens
  const tokenParams = new URLSearchParams({
    code,
    client_id: GOOGLE_CLIENT_ID,
    client_secret: GOOGLE_CLIENT_SECRET,
    redirect_uri: GOOGLE_REDIRECT_URI,
    grant_type: 'authorization_code'
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenParams.toString()
  });

  if (!tokenRes.ok) {
    const text = await tokenRes.text();
    return {
      statusCode: 502,
      body: JSON.stringify({ error: 'Failed to exchange code', detail: text })
    };
  }

  const tokenData = await tokenRes.json();
  const accessToken = tokenData.access_token;

  // Fetch user info
  const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` }
  });

  if (!userRes.ok) {
    const text = await userRes.text();
    return {
      statusCode: 502,
      body: JSON.stringify({ error: 'Failed to load Google userinfo', detail: text })
    };
  }

  const profile = await userRes.json();
  const email = (profile.email || '').trim().toLowerCase();
  if (!email) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Google profile missing email.' })
    };
  }

  // Ensure corresponding user exists in blob store
  const { key, user: existing } = await getUserByEmail(email);

  const now = new Date().toISOString();
  const userRecord = existing || {
    id: existing?.id || createToken(),
    email,
    confirmed: true,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    // Minimal config; can be updated via /user-config
    config: existing?.config || {
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-chat',
      apiKey: '',
      telegramBotToken: '',
      telegramChatId: ''
    },
    items: existing?.items || [],
    reminders: existing?.reminders || []
  };

  // Keep some profile fields in userRecord for display/debugging
  userRecord.name = profile.name || userRecord.name;
  userRecord.picture = profile.picture || userRecord.picture;

  await saveUser(key, userRecord);

  // Create session compatible with requireSession() / blob-based auth
  const { token, expiresAt } = await createSession(key);

  const sessionCookieParts = [
    `session=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Expires=${new Date(expiresAt).toUTCString()}`
  ];
  if (process.env.NODE_ENV === 'production') {
    sessionCookieParts.push('Secure');
  }

  // Clear the state cookie
  const clearStateCookie = [
    'nuvodo_oauth_state=',
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (process.env.NODE_ENV === 'production') {
    clearStateCookie.push('Secure');
  }

  const origin = toOrigin(event) || APP_BASE_URL;
  const baseUrl = (APP_BASE_URL || origin || '').replace(/\/$/, '');
  const redirectUrl = `${baseUrl}/?confirmed=1`;

  return {
    statusCode: 302,
    headers: {
      Location: redirectUrl
    },
    multiValueHeaders: {
      'Set-Cookie': [sessionCookieParts.join('; '), clearStateCookie.join('; ')]
    }
  };
};
