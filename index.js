/** Host half of the Bambu print workbench: owner-only exact Fetch routes under /api/bambu-print. */
import {
  AI3D_ROOT,
  HttpError,
  getFile,
  getImage,
  getJobDetail,
  getJobs,
  getPrinterStatus,
  getSolidWorksDocStatus,
  runAction,
} from './lib/data.js'

export const inject = ['connection']

const BASE = '/api/bambu-print'

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

function errorResponse(error) {
  const status = error instanceof HttpError ? error.status : 500
  const message = error instanceof Error ? error.message : String(error)
  return json({ ok: false, error: message }, status)
}

function query(request, name) {
  return new URL(request.url).searchParams.get(name)
}

function requireQuery(request, name) {
  const value = query(request, name)
  if (!value) throw new HttpError(400, `${name} is required`)
  return value
}

function bytesResponse(bytes, contentType, filename, download = false) {
  const headers = {
    'content-type': contentType,
    'content-length': String(bytes.length),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  }
  if (download && filename) {
    const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
    headers['content-disposition'] = `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
  }
  return new Response(bytes, { status: 200, headers })
}

async function body(request) {
  try {
    return await request.json()
  } catch {
    throw new HttpError(400, 'invalid JSON body')
  }
}

function guard(handler) {
  return async (request) => {
    try {
      return await handler(request)
    } catch (error) {
      return errorResponse(error)
    }
  }
}

export function apply(ctx) {
  const routes = [
    {
      path: `${BASE}/jobs`,
      methods: ['GET'],
      fetch: guard(async () => json({ ok: true, root: AI3D_ROOT, jobs: await getJobs(), now: new Date().toISOString() })),
    },
    {
      path: `${BASE}/job`,
      methods: ['GET'],
      fetch: guard(async (request) => {
        const id = requireQuery(request, 'id')
        const detail = await getJobDetail(id)
        return json({ ok: true, ...detail })
      }),
    },
    {
      path: `${BASE}/printer`,
      methods: ['GET'],
      fetch: guard(async () => json({ ok: true, ...(await getPrinterStatus()) })),
    },
    {
      path: `${BASE}/sw-status`,
      methods: ['GET'],
      fetch: guard(async (request) => {
        const id = requireQuery(request, 'id')
        return json({ ok: true, ...(await getSolidWorksDocStatus(id)) })
      }),
    },
    {
      path: `${BASE}/image`,
      methods: ['GET'],
      fetch: guard(async (request) => {
        const id = requireQuery(request, 'job')
        const rel = requireQuery(request, 'path')
        const result = await getImage(id, rel)
        return bytesResponse(result.bytes, result.contentType, result.name, false)
      }),
    },
    {
      path: `${BASE}/file`,
      methods: ['GET'],
      fetch: guard(async (request) => {
        const id = requireQuery(request, 'job')
        const rel = requireQuery(request, 'path')
        const result = await getFile(id, rel)
        return bytesResponse(result.bytes, result.contentType, result.name, true)
      }),
    },
    {
      path: `${BASE}/action`,
      methods: ['POST'],
      fetch: guard(async (request) => {
        const input = await body(request)
        const result = await runAction(input)
        return json(result, 200)
      }),
    },
  ]

  for (const route of routes) {
    ctx.connection.fetch.register({
      path: route.path,
      methods: route.methods,
      requestBody: 'buffered',
      fetch: route.fetch,
    })
  }
}
