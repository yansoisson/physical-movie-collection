import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { ZodError } from 'zod';
import owner from './owner.json' with { type: 'json' };
import { authenticate, session, guestApi, adminApi, allRequests } from './access.mjs';
import { collectionApi } from './collection.mjs';
import { Problem, check } from './history.mjs';
import { warmup } from './warmup.mjs';

const app = initializeApp();
const db = getFirestore(app);

export const shelf = onRequest(
  {
    region: 'europe-west1',
    serviceAccount: 'movies-shelf@physical-movies.iam.gserviceaccount.com',
    minInstances: 0,
    maxInstances: 3,
    memory: '256MiB',
    cpu: 0.5,
    concurrency: 1,
    timeoutSeconds: 60,
    invoker: 'public',
  },
  async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    try {
      const token = /^Bearer ([\w.-]+)$/.exec(req.get('Authorization') ?? '')?.[1];
      if (
        req.method === 'POST' &&
        (req.path === '/internal/hourly' || req.path === '/internal/warm')
      ) {
        await warmup(app, db, req.path, token);
        res.status(204).end();
        return;
      }
      const actor = await authenticate(db, getAuth(), owner.uid, token);
      const verb = req.method;
      const match = /^\/api\/([A-Za-z0-9_/-]+)$/.exec(req.path);
      check(match, 404, 'not_found');
      const path = match[1];
      let result;
      if (path.startsWith('v1/')) {
        check(actor.role === 'owner' || actor.role === 'api', 403, 'owner_required');
        result =
          path === 'v1/requests' && verb === 'GET'
            ? await allRequests(db)
            : await collectionApi(db, actor.role, verb, path.slice(3), req.body);
      } else if (path === 'session' && verb === 'POST' && actor.role !== 'api') {
        result = await session(db, actor, req.body);
      } else if (actor.role === 'visitor' && path.startsWith('guest')) {
        result = await guestApi(db, actor, verb, path);
      } else {
        check(actor.role === 'owner', 403, 'owner_required');
        result = await adminApi(db, actor, verb, path, req.body);
      }
      res.json(result);
    } catch (error) {
      if (error instanceof ZodError) {
        res
          .status(400)
          .json({ error: 'invalid_fields', fields: error.issues.map((i) => i.path.join('.')) });
      } else if (error instanceof Problem) res.status(error.status).json({ error: error.message });
      else {
        console.error(
          'Shelf operation failed',
          process.env.FUNCTIONS_EMULATOR ? error.stack : (error.code ?? error.name),
        );
        res.status(500).json({ error: 'internal' });
      }
    }
  },
);
