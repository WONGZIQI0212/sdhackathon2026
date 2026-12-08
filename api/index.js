/* Vercel serverless entry for QuietSense.
 * Static assets come from frontend/public (vercel.json outputDirectory).
 * /api/* requests go through the same service.mjs api() used by the local
 * server. State is in-memory per warm instance (non-durable on serverless);
 * the local launcher and the worker bundle remain the durable deployments.
 */
const handlers = {};

export default async function handler(request, response) {
  if (!handlers.api) {
    // Dynamic import: service.mjs is ESM and this handler may run as CJS.
    const mod = await import('../backend/lib/service.mjs');
    handlers.api = mod.api;
    handlers.emptyProject = mod.emptyProject;
    handlers.storage = makeStorage();
  }
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  const method = request.method;
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString('utf8');

  const headers = { 'content-type': 'application/json' };
  if (request.headers.accept) headers.accept = request.headers.accept;

  const inner = new Request(url, {
    method,
    headers,
    ...(method === 'GET' || method === 'HEAD' ? {} : { body: body || '{}' }),
  });

  let result;
  try {
    result = await handlers.api(inner, handlers.storage());
  } catch (error) {
    result = new Response(JSON.stringify({ error: error.message || 'Request failed.' }), { status: 500, headers: { 'content-type': 'application/json' } });
  }

  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Cache-Control', 'no-store');
  response.status(result.status);
  response.setHeader('Content-Type', result.headers.get('content-type') || 'application/json');
  if (result.body) {
    for await (const chunk of result.body) response.write(chunk);
  }
  response.end();
}

let store = null;
function makeStorage() {
  return () => {
    if (!store) store = { project: handlers.emptyProject(), kind: 'serverless memory (non-durable)' };
    return {
      kind: store.kind,
      async read() { return structuredClone(store.project); },
      async write(project, previousRevision) {
        if (previousRevision !== undefined && store.project.revision !== previousRevision) {
          const error = new Error('Study was changed by another request. Reload and retry.');
          error.status = 409;
          throw error;
        }
        store.project = structuredClone(project);
        return structuredClone(store.project);
      },
    };
  };
}
