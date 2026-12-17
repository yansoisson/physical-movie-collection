import { createHash, randomInt } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { check } from './history.mjs';

const google = new OAuth2Client();
const hourMs = 3600000;

// The scheduler's own hit covers minute zero. Independent offsets of up to
// one minute keep adjacent slots 10–14 minutes apart, including hour boundaries.
export function warmSlots(now, offset = () => randomInt(-60, 61)) {
  const hour = Math.floor(now / hourMs) * hourMs;
  return [12, 24, 36, 48]
    .map((minute) => ({
      // Stable across retries even if the random delay changes.
      id: createHash('sha256')
        .update(hour + '-' + minute)
        .digest('hex'),
      time: hour + (minute * 60 + offset()) * 1000,
    }))
    .filter((slot) => slot.time > now);
}

async function enqueue(app, queue, url, email) {
  const slots = warmSlots(Date.now());
  if (!slots.length) return;
  const { access_token } = await app.options.credential.getAccessToken();
  await Promise.all(
    slots.map(async ({ id, time }) => {
      const response = await fetch('https://cloudtasks.googleapis.com/v2/' + queue + '/tasks', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          task: {
            name: queue + '/tasks/' + id,
            scheduleTime: new Date(time).toISOString(),
            dispatchDeadline: '30s',
            httpRequest: {
              httpMethod: 'POST',
              url,
              oidcToken: { serviceAccountEmail: email, audience: url },
            },
          },
        }),
      });
      // 409 means this slot was queued (or already delivered) on an earlier run.
      if (!response.ok && response.status !== 409) {
        console.error('Timer could not enqueue a warm-up', response.status);
        check(false, 503, 'timer_failed');
      }
    }),
  );
}

let connected = false;

export async function warmup(app, db, path, token) {
  const project = app.options.projectId ?? process.env.GCLOUD_PROJECT;
  const base = 'https://europe-west1-' + project + '.cloudfunctions.net/shelf';
  const email = 'shelf-timer@' + project + '.iam.gserviceaccount.com';
  check(token && project && !process.env.FUNCTIONS_EMULATOR, 401, 'unauthorized');
  const ticket = await google
    .verifyIdToken({ idToken: token, audience: base + path })
    .catch(() => null);
  const claims = ticket?.getPayload();
  check(claims?.email_verified === true && claims.email === email, 403, 'timer_required');

  if (path === '/internal/hourly') {
    const queue = 'projects/' + project + '/locations/europe-west1/queues/shelf-warm';
    await enqueue(app, queue, base + '/internal/warm', email);
  }
  // Pay the lazy Firestore client startup cost once per process. Never read
  // the collection itself or update the journal during warm-up.
  if (!connected) {
    await db.doc('journal/head').get();
    connected = true;
  }
}
