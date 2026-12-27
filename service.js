// One loopback-only service. SQLite writes run in the main thread, bounded DC
// and graph searches run off-thread. No files are served by path traversal.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { randomBytes, createHash } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
const { Worker } = require('node:worker_threads')

const seconds = 30 * 24 * 60 * 60
const code = () => randomBytes(18).toString('base64url')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const validId = (x) => typeof x === 'string' && /^[A-Za-z0-9_-]{24}$/.test(x)
class Rejected extends Error {
  constructor(status, reason) {
    super(reason)
    this.status = status
  }
}
function expect(condition, status, reason) {
  if (!condition) throw new Rejected(status, reason)
}
function shape(body, required) {
  expect(
    body &&
      typeof body === 'object' &&
      !Array.isArray(body) &&
      Object.keys(body).length === required.length &&
      required.every((k) => Object.hasOwn(body, k)),
    400,
    'Unexpected or missing request fields.',
  )
}
function workspaceName(name) {
  expect(
    typeof name === 'string' &&
      name.trim() &&
      name.length <= 56 &&
      !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(name),
    422,
    'Name the circuit in 1–56 printable characters.',
  )
  return name.trim()
}

// Two CPU slots and a finite wait queue. A timed-out worker is replaced.
function computePool() {
  const waiting = [],
    idle = new Set(),
    all = new Set()
  let closing = false
  function dispatch() {
    while (!closing && waiting.length && idle.size) {
      const w = idle.values().next().value
      idle.delete(w)
      const job = waiting.shift()
      w.active = job
      job.timer = setTimeout(() => w.terminate(), 4000)
      w.postMessage(job.data)
    }
  }
  function add() {
    const w = new Worker(path.join(__dirname, 'assessment.js'))
    all.add(w)
    w.on('message', ({ result, error }) => {
      const job = w.active
      w.active = null
      clearTimeout(job.timer)
      if (error) job.reject(new Rejected(422, error))
      else job.resolve(result)
      idle.add(w)
      dispatch()
    })
    w.on('error', () => {}) // exit handles the active request
    w.on('exit', () => {
      idle.delete(w)
      all.delete(w)
      if (w.active) {
        clearTimeout(w.active.timer)
        w.active.reject(
          new Rejected(503, 'Check interrupted. Try a smaller circuit.'),
        )
      }
      if (!closing) add()
    })
    idle.add(w)
    dispatch()
  }
  add()
  add()
  return {
    run(data) {
      expect(
        !closing && waiting.length < 8,
        503,
        'The instruments are busy. Retry in a moment.',
      )
      return new Promise((resolve, reject) => {
        waiting.push({ data, resolve, reject })
        dispatch()
      })
    },
    async close() {
      closing = true
      for (const job of waiting) job.reject(new Rejected(503, 'Lab closing.'))
      await Promise.all([...all].map((w) => w.terminate()))
    },
  }
}

function database(file) {
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=3000;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS sessions(owner TEXT PRIMARY KEY, expires INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS spaces(
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES sessions ON DELETE CASCADE,
      name TEXT NOT NULL, board TEXT NOT NULL, revision INTEGER NOT NULL,
      updated INTEGER NOT NULL, link TEXT UNIQUE
    ) STRICT;
    CREATE INDEX IF NOT EXISTS byOwner ON spaces(owner,updated);
    CREATE TABLE IF NOT EXISTS progress(
      owner TEXT NOT NULL REFERENCES sessions ON DELETE CASCADE,
      lesson INTEGER NOT NULL, wired INTEGER NOT NULL, measurement TEXT,
      PRIMARY KEY(owner,lesson)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS finishes(
      link TEXT NOT NULL REFERENCES spaces(link) ON UPDATE CASCADE ON DELETE CASCADE,
      owner TEXT NOT NULL REFERENCES sessions ON DELETE CASCADE,
      PRIMARY KEY(link,owner)
    ) STRICT;
  `)
  return db
}

function staticFiles() {
  const files = new Map()
  for (const name of [
    'index.html',
    'bench.css',
    'bench.js',
    'engine.js',
    'Faraday-Live.png',
    'book.js',
    'book.css',
    'classic.html',
    'app.js',
    'style.css',
    'circuit.js',
  ]) {
    let data = fs.readFileSync(path.join(__dirname, name))
    if (name === 'index.html')
      data = Buffer.from(
        data
          .toString()
          .replace('</head>', '<link rel="stylesheet" href="book.css"></head>')
          .replace('</body>', '<script src="book.js"></script></body>'),
      )
    const type = {
      js: 'text/javascript',
      html: 'text/html',
      css: 'text/css',
      png: 'image/png',
    }[name.split('.').at(-1)]
    files.set('/' + name, {
      data,
      type: type === 'image/png' ? type : type + '; charset=utf-8',
    })
  }
  files.set('/', files.get('/index.html'))
  return files
}
async function payload(req) {
  expect(
    /^application\/json(?:;\s*charset=utf-8)?$/i.test(
      req.headers['content-type'] || '',
    ),
    415,
    'Send JSON.',
  )
  expect(
    !req.headers['content-encoding'],
    415,
    'Encoded requests are unsupported.',
  )
  const length = Number(req.headers['content-length'])
  expect(
    Number.isInteger(length) && length >= 0,
    411,
    'A content length is required.',
  )
  expect(length <= 32768, 413, 'Maximum request size is 32 KiB.')
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  let value
  try {
    value = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)),
    )
  } catch {
    throw new Rejected(400, 'Invalid JSON.')
  }
  // Bound clone complexity before a body reaches the CPU worker.
  let count = 0
  function visit(x, depth) {
    expect(
      ++count <= 1024 && depth <= 8,
      413,
      'Request has too many entries or nested levels.',
    )
    if (x && typeof x === 'object')
      for (const v of Object.values(x)) visit(v, depth + 1)
  }
  visit(value, 0)
  return value
}

function launch({ file, port = 0, clock = Date.now, limit = 120 } = {}) {
  const assets = staticFiles()
  const db = database(file)
  const pool = computePool()
  const query = (sql) => db.prepare(sql)
  const transaction = (fn) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = fn()
      db.exec('COMMIT')
      return value
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  let origin, host, cookie
  const rates = new Map()
  function charge(key, max) {
    const now = clock()
    const bucket = rates.get(key)
    if (!bucket || bucket.until <= now)
      rates.set(key, { until: now + 60000, n: 1 })
    else expect(++bucket.n <= max, 429, 'Too many requests. Wait one minute.')
  }
  function reap() {
    query('DELETE FROM sessions WHERE expires<=?').run(clock())
    for (const [k, v] of rates) if (v.until <= clock()) rates.delete(k)
  }
  reap()
  const cleanup = setInterval(reap, 60000)
  cleanup.unref()
  function active(owner) {
    return query(
      'SELECT expires FROM sessions WHERE owner=? AND expires>?',
    ).get(owner, clock())
  }
  function requireSession(owner) {
    const row = active(owner)
    expect(
      row,
      401,
      'Session expired. Export your circuit and reload the bench.',
    )
    return row
  }
  function privateRow(id, owner, revision) {
    const row = query('SELECT * FROM spaces WHERE id=? AND owner=?').get(
      id,
      owner,
    )
    expect(row, 404, 'Private workspace unavailable.')
    if (revision !== undefined)
      expect(
        revision === row.revision,
        409,
        'This save changed in another tab. Refresh the lab book and review the new revision.',
      )
    return row
  }
  function sharedRow(link) {
    const row = query(
      'SELECT id,name,board,revision FROM spaces JOIN sessions USING(owner) WHERE link=? AND expires>?',
    ).get(link, clock())
    expect(row, 404, 'This challenge is private or no longer available.')
    return row
  }
  function progress(owner) {
    return query(
      'SELECT lesson,wired,measurement FROM progress WHERE owner=? ORDER BY lesson',
    )
      .all(owner)
      .map((x) => ({ ...x, measurement: JSON.parse(x.measurement) }))
  }
  function book(owner) {
    const { expires } = requireSession(owner)
    const spaces = query(`SELECT id,name,revision,updated,link,
        (SELECT COUNT(*) FROM finishes WHERE finishes.link=spaces.link) AS solves
        FROM spaces WHERE owner=? ORDER BY updated DESC,id`).all(owner)
    // Non-secret tag for detecting stale tabs. Cookie authentication is still
    // mandatory and this value alone never grants access.
    return {
      profile: digest('profile:' + owner).slice(0, 24),
      expires,
      spaces,
      progress: progress(owner),
    }
  }
  async function api(req, res) {
    expect(
      req.headers['x-faraday'] === 'bench-v1' &&
        (!req.headers.origin || req.headers.origin === origin) &&
        (!req.headers['sec-fetch-site'] ||
          req.headers['sec-fetch-site'] === 'same-origin'),
      403,
      'Use this bench origin.',
    )
    const method = req.method
    expect(
      method === 'GET' || req.headers.origin === origin,
      403,
      'Origin required.',
    )
    const token = (req.headers.cookie || '')
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookie + '='))
      ?.slice(cookie.length + 1)
    let owner = token && /^[a-f0-9]{64}$/.test(token) ? digest(token) : ''
    const route = req.url
    charge('global', 600)
    const body = method === 'GET' ? undefined : await payload(req)
    if (method === 'POST' && route === '/api/session') {
      shape(body, [])
      if (!active(owner)) {
        charge('new', 30)
        const secret = randomBytes(32).toString('hex')
        owner = digest(secret)
        transaction(() => {
          reap()
          expect(
            query('SELECT COUNT(*) n FROM sessions').get().n < 128,
            429,
            'Local session capacity reached.',
          )
          query('INSERT INTO sessions VALUES(?,?)').run(
            owner,
            clock() + seconds * 1000,
          )
        })
        res.setHeader(
          'Set-Cookie',
          cookie +
            '=' +
            secret +
            '; Max-Age=' +
            seconds +
            '; Path=/api; HttpOnly; SameSite=Strict',
        )
      }
      return book(owner)
    }
    requireSession(owner)
    const profile = req.headers['x-faraday-profile']
    if (profile !== undefined)
      expect(
        profile === digest('profile:' + owner).slice(0, 24),
        409,
        'Profile changed in another tab. Export your board before reloading.',
      )
    charge(owner, limit)
    if (route === '/api/session' && method === 'DELETE') {
      shape(body, [])
      query('DELETE FROM sessions WHERE owner=?').run(owner)
      res.setHeader(
        'Set-Cookie',
        cookie + '=; Max-Age=0; Path=/api; HttpOnly; SameSite=Strict',
      )
      return { deleted: true }
    }
    if (route === '/api/book' && method === 'GET') return book(owner)
    if (route === '/api/reproduce' && method === 'POST') {
      const study = await pool.run({ action: 'reproduce', input: body })
      requireSession(owner)
      return study
    }
    if (route === '/api/check' && method === 'POST') {
      expect(body && typeof body === 'object', 400, 'Submit a board.')
      const link = body.shared
      expect(
        link === undefined || validId(link),
        400,
        'Invalid challenge number.',
      )
      const shared = link ? JSON.parse(sharedRow(link).board) : null
      const t = performance.now()
      const result = await pool.run({ action: 'check', input: body, shared })
      const ms = performance.now() - t
      return transaction(() => {
        requireSession(owner)
        if (link) sharedRow(link) // fail closed if revoked during the search
        if (result.matched && !result.error) {
          if (body.lesson !== undefined) {
            const reading = result.task.success
              ? JSON.stringify({
                  ...result.sample,
                  at: clock(),
                  record: result.experiment.record,
                })
              : null
            query(`INSERT INTO progress VALUES(?,?,?,?)
              ON CONFLICT(owner,lesson) DO UPDATE SET measurement=COALESCE(excluded.measurement,measurement)`).run(
              owner,
              body.lesson,
              clock(),
              reading,
            )
          }
          if (link)
            query('INSERT OR IGNORE INTO finishes VALUES(?,?)').run(link, owner)
        }
        return { result, progress: progress(owner), ms, at: clock() }
      })
    }
    const sharedMatch = route.match(/^\/api\/shared\/([A-Za-z0-9_-]{24})$/)
    if (sharedMatch && method === 'GET') {
      const { name, board } = sharedRow(sharedMatch[1])
      return { name, board: JSON.parse(board) }
    }
    if (route === '/api/workspaces' && method === 'POST') {
      shape(body, ['name', 'board'])
      const name = workspaceName(body.name)
      const board = await pool.run({ action: 'save', input: body.board })
      return transaction(() => {
        requireSession(owner)
        expect(
          query('SELECT COUNT(*) n FROM spaces WHERE owner=?').get(owner).n <
            40,
          409,
          'Keep up to 40 saves. Export and delete an old circuit first.',
        )
        const id = code()
        query('INSERT INTO spaces VALUES(?,?,?,?,1,?,NULL)').run(
          id,
          owner,
          name,
          JSON.stringify(board),
          clock(),
        )
        return { id, ...book(owner) }
      })
    }
    const match = route.match(
      /^\/api\/workspaces\/([A-Za-z0-9_-]{24})(\/access)?$/,
    )
    if (match) {
      const id = match[1],
        access = !!match[2]
      if (!access && method === 'GET') {
        const { name, board, revision, link } = privateRow(id, owner)
        return { id, name, board: JSON.parse(board), revision, link }
      }
      if (method === 'PUT' || (!access && method === 'DELETE')) {
        shape(
          body,
          method === 'DELETE'
            ? ['revision']
            : access
              ? ['revision', 'public']
              : ['revision', 'name', 'board'],
        )
        const previous = privateRow(id, owner, body.revision)
        let value, name
        if (access) {
          expect(
            typeof body.public === 'boolean',
            422,
            'Specify a public or private challenge.',
          )
          expect(
            body.public !== Boolean(previous.link),
            409,
            'Access already set. Refresh the book.',
          )
          if (body.public)
            await pool.run({
              action: 'publish',
              input: JSON.parse(previous.board),
            })
        } else if (method === 'PUT') {
          name = workspaceName(body.name)
          value = await pool.run({ action: 'save', input: body.board })
        }
        return transaction(() => {
          requireSession(owner)
          const row = privateRow(id, owner, body.revision)
          if (row.link) query('DELETE FROM finishes WHERE link=?').run(row.link)
          if (method === 'DELETE')
            query('DELETE FROM spaces WHERE id=? AND owner=?').run(id, owner)
          else
            query(
              'UPDATE spaces SET name=?,board=?,revision=revision+1,updated=?,link=? WHERE owner=? AND id=?',
            ).run(
              name ?? row.name,
              value ? JSON.stringify(value) : row.board,
              clock(),
              access && body.public ? code() : null,
              owner,
              id,
            )
          return { id, ...book(owner) }
        })
      }
    }
    throw new Rejected(404, 'No such operation.')
  }
  const server = http.createServer(
    {
      requestTimeout: 10000,
      headersTimeout: 5000,
      connectionsCheckingInterval: 2000,
      maxHeaderSize: 8192,
    },
    async (req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; script-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      )
      const json = (status, obj) => {
        res.writeHead(status, {
          'Content-Type': 'application/json; charset=utf-8',
        })
        res.end(JSON.stringify(obj))
      }
      try {
        expect(req.headers.host === host, 403, 'Use the printed loopback URL.')
        if (req.url.startsWith('/api/')) {
          const data = await api(req, res)
          return json(
            req.method === 'POST' && req.url === '/api/workspaces' ? 201 : 200,
            data,
          )
        }
        const asset = assets.get(req.url)
        expect(
          asset && ['GET', 'HEAD'].includes(req.method),
          404,
          'Unknown resource.',
        )
        res.writeHead(200, { 'Content-Type': asset.type })
        res.end(req.method === 'HEAD' ? undefined : asset.data)
      } catch (e) {
        if (e.status === 429) res.setHeader('Retry-After', '60')
        json(e instanceof Rejected ? e.status : 500, {
          error:
            e instanceof Rejected
              ? e.message
              : 'Unable to complete the request.',
        })
      }
    },
  )
  server.maxConnections = 48
  server.setTimeout(12000, (s) => s.destroy())
  return new Promise((resolve, reject) => {
    server.once('error', async (err) => {
      clearInterval(cleanup)
      await pool.close()
      db.close()
      reject(err)
    })
    server.listen(port, '127.0.0.1', () => {
      host = '127.0.0.1:' + server.address().port
      origin = 'http://' + host
      cookie = 'faraday_' + server.address().port
      resolve({
        origin,
        async close() {
          clearInterval(cleanup)
          await new Promise((done) => {
            server.close(done)
            server.closeAllConnections()
          })
          await pool.close()
          db.close()
        },
      })
    })
  })
}
module.exports = { launch }
if (require.main === module) {
  process.umask(0o077)
  const folder =
    process.env.FARADAY_DATA || path.join(os.homedir(), '.faraday-live')
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  launch({
    file: path.join(folder, 'lab.sqlite'),
    port: Number(process.env.FARADAY_PORT || 4173),
  })
    .then((lab) => {
      console.log(lab.origin)
      for (const signal of ['SIGTERM', 'SIGINT'])
        process.once(signal, () => lab.close())
    })
    .catch((e) => {
      console.error(
        'Cannot open local lab.',
        e.code || 'Check the port and data directory.',
      )
      process.exitCode = 1
    })
}
