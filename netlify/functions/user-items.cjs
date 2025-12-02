const {
  requireSession,
  jsonResponse,
  baseHeaders,
  saveUser
} = require('./_lib/auth.cjs');

exports.handler = async (event) => {
  const origin =
    event.headers?.origin ||
    process.env.APP_BASE_URL ||
    process.env.URL ||
    'http://localhost:8888';

  // --- CORS ---
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: {
        ...baseHeaders(origin),
        'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS'
      },
      body: ''
    };
  }

  // --- Authentication ---
  const session = await requireSession(event);
  if (session.error) return session.error;

  const { user, userKey } = session;

  // --- GET ITEMS ---
  if (event.httpMethod === 'GET') {
    return jsonResponse(
      200,
      { ok: true, items: user.items || [] },
      origin,
      baseHeaders(origin)
    );
  }

  // --- PUT → Overwrite entire items array ---
  if (event.httpMethod === 'PUT') {
    let body;
    try {
      body = JSON.parse(event.body || '{}');
    } catch {
      return jsonResponse(400, { ok: false, error: 'Invalid JSON' }, origin, baseHeaders(origin));
    }

    if (!Array.isArray(body.items)) {
      return jsonResponse(400, { ok: false, error: 'Missing items array' }, origin, baseHeaders(origin));
    }

    user.items = body.items;
    await saveUser(userKey, user);

    return jsonResponse(
      200,
      { ok: true, items: user.items },
      origin,
      baseHeaders(origin)
    );
  }

  // --- DELETE ONE ITEM BY TEXT ---
  if (event.httpMethod === 'DELETE') {
    const text = event.queryStringParameters?.text;

    if (!text) {
      return jsonResponse(400, { ok: false, error: 'Missing ?text=' }, origin, baseHeaders(origin));
    }

    const lowered = text.trim().toLowerCase();

    user.items = (user.items || []).filter(
      (i) => i.trim().toLowerCase() !== lowered
    );

    await saveUser(userKey, user);

    return jsonResponse(
      200,
      { ok: true, items: user.items },
      origin,
      baseHeaders(origin)
    );
  }

  // --- Unsupported ---
  return jsonResponse(
    405,
    { ok: false, error: `Method ${event.httpMethod} not allowed` },
    origin,
    baseHeaders(origin)
  );
};
