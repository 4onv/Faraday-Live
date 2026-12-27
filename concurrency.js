// A fixed, bounded local workload. An in-memory SQLite service on an OS-selected
// loopback port keeps this test completely separate from any user's lab book.
const assert = require('node:assert/strict')
const { launch } = require('./service')
const L = require('./engine')
const dense = L.design(
  [
    ['V1', 'A1', 'J30', 5],
    ...Array.from({ length: 15 }, (_, i) => [
      'R' + (i + 1),
      'B' + (i + 1),
      'G' + (i + 1),
      1000,
    ]),
  ],
  30,
)
dense.goal = structuredClone(dense.parts)
dense.parts[2].p[0] = 'C1'
dense.parts[3].p[0] = 'H30'
dense.parts[4].p[1] = 'I30'

async function run() {
  const local = await launch({ file: ':memory:' })
  try {
    const client = async () => {
      const headers = {
        Origin: local.origin,
        'X-Faraday': 'bench-v1',
        'Content-Type': 'application/json',
      }
      const response = await fetch(local.origin + '/api/session', {
        method: 'POST',
        headers,
        body: '{}',
      })
      assert.equal(response.status, 200)
      headers.Cookie = response.headers.get('set-cookie').split(';')[0]
      headers['X-Faraday-Profile'] = (await response.json()).profile
      return async (route, body) => {
        const start = performance.now()
        const res = await fetch(local.origin + '/api/' + route, {
          method: body ? 'POST' : 'GET',
          headers,
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(15000),
        })
        const json = await res.json()
        return {
          json,
          status: res.status,
          ms: Math.round(performance.now() - start),
        }
      }
    }
    const profiles = await Promise.all([client(), client()])
    const reads = []
    async function check(i) {
      const req = profiles[i % 2]
      const result = await req('check', { board: dense })
      assert([200, 503].includes(result.status))
      if (result.status === 503) {
        assert.match(result.json.error, /busy/)
        return false
      }
      const { repair } = result.json.result
      assert.equal(repair.tested, 60000)
      assert.equal(repair.minimum, false)
      return true
    }
    const batch = Array.from({ length: 12 }, (_, i) => check(i))
    for (const profile of profiles) {
      const response = await profile('book')
      assert.equal(response.status, 200)
      assert.deepEqual(response.json.spaces, [])
      reads.push(response.ms)
    }
    const done = await Promise.all(batch)
    const completed = done.filter(Boolean).length
    assert(completed >= 2)
    const recovery = await profiles[1]('check', { board: L.lesson(0) })
    assert.equal(recovery.status, 200)
    assert.equal(recovery.json.result.repair.tested, 276)
    console.log({
      completed,
      busy: done.length - completed,
      readMs: reads,
      recoveryMs: recovery.ms,
    })
  } finally {
    await local.close()
  }
}
run()
