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

  // This function is intended for registration via Google SSO,
  // so we only expect POST requests for initiating the flow.
  // The actual user creation/update happens in the callback.
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Method Not Allowed' }, origin);
  }

  const payload = parseJSON(event.body);
  if (!payload) {
    return jsonResponse(400, { ok: false, error: 'Invalid JSON payload' }, origin);
  }

  const email = (payload.email || '').trim(); // Still need email to check for existing users
  const consent = Boolean(payload.sessionConsent);

  if (!consent) {
    return jsonResponse(400, { ok: false, error: 'Session consent is required' }, origin);
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return jsonResponse(400, { ok: false, error: 'Invalid email address' }, origin);
  }

  const { key, user: existing } = await getUserByEmail(email);
  if (existing && existing.confirmed) {
    // If user exists and is confirmed, they should use Google SSO to log in.
    // We might want to link their existing account to Google here if not already done.
    // For now, we'll return an error indicating they should use SSO.
    return jsonResponse(409, { ok: false, error: 'Account already exists. Please use Google Sign-In.' }, origin);
  }

  // If user doesn't exist or is not confirmed, we proceed to initiate Google SSO flow.
  // The actual user creation/confirmation will happen in the callback.
  // For now, we just return a success message indicating the next step is Google SSO.
  // The frontend should then redirect to the Google OAuth initiation.
  // We'll create a placeholder token for the frontend to use in the redirect.
  const confirmationToken = createToken(); // This token might be used to link the frontend action to the backend.

  // In a real implementation, you would redirect the user to the Google OAuth provider here.
  // For this mock, we'll return a success message and a token that the frontend can use
  // to trigger the Google OAuth flow.
  return jsonResponse(200, { ok: true, message: 'Proceed to Google Sign-In', confirmationToken: confirmationToken }, origin);
};
