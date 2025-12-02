const { ensureBlobStores, jsonResponse, parseJSON, toOrigin, hashPassword } = require('./_lib/auth.cjs');

exports.handler = async (event) => {
  const { usersStore } = ensureBlobStores(event);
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

  const payload = parseJSON(event.body);
  if (!payload) {
    return jsonResponse(400, { ok: false, error: 'Invalid JSON payload' }, origin);
  }

  const token = payload.token;
  const password = payload.password || '';

  if (!token) {
    return jsonResponse(400, { ok: false, error: 'Missing token' }, origin);
  }
  if (password.length < 8) {
    return jsonResponse(400, { ok: false, error: 'Password must be at least 8 characters' }, origin);
  }

  const { blobs } = await usersStore.list();
  let matchedUser = null;
  let userKey = null;

  for (const blob of blobs) {
    const record = await usersStore.getJSON(blob.key);
    if (record?.resetToken === token && record.resetExpiresAt && new Date(record.resetExpiresAt).getTime() > Date.now()) {
      matchedUser = record;
      userKey = blob.key;
      break;
    }
  }

  if (!matchedUser) {
    return jsonResponse(400, { ok: false, error: 'Invalid or expired token' }, origin);
  }

  matchedUser.passwordHash = await hashPassword(password);
  matchedUser.resetToken = null;
  matchedUser.resetExpiresAt = null;
  matchedUser.updatedAt = new Date().toISOString();

  await usersStore.setJSON(userKey, matchedUser);

  return jsonResponse(200, { ok: true }, origin);
};
