// Black-box experiment replay through the authenticated service.
// Independent numeric fixtures use the SI current and voltage at each task.
const assert = require('node:assert/strict')
const { launch } = require('./service')
const L = require('./engine')
const expected = [
  [1.885713930122516, 0.0042857153632651, 'E9', ''],
  [2.5, 0.0025, 'C6', ''],
  [3, 0.006, 'A2', ''],
  [1.924999647083398, 0.00625000160416637, 'E8', ''],
  [0, 0.005, 'F7', 'D5'],
]

async function run() {
  const { origin, close } = await launch({ file: ':memory:' })
  let requests = 0,
    rejections = 0
  function client() {
    let cookie = ''
    return async (path, body, status = 200) => {
      const response = await fetch(origin + '/api/' + path, {
        headers: {
          Origin: origin,
          'X-Faraday': 'bench-v1',
          'Content-Type': 'application/json',
          cookie,
        },
        method: body === undefined ? 'GET' : 'POST',
        body: JSON.stringify(body),
      })
      requests++
      if (status >= 400) rejections++
      const value = await response.json()
      assert.equal(response.status, status, value.error || path)
      if (response.headers.has('set-cookie'))
        cookie = response.headers.get('set-cookie').split(';')[0]
      return value
    }
  }
  const student = client(),
    teacher = client()
  try {
    await teacher('reproduce', {}, 401)
    await teacher('session', {})
    await student('session', {})
    const stored = await teacher('book')
    for (const [lesson, [volts, amps, red, black]] of expected.entries()) {
      const initial = L.lesson(lesson)
      const board = { ...initial, parts: structuredClone(initial.goal) }
      // A legal equivalent contact and reversed passive resistor must pass.
      if (lesson === 0) board.parts[4].p[1] = 'A9'
      if (lesson === 1) board.parts[1].p.reverse()
      const result = (await student('check', { lesson, board, red, black }))
        .result
      assert(result.task.success)
      const { record } = result.experiment
      const review = await teacher('reproduce', record)
      assert.deepEqual(review, result.experiment)
      for (const row of [review.expected, review.record]) {
        assert(Math.abs(row.volts - volts) < 1e-12)
        assert(Math.abs(row.amps - amps) < 1e-14)
      }
      assert.equal(review.initialError !== null, lesson === 2)
      assert.equal(review.initialAmps === null, lesson === 2)
      const wrong = lesson === 4 ? { red: 'C5', black: 'B5' } : { red: 'A3' }
      for (const change of [
        { kind: 'other' },
        { lesson: 10 },
        { volts: volts + 1e-6 },
        { amps: amps + 1e-6 },
        wrong,
        { volts: null },
        { amps: String(amps) },
        { pins: record.pins.slice(1) },
        { pins: L.pins(initial.parts) },
        { pins: record.pins.map(() => 'A1') },
        { passed: true },
      ]) {
        await teacher('reproduce', { ...record, ...change }, 422)
      }
      if (lesson === 4) {
        const zero = (await student('check', { lesson, board, ...wrong }))
          .result
        assert.equal(zero.sample.volts, 0)
        assert.match(zero.task.feedback, /same net/)
        assert(!zero.task.success && !zero.experiment)
      }
    }
    assert.deepEqual(await teacher('book'), stored)
    const progress = (await student('book')).progress
    assert.equal(progress.length, 5)
    for (const { lesson, measurement } of progress) {
      const review = await teacher('reproduce', measurement.record)
      assert.equal(review.record.lesson, lesson)
    }
    console.log({
      requests,
      rejections,
      lessons: progress.length,
      unchangedReviewer: true,
    })
  } finally {
    await close()
  }
}
run()
