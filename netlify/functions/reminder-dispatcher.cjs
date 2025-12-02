const { getStore, connectLambda, adaptStore } = require('./_lib/blobs.cjs');
const { sendEmail } = require('./_lib/email.cjs');

let remindersStoreInstance = null;
const getReminderStore = (event) => {
  if (event) {
    try {
      connectLambda(event);
    } catch (err) {
      console.warn('Failed to hydrate Netlify Blobs context for reminder dispatcher', err);
    }
  }
  if (!remindersStoreInstance) {
    remindersStoreInstance = adaptStore(getStore({ name: 'nuvodo-reminders' }));
  }
  return remindersStoreInstance;
};

const MAX_PER_RUN = 50;

exports.handler = async (event) => {
  const store = getReminderStore(event);
  try {
    const { blobs } = await store.list();
    if (!blobs.length) {
      return { statusCode: 200, body: 'No reminders stored.' };
    }

    const now = Date.now();
    const dueReminders = [];

    for (const blob of blobs) {
      if (dueReminders.length >= MAX_PER_RUN) break;
      try {
        const reminder = await store.getJSON(blob.key);
        if (!reminder) continue;
        if (reminder.sent) continue;
        const sendAt = new Date(reminder.sendAt || reminder.send_at);
        if (Number.isNaN(sendAt.getTime())) continue;
        if (sendAt.getTime() > now) continue;
        dueReminders.push({ key: blob.key, reminder });
      } catch (err) {
        console.error(`Failed to parse reminder ${blob.key}`, err);
      }
    }

    if (!dueReminders.length) {
      return { statusCode: 200, body: 'No reminders due.' };
    }

    for (const { key, reminder } of dueReminders) {
      try {
        await sendEmail({
          to: reminder.telegramChatId || reminder.email,
          subject: `Reminder: ${reminder.text}`,
          text: `You asked to be reminded about: ${reminder.text}\n\nScheduled for: ${reminder.sendAt || reminder.send_at}`,
          html: `<p>You asked to be reminded about:</p><p><strong>${reminder.text}</strong></p><p>Scheduled for: ${reminder.sendAt || reminder.send_at}</p>`,
          telegramBotToken: reminder.telegramBotToken,
          telegramChatId: reminder.telegramChatId
        });
        reminder.sent = true;
        reminder.sentAt = new Date().toISOString();
        await store.setJSON(key, reminder);
      } catch (err) {
        console.error(`Failed to send reminder ${key}`, err);
      }
    }

    return {
      statusCode: 200,
      body: `Processed ${dueReminders.length} reminder(s).`
    };
  } catch (err) {
    console.error('Reminder dispatcher error', err);
    return { statusCode: 500, body: 'Internal error.' };
  }
};
