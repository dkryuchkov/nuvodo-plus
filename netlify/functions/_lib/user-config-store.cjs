const { promises: fs } = require('fs');
const path = require('path');
const { getStore } = require('@netlify/blobs');

const isLocalDev =
  process.env.NETLIFY_DEV === 'true' ||
  process.env.NETLIFY_LOCAL === 'true' ||
  process.env.NODE_ENV === 'development';

const baseDir = path.join(process.cwd(), '.netlify', 'data', 'users');

async function ensureDir() {
  await fs.mkdir(baseDir, { recursive: true });
}

async function readUserFromDisk(userId) {
  try {
    await ensureDir();
    const file = path.join(baseDir, `${userId}.json`);
    const raw = await fs.readFile(file, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) return null;
    console.error('readUserFromDisk error', err);
    return null;
  }
}

async function writeUserToDisk(record) {
  try {
    await ensureDir();
    const file = path.join(baseDir, `${record.userId}.json`);
    await fs.writeFile(file, JSON.stringify(record, null, 2), 'utf-8');
  } catch (err) {
    console.error('writeUserToDisk error', err);
  }
}

let blobsStoreInitialised = false;
let store = null;

function getBlobStore() {
  if (!blobsStoreInitialised) {
    blobsStoreInitialised = true;
    try {
      store = getStore({ name: 'user-configs' });
    } catch (err) {
      console.error('Failed to initialise Netlify Blobs store in user-config-store', err);
      store = null;
    }
  }
  return store;
}

async function readUserFromBlobs(userId) {
  const blobStore = getBlobStore();
  if (!blobStore) return null;
  try {
    const raw = await blobStore.get(userId);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    console.error('readUserFromBlobs error', err);
    return null;
  }
}

async function writeUserToBlobs(record) {
  const blobStore = getBlobStore();
  if (!blobStore) {
    console.warn('Blobs store not initialised; writeUserToBlobs is a no-op');
    return;
  }
  try {
    await blobStore.set(record.userId, JSON.stringify(record));
  } catch (err) {
    console.error('writeUserToBlobs error', err);
  }
}

const loadUserRecord = async (userId) => {
  if (!userId) return null;
  if (isLocalDev) {
    return readUserFromDisk(userId);
  }
  return readUserFromBlobs(userId);
};

const saveUserRecord = async (record) => {
  if (!record?.userId) return;
  if (isLocalDev) {
    await writeUserToDisk(record);
  } else {
    await writeUserToBlobs(record);
  }
};

module.exports = {
  isLocalDev,
  loadUserRecord,
  saveUserRecord
};
