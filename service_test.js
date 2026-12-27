// Black-box checks over two real HTTP sessions and a file-backed database.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { launch } = require('./service')
const L = require('./engine')
let origin,
  requests = 0
const headers = () => ({
  'Content-Type': 'application/json',
  'X-Faraday': 'bench-v1',
  Origin: origin,
})
function client() {
  let cookie = ''
  return async (method, route, body, status = 200, custom = {}) => {
    const res = await fetch(origin + route, {
      method,
      headers: { ...headers(), cookie, ...custom },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
    requests++
    const data = await res.json()
    if (status)
      assert.equal(
        res.status,
        status,
        route + ' received ' + res.status + ' ' + data.error,
      )
    if (res.headers.has('set-cookie')) {
      const set = res.headers.get('set-cookie')
      assert.match(set, /HttpOnly; SameSite=Strict/)
      cookie = set.split(';')[0]
    }
    if (res.status >= 400) assert(data.error)
    return { ...data, status: res.status }
  }
}
const saved = '/api/workspaces',
  check = '/api/check',
  book = '/api/book',
  session = '/api/session'
const make = (name, board = L.lesson(0)) => ({ name, board })
function fixed(b) {
  const goal = structuredClone(b)
  goal.parts = goal.goal
  return goal
}
async function run(folder) {
  const file = path.join(folder, 'test.sqlite')
  let now = Date.now()
  const start = async (port, limit = 450) => {
    const s = await launch({ file, port, clock: () => now, limit })
    origin = s.origin
    return s
  }
  let server = await start()
  try {
    const a = client(),
      b = client()
    await a('GET', book, undefined, 401)
    await a('POST', session, {}, 403, { Origin: 'https://unrelated.invalid' })
    await a('POST', session, {}, 403, { 'X-Faraday': 'other' })
    await a('POST', session, {}, 415, { 'Content-Type': 'text/plain' })
    await a('POST', session, '(', 400)
    await a('POST', session, ' '.repeat(33000), 413)
    await a('POST', session, '['.repeat(3000) + ']'.repeat(3000), 413)
    for (const p of [
      '/service.js',
      '/lab.sqlite',
      '/test.sqlite',
      '/assessment.js',
      '/.git/config',
    ])
      await a('GET', p, undefined, 404)
    await Promise.all([a('POST', session, {}), b('POST', session, {})])
    await a('POST', saved, make('Wrong session'), 409, {
      'X-Faraday-Profile': 'outdated',
    })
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
    const limited = await a('POST', check, { board: dense })
    assert.equal(limited.result.repair.tested, 60000)
    assert.equal(limited.result.repair.minimum, false)
    assert.equal(limited.result.repair.plans[0].steps.length, 3)
    const overload = L.design(
      [
        ['V1', 'A1', 'J6', 5],
        ['R1', 'B1', 'I6', 10],
        ['D1', 'C1', 'H6'],
        ['R2', 'A2', 'A3', 1000],
      ],
      6,
    )
    const flagged = await a('POST', check, { board: overload })
    assert.equal(flagged.result.warnings.length, 3)
    assert.equal(flagged.result.floating, 2)
    assert.equal(flagged.result.matched, null)
    const invalid = [
      (x) => x.parts.push({ id: 'V2', p: ['A2', 'B2'], v: 1 }),
      (x) => (x.parts[0].v = 50),
      (x) => (x.parts[0].p = ['B1', 'J12']),
      (x) => (x.parts[0].p[0] = 'G13'),
      (x) => (x.parts[0].id = 'V0'),
      (x) => (x.parts[1].id = 'C1'),
      (x) => (x.parts[1].v = -2),
      (x) => (x.parts[2].evil = true),
      (x) => (x.goal[1].v = 100),
      (x) => (x.goal[0].p = ['A2', 'B2']),
      (x) => (x.size = 31),
      (x) => (x.parts = Array(17).fill(x.parts[0])),
      (x) => (x.goal = {}),
      (x) => (x.parts[0].p[0] = null),
      (x) => (x.ok = true),
    ]
    for (const edit of invalid) {
      const board = L.lesson(0)
      edit(board)
      await a('POST', check, { board }, 422)
      await a('POST', saved, make('bad', board), 422)
    }
    await a('POST', saved, make('   '), 422)
    await a('POST', saved, make('x'.repeat(57)), 422)
    const forged = L.lesson(0)
    forged.goal = structuredClone(forged.parts)
    await a('POST', check, { board: forged, lesson: 0 }, 422)
    await a('POST', check, { board: fixed(L.lesson(0)), lesson: 1 }, 422)
    await a(
      'POST',
      check,
      { board: fixed(L.lesson(0)), lesson: 0, passed: true },
      422,
    )
    await a(
      'POST',
      check,
      { board: fixed(L.lesson(0)), lesson: 0, red: 'C90' },
      422,
    )
    assert.deepEqual((await a('GET', book)).progress, [])
    const created = await a('POST', saved, make('Lab pair'), 201)
    const url = saved + '/' + created.id
    assert.equal(created.spaces[0].link, null)
    assert.equal((await b('GET', book)).spaces.length, 0)
    await b('GET', url, undefined, 404)
    await b('DELETE', url, { revision: 1 }, 404)
    await b('PUT', url, { revision: 1, ...make('wrong') }, 404)
    await b('PUT', url + '/access', { revision: 1, public: true }, 404)
    const concurrent = await Promise.all(
      ['One', 'Two'].map((name) =>
        a('PUT', url, { revision: 1, ...make(name) }, 0),
      ),
    )
    assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409])
    const ownerCopy = await a('GET', url)
    assert.equal(ownerCopy.revision, 2)
    const published = await a('PUT', url + '/access', {
      revision: 2,
      public: true,
    })
    const shared = published.spaces[0].link
    const external = await b('GET', '/api/shared/' + shared)
    assert.deepEqual(Object.keys(external).sort(), ['board', 'name', 'status'])
    assert.equal(external.name, ownerCopy.name)
    await b('POST', check, { shared, board: forged }, 422)
    const solution = fixed(external.board)
    solution.parts = structuredClone(solution.parts)
    solution.parts[4].p[1] = 'A9'
    const success = await b('POST', check, { shared, board: solution })
    assert.equal(success.result.matched, true)
    await b('POST', check, { shared, board: solution })
    assert.equal((await a('GET', book)).spaces[0].solves, 1)
    const port = Number(new URL(origin).port)
    const results = []
    for (let lesson = 0; lesson < 5; lesson++) {
      const board = L.lesson(lesson)
      const broken = await a('POST', check, { lesson, board })
      assert.equal(broken.result.matched, false)
      if (lesson === 2) assert.equal(broken.result.amps, null)
      const wired = await a('POST', check, { lesson, board: fixed(board) })
      assert(!wired.result.task.success)
      const { red, black } = wired.result.task
      const wrong = await a('POST', check, {
        lesson,
        board: fixed(board),
        red: 'A3',
      })
      assert(!wrong.result.task.success)
      const verified = await a('POST', check, {
        lesson,
        board: fixed(board),
        red,
        black: black === 'V1−' ? '' : black,
      })
      assert(verified.result.task.success)
      results.push(verified.result.sample.volts)
      await a('POST', check, { lesson, board: fixed(board) })
    }
    assert(Math.abs(results[1] - 2.5) < 1e-9 && Math.abs(results[4]) < 1e-9)
    // Zero volts across a single net cannot prove the balanced bridge.
    const wrongZero = await a('POST', check, {
      lesson: 4,
      board: fixed(L.lesson(4)),
      red: 'B5',
      black: 'C5',
    })
    assert(!wrongZero.result.task.success)
    assert.equal(wrongZero.result.sample.volts, 0)
    await server.close()
    server = await start(port)
    const restored = await a('GET', book)
    assert.deepEqual(
      restored.progress.map((x) => x.measurement.volts),
      results,
    )
    assert.equal(restored.spaces[0].link, shared)
    assert.deepEqual((await b('GET', book)).progress, [])
    assert.deepEqual((await a('GET', url)).board, L.lesson(0))
    await b('GET', '/api/shared/' + shared)
    await a('PUT', url + '/access', { revision: 3, public: false })
    await b('GET', '/api/shared/' + shared, undefined, 404)
    await b('POST', check, { shared, board: solution }, 404)
    const again = await a('PUT', url + '/access', { revision: 4, public: true })
    const link = again.spaces[0].link
    assert.notEqual(link, shared)
    await a('PUT', url, { revision: 5, ...make('Revised', fixed(L.lesson(0))) })
    await b('GET', '/api/shared/' + link, undefined, 404)
    await a('PUT', url + '/access', { revision: 6, public: true }, 422)
    await a('DELETE', url, { revision: 5 }, 409)
    await a('DELETE', url, { revision: 6 })
    for (let i = 0; i < 40; i++) await b('POST', saved, make('Saved ' + i), 201)
    await b('POST', saved, make('Overflow'), 409)
    await b('DELETE', session, {})
    await b('GET', book, undefined, 401)
    assert.deepEqual((await b('POST', session, {})).spaces, [])
    now += 31 * 86400000
    await a('GET', book, undefined, 401)
    assert.deepEqual((await a('POST', session, {})).progress, [])
    await server.close()
    server = await start(port, 2)
    await a('GET', book)
    await a('GET', book)
    await a('GET', book, undefined, 429)
    now += 61000
    await a('GET', book)
    console.log({
      requests,
      measurements: results,
      concurrent: concurrent.map((x) => x.status),
      restart: true,
    })
  } finally {
    await server.close()
  }
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'faraday-test-'))
run(tmp).finally(() => fs.rmSync(tmp, { recursive: true, force: true }))
