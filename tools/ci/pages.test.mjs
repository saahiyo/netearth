import assert from 'node:assert/strict'
import test from 'node:test'
import { onRequest } from '../../functions/download/[file].js'

const file = 'netearth-windows-x86_64.zip'
const url = `https://example.org/download/${file}`
const build = { version: 'v0.4.0', key: file, size: 3, sha256: 'a'.repeat(64) }
const object = { size: 3, httpEtag: '"abc"', body: new Response('zip').body }
const env = {
  RELEASES: {
    get(key) {
      if (key === 'current.json') return { json: async () => build }
      assert.equal(key, build.key)
      return object
    },
    head(key) {
      assert.equal(key, build.key)
      return object
    },
  },
}

const request = (path, method = 'GET', binding = env) => onRequest({ request: new Request(path, { method }), env: binding })

test('only the public ZIP and its metadata are accessible', async () => {
  assert.equal((await request(url + '.bak')).status, 404)
  assert.equal((await request('https://example.org/download/current.json')).status, 404)
  assert.equal((await request(url, 'PUT')).status, 405)
  assert.equal((await request(url, 'GET', { RELEASES: { get: async () => null } })).status, 503)
})

test('metadata never exposes an internal storage key', async () => {
  for (const method of ['GET', 'HEAD']) {
    const response = await request('https://example.org/download/manifest.json', method)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    const body = method === 'HEAD' ? '' : JSON.stringify({ version: build.version, size: build.size, sha256: build.sha256 })
    assert.equal(await response.text(), body)
  }
})

test('GET streams the selected ZIP; HEAD reads metadata only', async () => {
  for (const method of ['GET', 'HEAD']) {
    const response = await request(url, method)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('Content-Disposition'), `attachment; filename="${file}"`)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(response.headers.get('Content-Length'), '3')
    assert.equal(await response.text(), method === 'HEAD' ? '' : 'zip')
  }
})

test('a missing or mismatched release cannot be served', async () => {
  const wrong = { ...build, key: '../private.zip' }
  const broken = { RELEASES: { get: async () => ({ json: async () => wrong }) } }
  assert.equal((await request(url, 'GET', broken)).status, 503)
  const mismatch = { RELEASES: { get: async (key) => key === 'current.json' ? { json: async () => build } : { ...object, size: 4 } } }
  assert.equal((await request(url, 'GET', mismatch)).status, 503)
})
