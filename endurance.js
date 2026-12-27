// Optional wall-clock reliability run. Start CLI processes against an isolated
// database, rotate public links and compare two real HTTP sessions after restart.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { setTimeout: wait } = require('node:timers/promises')
const assert = require('node:assert/strict')
const L = require('./engine')

const minutes = Number(process.argv[2] ?? 1)
assert(minutes > 0 && minutes <= 360, 'Choose 0–360 minutes.')
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'faraday-endurance-'))
let child,
  origin,
  port = '0',
  requests = 0,
  restarts = 0
async function up() {
  child = spawn(process.execPath, ['service.js'], {
    cwd: __dirname,
    env: { ...process.env, FARADAY_PORT: port, FARADAY_DATA: folder },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const [line] = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => [Buffer.from('')]),
  ])
  origin = line.toString().trim()
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
  port = new URL(origin).port
}
async function down() {
  if (!child || child.exitCode !== null) return
  const done = once(child, 'exit')
  child.kill('SIGTERM')
  await done
}
function client() {
  let cookie = ''
  return async (url, method = 'GET', body, status = 200) => {
    const res = await fetch(origin + '/api/' + url, {
      method,
      headers: {
        Origin: origin,
        Cookie: cookie,
        'X-Faraday': 'bench-v1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    })
    requests++
    if (res.headers.has('set-cookie'))
      cookie = res.headers.get('set-cookie').split(';')[0]
    const data = await res.json()
    assert.equal(
      res.status,
      status,
      url.split('/')[0] + ' ' + res.status + ' ' + data.error,
    )
    return data
  }
}
async function run() {
  const start = Date.now(),
    end = start + minutes * 60000
  await up()
  const a = client(),
    b = client()
  await Promise.all([a('session', 'POST', {}), b('session', 'POST', {})])
  const space = await a(
    'workspaces',
    'POST',
    { name: 'Isolated lab', board: L.lesson(0) },
    201,
  )
  const key = 'workspaces/' + space.id
  let revision = 1,
    i = 0
  const durations = []
  do {
    const lesson = i % 5,
      board = L.lesson(lesson)
    const data = await a(key, 'PUT', {
      name: 'Exercise ' + lesson,
      board,
      revision: revision++,
    })
    assert(!data.spaces[0].link)
    const published = await a(key + '/access', 'PUT', {
      public: true,
      revision: revision++,
    })
    const shared = published.spaces[0].link
    const opened = await b('shared/' + shared)
    assert.deepEqual(opened.board, board)
    const solved = { ...board, parts: board.goal }
    const [check, record] = await Promise.all([
      a('check', 'POST', { board, lesson }),
      b('check', 'POST', { board: solved, shared }),
    ])
    assert.equal(record.result.matched, true)
    assert.equal(check.result.matched, false)
    assert.equal(check.result.repair.minimum, true)
    durations.push(check.ms)
    if (i % 6 === 0) {
      await down()
      await up()
      restarts++
    }
    const book = await a('book')
    assert.equal(book.spaces[0].solves, 1)
    assert.equal((await b('book')).spaces.length, 0)
    await a(key + '/access', 'PUT', { public: false, revision: revision++ })
    await b('shared/' + shared, 'GET', undefined, 404)
    i++
    console.log(
      JSON.stringify({
        cycle: i,
        requests,
        restarts,
        elapsedSeconds: Math.round((Date.now() - start) / 1000),
      }),
    )
    const left = end - Date.now()
    if (left > 0) await wait(Math.min(left, minutes > 10 ? 90000 : 10000))
  } while (Date.now() < end)
  await a(key, 'DELETE', { revision })
  assert.equal((await a('book')).spaces.length, 0)
  durations.sort((a, b) => a - b)
  console.log(
    JSON.stringify({
      complete: true,
      minutes,
      requests,
      restarts,
      cycles: i,
      checkP95ms: durations[Math.ceil(i * 0.95) - 1],
    }),
  )
}
run().finally(async () => {
  await down()
  fs.rmSync(folder, { recursive: true, force: true })
})
