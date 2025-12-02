const { ensureBlobStores, jsonResponse, requireSession, destroySession, toOrigin } = require('./_lib/auth.cjs');

exports.handler = async (event) => {
  ensureBlobStores(event);
  const origin = toOrigin(event);

  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS'
      },
      body: ''
    };
  }

  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Method Not Allowed' }, origin);
  }

  const sessionResult = await requireSession(event);
  if (sessionResult.error) {
    // Even if no session, force cookie clear
    return jsonResponse(200, { ok: true }, origin, {
      'Set-Cookie': 'session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'
    });
  }

  await destroySession(sessionResult.token);

  return jsonResponse(200, { ok: true }, origin, {
    'Set-Cookie': 'session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'
  });
};
