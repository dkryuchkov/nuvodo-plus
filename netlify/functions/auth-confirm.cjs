const { ensureBlobStores, jsonResponse, toOrigin } = require('./_lib/auth.cjs');

exports.handler = async (event) => {
  const { usersStore } = ensureBlobStores(event);
  const origin = toOrigin(event);
  const token = event.queryStringParameters?.token;

  if (!token) {
    return jsonResponse(400, { ok: false, error: 'Missing token' }, origin);
  }

  const { blobs } = await usersStore.list();
  let confirmedUser = null;
  let confirmedKey = null;

  for (const blob of blobs) {
    const record = await usersStore.getJSON(blob.key);
    if (record?.confirmationToken === token) {
      confirmedUser = record;
      confirmedKey = blob.key;
      break;
    }
  }

  if (!confirmedUser) {
    return jsonResponse(400, { ok: false, error: 'Invalid or expired token' }, origin);
  }

  confirmedUser.confirmed = true;
  confirmedUser.confirmationToken = null;
  confirmedUser.confirmedAt = new Date().toISOString();
  await usersStore.setJSON(confirmedKey, confirmedUser);

  const redirectUrl = `${origin.replace(/\/$/, '')}/?confirmed=1`;
  return {
    statusCode: 302,
    headers: {
      Location: redirectUrl,
      'Cache-Control': 'no-store'
    },
    body: ''
  };
};
