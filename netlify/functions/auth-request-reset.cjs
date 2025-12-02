const { ensureBlobStores, jsonResponse, parseJSON, toOrigin, getUserByEmail, saveUser, createToken } = require('./_lib/auth.cjs');
const { sendEmail } = require('./_lib/email.cjs');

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

  const payload = parseJSON(event.body);
  if (!payload) {
    return jsonResponse(400, { ok: false, error: 'Invalid JSON payload' }, origin);
  }

  const email = (payload.email || '').trim();
  if (!email) {
    return jsonResponse(400, { ok: false, error: 'Email is required' }, origin);
  }

  const { key, user } = await getUserByEmail(email);
  if (!user || !user.confirmed) {
    // Do not reveal account existence
    return jsonResponse(200, { ok: true }, origin);
  }

  const token = createToken();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60).toISOString();
  user.resetToken = token;
  user.resetExpiresAt = expiresAt;
  await saveUser(key, user);

  const siteUrl = process.env.APP_BASE_URL || origin;
  const resetLink = `${siteUrl.replace(/\/$/, '')}/reset?token=${encodeURIComponent(token)}`;

  await sendEmail({
    to: email,
    subject: 'Nuvodo Password Reset',
    text: `Reset your Nuvodo password by visiting ${resetLink} (valid for 1 hour).`,
    html: `<p>Reset your Nuvodo password by clicking the link below (valid for 1 hour):</p><p><a href="${resetLink}">Reset password</a></p>`
  });

  return jsonResponse(200, { ok: true }, origin);
};
