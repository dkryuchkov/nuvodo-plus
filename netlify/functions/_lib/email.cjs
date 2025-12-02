// netlify/functions/_lib/email.js

'use strict';

/**
 * This implementation hijacks "email" and sends a Telegram message instead.
 *
 * Environment variables required (set in Netlify) or provided per call:
 *   TELEGRAM_BOT_TOKEN  - Bot token from @BotFather
 *   TELEGRAM_CHAT_ID    - Your default chat ID (or a group/channel ID)
 *
 * The function signature is compatible with reminder-dispatcher:
 *   sendEmail({ to, subject, text, html, telegramBotToken, telegramChatId })
 */

async function sendEmail({ to, subject, text, html, telegramBotToken, telegramChatId } = {}) {
  const token = telegramBotToken || process.env.TELEGRAM_BOT_TOKEN;
  const chatId = telegramChatId || process.env.TELEGRAM_CHAT_ID;

  if (!token) {
    throw new Error('sendEmail(TG): TELEGRAM_BOT_TOKEN is not set');
  }
  if (!chatId) {
    throw new Error('sendEmail(TG): TELEGRAM_CHAT_ID is not set');
  }

  // Build a readable message for mobile
  // We ignore "to" (email address) and just push to your Telegram chat.
  let lines = [];

  if (subject) {
    lines.push(`📌 *${escapeMarkdown(subject)}*`);
  }

  if (text) {
    lines.push('');
    lines.push(escapeMarkdown(text));
  }

  // If HTML-only was passed, fall back to that
  if (!text && html) {
    lines.push('');
    lines.push(escapeMarkdown(stripHtml(html)));
  }

  // Optional: include the email address in the message (for future multi-user)
  if (to) {
    lines.push('');
    lines.push(`📧 _Original email target:_ ${escapeMarkdown(to.toString())}`);
  }

  const message = lines.join('\n');

  const url = `https://api.telegram.org/bot${token}/sendMessage`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: message,
      parse_mode: 'MarkdownV2'
    })
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok || !data.ok) {
    console.error('Telegram sendMessage error', { status: res.status, body: data });
    throw new Error('sendEmail(TG): Telegram sendMessage failed');
  }

  console.log('sendEmail(TG): notification sent', data.result?.message_id);
  return data;
}

/**
 * Very basic HTML stripper for fallback.
 */
function stripHtml(html) {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .trim();
}

/**
 * Escape MarkdownV2 special chars for Telegram.
 * Not perfect, but good enough for reminder text.
 */
function escapeMarkdown(text) {
  if (!text) return '';
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, '\\$1');
}

module.exports = {
  sendEmail,
};
