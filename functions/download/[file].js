const filename = 'netearth-windows-x86_64.zip'
const unavailable = () => new Response('Download unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } })

export async function onRequest({ request, env }) {
  const path = new URL(request.url).pathname
  if (path !== `/download/${filename}` && path !== '/download/manifest.json') return new Response(null, { status: 404 })
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })

  const manifest = await env.RELEASES.get('current.json')
  if (!manifest) return unavailable()
  let build
  try { build = await manifest.json() } catch { return unavailable() }
  if (typeof build.version !== 'string' || !/^v\d+\.\d+\.\d+$|^main [a-f0-9]{7}$/.test(build.version)
    || !Number.isSafeInteger(build.size) || build.size < 1
    || !/^[a-f0-9]{64}$/.test(build.sha256)
    || !/^(netearth-windows-x86_64\.zip|builds\/[a-f0-9]{40}\.zip)$/.test(build.key)) return unavailable()

  const head = request.method === 'HEAD'
  if (path === '/download/manifest.json') {
    const body = JSON.stringify({ version: build.version, size: build.size, sha256: build.sha256 })
    return new Response(head ? null : body, {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': String(new TextEncoder().encode(body).length), 'X-Content-Type-Options': 'nosniff' },
    })
  }

  const zip = head ? await env.RELEASES.head(build.key) : await env.RELEASES.get(build.key)
  if (!zip || zip.size !== build.size) return unavailable()
  return new Response(head ? null : zip.body, {
    headers: {
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Type': 'application/zip',
      'Content-Length': String(zip.size),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ETag: zip.httpEtag,
    },
  })
}
