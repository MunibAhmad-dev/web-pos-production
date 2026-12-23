import cloudApi from './cloudClient';

// The desktop app's local ids are small, sequential SQLite autoincrement
// integers (unique only within one instance). Ids minted here must never
// land in that range, or a future desktop-generated row could silently
// overwrite a web-created one (the cloud dedupes by id, last-write-wins).
// Date.now()*1000 is already a 16-digit number — no small shop's local
// counter will ever reach it — plus a rolling sub-counter for same-tick calls.
let counter = 0;
export function nextId() {
  counter = (counter + 1) % 1000;
  return Date.now() * 1000 + counter;
}

const MAX_PUSH = 100; // the cloud refuses more changes than this in one go

/**
 * Pushes one or more sync events through the exact same endpoint (and shape)
 * the desktop app's cloud_sync_queue flush uses: POST /api/sync with
 * { items: [{ entity_type, operation, payload, local_id }] }.
 */
export async function pushEvents(items) {
  if (items.length <= MAX_PUSH) return (await cloudApi.post('/sync', { items })).data;
  // A long bill goes in parts. Once the first part is in, the rest is tried again a few times rather than given
  // up on; sending a part twice is harmless, because the cloud keeps the latest version of each record.
  const results = [];
  for (let from = 0; from < items.length; from += MAX_PUSH) {
    const part = items.slice(from, from + MAX_PUSH);
    for (let attempt = 1; ; attempt += 1) {
      try { results.push(...((await cloudApi.post('/sync', { items: part })).data?.results || [])); break; }
      catch (err) {
        if (from === 0 || attempt >= 4) throw err;
        await new Promise((done) => setTimeout(done, attempt * 800));
      }
    }
  }
  return { success: true, results };
}

export async function pushEntity(entityType, operation, payload) {
  return pushEvents([{ entity_type: entityType, operation, payload, local_id: payload.id }]);
}
