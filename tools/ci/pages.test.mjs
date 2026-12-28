import assert from 'node:assert/strict'
import test from 'node:test'
import { onRequest } from '../../functions/download/[file].js'

const file = 'netearth-windows-x86_64.zip'
const url = `https://example.org/download/${file}`
const metadata = { size: 3, httpEtag: '"abc"' }

test('only the public ZIP can be read', async () => {
  assert.equal((await onRequest({ request: new Request(url + '.bak') })).status, 404)
  assert.equal((await onRequest({ request: new Request(url, { method: 'PUT' }) })).status, 405)
  const missing = await onRequest({ request: new Request(url), env: { RELEASES: { get: () => null } } })
  assert.equal(missing.status, 503)
})

test('GET streams the latest attachment and HEAD reads metadata only', async () => {
  const env = {
    RELEASES: {
      get(key) {
        assert.equal(key, file)
        return { ...metadata, body: new Response('zip').body }
      },
      head(key) {
        assert.equal(key, file)
        return metadata
      },
    },
  }
  for (const method of ['GET', 'HEAD']) {
    const response = await onRequest({ request: new Request(url, { method }), env })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Disposition'), `attachment; filename="${file}"`)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(response.headers.get('Content-Length'), '3')
    assert.equal(await response.text(), method === 'HEAD' ? '' : 'zip')
  }
})
