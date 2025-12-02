import readline from 'node:readline/promises';
import { google } from 'googleapis';
import process from 'node:process';

const CLIENT_ID = process.env.GMAIL_CLIENT_ID || '';
const CLIENT_SECRET = process.env.GMAIL_CLIENT_SECRET || '';
const REDIRECT_URI = 'urn:ietf:wg:oauth:2.0:oob';
const SCOPES = ['https://www.googleapis.com/auth/gmail.send'];

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in your shell before running this script.');
  process.exit(1);
}

const main = async () => {
  const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
    prompt: 'consent'
  });

  console.log('\nOpen this URL in your browser and authorize access to Gmail send scope:\n');
  console.log(authUrl);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const code = await rl.question('\nPaste the code here: ');
  rl.close();

  const { tokens } = await oauth2Client.getToken(code.trim());
  if (!tokens.refresh_token) {
    console.error('No refresh token returned. Ensure you granted consent and selected the Gmail account.');
    process.exit(1);
  }

  console.log('\n✅ Save this refresh token as the Netlify env var GMAIL_REFRESH_TOKEN:\n');
  console.log(tokens.refresh_token);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
