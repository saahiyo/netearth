const filename = 'netearth-windows-x86_64.zip'

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== `/download/${filename}`) {
      return new Response(null, { status: 404 })
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } })
    }
    const head = request.method === 'HEAD'
    const zip = head ? await env.RELEASES.head(filename) : await env.RELEASES.get(filename)
    if (!zip) return new Response('Download unavailable', { status: 503 })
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
  },
}
