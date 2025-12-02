const {
  ensureBlobStores,
  jsonResponse,
  parseJSON,
  toOrigin,
  getUserByEmail,
  createToken, // Keep createToken for potential use in redirect flow
  safeUser
} = require('./_lib/auth.cjs');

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

  // This function is intended to initiate the Google SSO login flow.
  // We expect POST requests to potentially check for existing users
  // and then redirect to Google OAuth.
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Method Not Allowed' }, origin);
  }

  const payload = parseJSON(event.body);
  if (!payload) {
    return jsonResponse(400, { ok: false, error: 'Invalid JSON payload' }, origin);
  }

  const email = (payload.email || '').trim(); // Email is needed to check if the user already exists
  const consent = Boolean(payload.sessionConsent);

  if (!consent) {
    return jsonResponse(400, { ok: false, error: 'Session consent is required' }, origin);
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return jsonResponse(400, { ok: false, error: 'Invalid email address' }, origin);
  }

  const { key, user } = await getUserByEmail(email);

  // If the user exists and is confirmed, we should link their account to Google SSO
  // or prompt them to use Google SSO if they haven't already.
  // For now, we'll indicate that they should proceed to Google Sign-In.
  // The actual linking or creation will happen in the callback.
  if (user && user.confirmed) {
    // In a real implementation, you might redirect to Google OAuth here,
    // passing a token to indicate this is a login for an existing user.
    // For this mock, we'll return a success message and a token.
    const loginToken = createToken(); // Token to signal frontend to initiate Google login
    return jsonResponse(200, { ok: true, message: 'Proceed to Google Sign-In', loginToken: loginToken }, origin);
  }

  // If the user does not exist or is not confirmed, we also initiate the Google SSO flow.
  // The frontend will handle the redirect to Google.
  const registrationToken = createToken(); // Token to signal frontend to initiate Google registration
  return jsonResponse(200, { ok: true, message: 'Proceed to Google Sign-In', registrationToken: registrationToken }, origin);
};
