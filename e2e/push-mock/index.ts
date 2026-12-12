// OFFLINE TEST DOUBLE for a browser push service (E2E only; never deployed).
//   POST /push/<id>   accepts an encrypted web push → 201
//     <id> containing "gone" → 410 (subscription expired) · containing "fail" → 500
//   GET /_pushes → what was "delivered" (tests decrypt it) · DELETE /_pushes → reset
type Push = { id: string; authorization: string; encoding: string; ttl: string; urgency: string; body: string }
let pushes: Push[] = []

Deno.serve(async (req) => {
  const url = new URL(req.url)
  if (url.pathname === '/_pushes') {
    if (req.method === 'DELETE') pushes = []
    return Response.json(pushes)
  }
  const id = url.pathname.match(/^\/push\/([\w-]+)$/)?.[1]
  if (req.method !== 'POST' || !id) return new Response('not found', { status: 404 })
  if (id.includes('gone')) return new Response('gone', { status: 410 })
  if (id.includes('fail')) return new Response('error', { status: 500 })
  const bytes = new Uint8Array(await req.arrayBuffer())
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  pushes.push({
    id, authorization: req.headers.get('Authorization') ?? '', encoding: req.headers.get('Content-Encoding') ?? '',
    ttl: req.headers.get('TTL') ?? '', urgency: req.headers.get('Urgency') ?? '', body: btoa(bin),
  })
  return new Response(null, { status: 201 })
})
