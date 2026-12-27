// Independent checks: graph walks instead of union-find, scalar bisection
// of each nodal current instead of linear elimination or LED masks.
const assert = require('node:assert/strict')
const L = require('./engine')
const { design, lesson, solve, inspect, validate, repairs, challenge, pins } = L
let seed = 7341
const rand = (n) => {
  seed = (seed * 16807) % 2147483647
  return seed % n
}
function walk(parts) {
  const graph = {}
  const edge = (a, b) => {
    ;(graph[a] ??= []).push(b)
    ;(graph[b] ??= []).push(a)
  }
  for (let i = 1; i <= 30; i++)
    for (const group of ['ABCDE', 'FGHIJ'])
      for (const letter of group) edge(group[0] + i, letter + i)
  for (const { id, p } of parts) if (id.startsWith('W')) edge(...p)
  const components = {}
  let number = 0
  for (const key in graph)
    if (!components[key]) {
      const queue = [key]
      number++
      while (queue.length) {
        const p = queue.pop()
        if (components[p]) continue
        components[p] = number
        queue.push(...graph[p])
      }
    }
  return pins(parts).map((p) => components[p])
}
function equivalent(b) {
  function incidence(parts) {
    const groups = new Map()
    walk(parts).forEach((n, i) => {
      const id = parts[i >> 1].id
      if (id[0] === 'W') return
      if (!groups.has(n)) groups.set(n, [])
      groups.get(n).push(id + (id[0] === 'R' ? '' : '.' + (i % 2)))
    })
    return [...groups.values()]
      .map((g) => g.sort().join(','))
      .sort()
      .join('|')
  }
  return incidence(b.parts) === incidence(b.goal)
}
function oracle(board) {
  const ns = walk(board.parts),
    v = board.parts[0].v
  assert.notEqual(ns[0], ns[1])
  const potential = { [ns[0]]: v, [ns[1]]: 0 }
  const unknown = [...new Set(ns)].slice(2)
  unknown.forEach((n) => (potential[n] = 0))
  function outgoing(n) {
    let sum = 0
    board.parts.forEach(({ id, v }, i) => {
      if (!i || id.startsWith('W')) return
      const a = ns[2 * i],
        b = ns[2 * i + 1]
      const d = potential[a] - potential[b]
      const current = id.startsWith('R')
        ? d / v
        : d / 1e8 + Math.max(0, (d - 1.8) / 20)
      if (a === n) sum += current
      if (b === n) sum -= current
    })
    return sum
  }
  for (let it = 0; it < 5000; it++) {
    for (const n of unknown) {
      let lo = 0,
        hi = v
      for (let step = 0; step < 48; step++) {
        potential[n] = (lo + hi) / 2
        if (outgoing(n) > 0) hi = potential[n]
        else lo = potential[n]
      }
    }
    if (unknown.every((n) => Math.abs(outgoing(n)) < 1e-12))
      return { voltage: ns.map((n) => potential[n]), current: outgoing(ns[0]) }
  }
  throw Error('oracle did not converge')
}
const close = (a, b, e = 1e-9) => assert(Math.abs(a - b) < e, a + ' vs ' + b)
let compared = 0,
  peakV = 0,
  peakI = 0
function compare(b) {
  const ref = oracle(b),
    dc = solve(b),
    ns = inspect(b).net
  assert(!dc.error)
  ns.forEach((n, i) => {
    if (dc.volts.has(n)) {
      peakV = Math.max(peakV, Math.abs(dc.volts.get(n) - ref.voltage[i]))
      close(dc.volts.get(n), ref.voltage[i], 1e-6)
    }
  })
  peakI = Math.max(peakI, Math.abs(dc.amps - ref.current))
  close(dc.amps, ref.current, 1e-9)
  compared++
}
for (let i = 0; i < 5; i++) {
  const b = lesson(i)
  assert(inspect(b).issues.length)
  b.parts = b.goal
  compare(b)
  const dc = solve(b)
  if (i === 1) close(dc.loads[1].drop, 2.5)
  if (i === 2) close(dc.amps, 0.006)
  if (i === 4) close(dc.loads[5].amps, 0)
}
for (let i = 0; i < 120; i++) {
  const board = lesson(4)
  board.parts = board.goal
  board.parts[0].v = 0.1 + rand(490) / 100
  for (const r of board.parts.slice(1, 6)) r.v = 100 + rand(2000)
  compare(board)
  const led = lesson(0)
  led.parts = led.goal
  led.parts[0].v = 0.1 + rand(490) / 100
  led.parts[1].v = 10 + rand(20000)
  compare(led)
}
for (const v of [0.1, 1.79999, 1.8, 1.80001, 3.3, 5])
  compare(
    design([
      ['V1', 'A1', 'J3', v],
      ['D1', 'C1', 'H3'],
      ['D2', 'G3', 'D1'],
    ]),
  )
const parallel = design([
  ['V1', 'A1', 'J6', 5],
  ['R1', 'B1', 'B4', 100],
  ['D1', 'C4', 'H6'],
  ['D2', 'D4', 'G6'],
  ['D3', 'E4', 'F6'],
  ['D4', 'I6', 'A4'],
])
compare(parallel)
const floating = design([
  ['V1', 'A1', 'J6', 3],
  ['R1', 'B3', 'H2', 470],
])
assert.equal(solve(floating).floating.length, 2)
assert(solve(lesson(2)).error)
const loop = design([
  ['V1', 'A1', 'J6', 3],
  ['W1', 'B1', 'B2'],
  ['W2', 'C2', 'C3'],
  ['W3', 'D3', 'D1'],
  ['R1', 'A3', 'H6', 300],
])
close(solve(loop).amps, 0.01)
const invalid = [
  { size: 31 },
  { size: -1 },
  { version: 3 },
  { parts: [] },
  { goal: [{ id: 'V1', p: ['A1', 'B1'], v: 1 }] },
]
for (const change of invalid)
  assert.throws(() => validate({ ...lesson(0), ...change }))
for (const data of [
  { p: ['Z1', 'A2'] },
  { p: ['A2', 'A2'] },
  { v: Infinity },
  { v: 0 },
  { id: '<script>' },
]) {
  const b = lesson(0)
  Object.assign(b.parts[1], data)
  assert.throws(() => validate(b))
}
function verifyRoute(b, result) {
  assert(result.plans.length)
  for (const steps of result.plans) {
    const test = structuredClone(b)
    for (const { idx, from, to } of steps) {
      assert.equal(pins(test.parts)[idx], from)
      test.parts[idx >> 1].p[idx % 2] = to
      validate(test)
    }
    assert(equivalent(test))
  }
}
for (let index = 0; index < 5; index++) {
  const sample = lesson(index)
  sample.parts = structuredClone(sample.goal)
  for (const part of sample.parts) if (part.id[0] === 'R') part.p.reverse()
  assert(equivalent(sample) && !inspect(sample).issues.length)
  sample.parts[0].p.reverse()
  assert.equal(equivalent(sample), index === 2)
  assert.equal(!inspect(sample).issues.length, index === 2)
}
const coverage = [0, 0, 0, 0, 0]
let rawCandidates = 0,
  rawExact = 0
let times = [],
  evaluations = 0,
  exact = 0
for (let seed = 0; seed < 200; seed++) {
  const { b, i } = challenge(seed)
  coverage[i]++
  assert(!equivalent(b))
  assert.deepEqual(challenge(seed).b, b)
  const nets = inspect(b).net,
    oracleNet = walk(b.parts)
  nets.forEach((a, i) =>
    nets.forEach((c, j) =>
      assert.equal(a === c, oracleNet[i] === oracleNet[j]),
    ),
  )
  const then = performance.now()
  const res = repairs(b)
  times.push(performance.now() - then)
  evaluations += res.tested
  exact += Number(res.exact)
  const uncompressed = repairs(b, 60000, false)
  rawCandidates += uncompressed.tested
  rawExact += Number(uncompressed.exact)
  if (uncompressed.exact)
    assert.equal(uncompressed.plans[0].length, res.plans[0].length)
  assert(res.exact)
  verifyRoute(b, res)
  verifyRoute(b, repairs(b, 0))
}
// Brute force on actual holes checks the lower bound for the two-edit reverse lesson.
const rev = lesson(3)
for (let i = 0; i < 6; i++)
  for (const p of L.holeList(12)) {
    if (pins(rev.parts).includes(p)) continue
    const b = structuredClone(rev)
    b.parts[i >> 1].p[i % 2] = p
    assert(!equivalent(b))
  }
assert.equal(repairs(rev).plans[0].length, 2)
const full = design(
  [
    ['V1', 'A1', 'A2', 3],
    ...Array.from({ length: 4 }, (_, i) => [
      'R' + (i + 1),
      'BCDE'[i] + '1',
      'BCDE'[i] + '2',
      1000,
    ]),
  ],
  30,
)
full.goal = structuredClone(full.parts)
;[full.parts[1].p[0], full.parts[2].p[1]] = [
  full.parts[2].p[1],
  full.parts[1].p[0],
]
verifyRoute(full, repairs(full))
// Stretch the model to 16 components and 300 contacts. A tiny cap must
// force fallback rather than an unjustified optimality claim.
const dense = design(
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
const capped = repairs(dense, 50)
assert.equal(capped.tested, 50)
assert(!capped.exact)
verifyRoute(dense, capped)
times.sort((a, b) => a - b)
assert(coverage.every((n) => n > 10))
console.log({
  coverage,
  rawCandidates,
  rawExact,
  compared,
  peakV,
  peakI,
  challengeBoards: times.length,
  evaluations,
  exact,
  p50ms: times[99],
  p95ms: times[189],
  maxms: times.at(-1),
})
