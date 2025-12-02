// Thin wrapper around the Netlify Blobs SDK that also
// provides an in‑memory fallback for local environments
// where the SDK or platform context is not available.

let sdkGetStore = null;
let sdkConnectLambda = null;

try {
  // Prefer the real Netlify Blobs SDK when present.
  // This works in Netlify production and `netlify dev`.
  // eslint-disable-next-line import/no-extraneous-dependencies, global-require
  const blobs = require('@netlify/blobs');
  sdkGetStore = blobs.getStore;
  sdkConnectLambda = blobs.connectLambda;
} catch {
  // If the SDK is not available, we fall back to an in‑memory store.
}

// Simple in‑memory store implementation, keyed per store name.
// This keeps sessions and users available across lambda invocations
// within the same dev process.
const inMemoryStores = new Map();

const getInMemoryStore = (name) => {
  if (inMemoryStores.has(name)) {
    return inMemoryStores.get(name);
  }

  const data = new Map();

  const store = {
    name,
    list: async () => ({
      blobs: Array.from(data.entries()).map(([key, value]) => ({
        key,
        size: Buffer.byteLength(JSON.stringify(value), 'utf8')
      }))
    }),
    getJSON: async (key) => {
      if (!data.has(key)) return null;
      return data.get(key);
    },
    setJSON: async (key, value) => {
      data.set(key, value);
    },
    delete: async (key) => {
      data.delete(key);
    }
  };

  inMemoryStores.set(name, store);
  return store;
};

const getStore = ({ name }) => {
  if (sdkGetStore) {
    try {
      return sdkGetStore({ name });
    } catch (err) {
      // If the SDK is present but not configured (e.g. when not running
      // under Netlify or `netlify dev`), fall back to in‑memory storage.
      // This avoids hard failures in local scripts/tests.
      // eslint-disable-next-line no-console
      console.warn(
        `Falling back to in‑memory Netlify Blobs store for "${name}":`,
        err && err.message ? err.message : err
      );
      return getInMemoryStore(name);
    }
  }
  return getInMemoryStore(name);
};

const connectLambda = (event) => {
  if (sdkConnectLambda) {
    return sdkConnectLambda(event);
  }
  // In in‑memory mode there is no platform context to hydrate.
  return null;
};

// Normalises a store instance so auth.cjs can always call
// usersStore.getJSON / sessionsStore.getJSON regardless of whether
// it's a real Netlify store or an in‑memory fallback.
const adaptStore = (store) => {
  if (!store) return store;

  if (typeof store.getJSON !== 'function' && typeof store.get === 'function') {
    // Attach a thin getJSON helper on top of the SDK's `get`.
    store.getJSON = async (key) => store.get(key, { type: 'json' });
  }

  return store;
};

module.exports = {
  getStore,
  connectLambda,
  adaptStore
};
