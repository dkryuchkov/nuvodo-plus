// netlify/functions/auth-google-start.cjs
const crypto = require('crypto');
const { URLSearchParams } = require('url');

exports.handler = async (event) => {
  const { GOOGLE_CLIENT_ID, GOOGLE_REDIRECT_URI } = process.env;

  if (!GOOGLE_CLIENT_ID || !GOOGLE_REDIRECT_URI) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Google OAuth not configured on server.' })
    };
  }

  const state = crypto.randomBytes(16).toString('hex');

  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',
    prompt: 'consent',
    state
  });

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;

  const cookie = [
    `nuvodo_oauth_state=${state}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax'
  ];
  if (process.env.NODE_ENV === 'production') {
    cookie.push('Secure');
  }

  return {
    statusCode: 302,
    headers: {
      Location: authUrl
    },
    multiValueHeaders: {
      'Set-Cookie': [cookie.join('; ')]
    }
  };
};

