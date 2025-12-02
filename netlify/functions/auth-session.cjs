const { ensureBlobStores, jsonResponse, requireSession, safeUser } = require('./_lib/auth.cjs');

exports.handler = async (event) => {
  ensureBlobStores(event);
  const origin = event.headers?.origin || process.env.APP_BASE_URL || process.env.URL || 'http://localhost:8888';

  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'GET, OPTIONS'
      },
      body: ''
    };
  }

  if (event.httpMethod !== 'GET') {
    return jsonResponse(405, { ok: false, error: 'Method Not Allowed' }, origin);
  }

  const sessionResult = await requireSession(event);
  if (sessionResult.error) {
    return sessionResult.error;
  }

  const { user } = sessionResult;
  const safe = safeUser(user);

  return jsonResponse(200, { ok: true, user: safe }, sessionResult.origin);
};
