// Independent graph oracle: explicitly walk physical hole contacts.
// Never calls the engine's strip, net, comparator, or solver for the expected values.
const assert = require('node:assert/strict')
const L = require('./engine')
const { design, validate, solve, sweep, checkPuzzle, replay, repairs } = L
const clone = structuredClone
let comparisons = 0,
  maxError = 0
function close(actual, expected, tolerance = 1e-8) {
  comparisons++
  const error = Math.abs(actual - expected)
  maxError = Math.max(maxError, error)
  assert(error < tolerance, actual + ' vs ' + expected)
}
const load = design(
  [
    ['V1', 'A1', 'J6', 5],
    ['R1', 'E1', 'F6', 1000],
  ],
  6,
)
for (const v of [5, 3, 0.1]) {
  const extra = clone(load)
  extra.parts.push({ id: 'V2', v, p: ['B1', 'I6'] })
  assert.throws(() => validate(extra), /additional supplies/)
  assert.equal(solve(extra).code, 'unsupported')
  assert.equal(solve(extra).amps, undefined)
}
for (const p of [
  { id: 'C1', p: ['D1', 'D2'], v: 1 },
  { id: 'S1', p: ['D1', 'D2'], v: 2 },
  { id: 'R1', p: ['D1', 'D2'], v: 1000 },
]) {
  const b = clone(load)
  b.parts.push(p)
  assert.equal(solve(b).code, 'unsupported')
}
// A sparse JS array is different from a JSON array containing nulls.
// Reject either at the model boundary, before constructing a topology.
for (const mutate of [
  (b) => delete b.parts[1],
  (b) => delete b.parts[1].p[0],
]) {
  const bad = clone(load)
  mutate(bad)
  assert.equal(solve(bad).code, 'unsupported')
  assert.equal(solve(bad).amps, undefined)
}
assert.throws(
  () => replay({ kind: 'faraday-run-v1', start: L.lesson(0), frames: Array(1) }),
  /Incomplete run frame/,
)
// Test both sides of the LED knee with a clamped node (no iterative oracle).
for (const v of [1.8 - 9e-10, 1.8, 1.8 + 9e-10]) {
  const b = design([['V1', 'A1', 'J6', v], ['D1', 'B1', 'I6']], 6)
  const diode = solve(b).loads[1]
  assert.equal(diode.on, v > 1.8)
  assert(Math.abs(diode.amps - (v / 1e8 + Math.max(0, v - 1.8) / 20)) < 1e-15)
}
const reverse = solve(L.lesson(3))
assert(Math.abs(reverse.amps - 3.3 / (1e8 + 220)) < 1e-15)
assert(Math.abs(reverse.loads[2].amps + reverse.amps) < 1e-15)
const toggle = design(
  [
    ['V1', 'A1', 'J6', 5],
    ['S1', 'B1', 'B4', 0],
    ['R1', 'C4', 'H6', 470],
  ],
  6,
)
close(solve(toggle).amps, 0)
toggle.parts[1].v = 1
close(solve(toggle).amps, 5 / 470)
const short = design(
  [
    ['V1', 'A1', 'J6', 5],
    ['S1', 'B1', 'B4', 1],
    ['W1', 'C4', 'I6'],
  ],
  6,
)
assert.equal(solve(short).code, 'short')
assert(!sweep(short).rows)
const islands = design(
  [
    ['V1', 'A1', 'J6', 3],
    ['R1', 'A2', 'A3', 10],
    ['R2', 'B3', 'F5', 1e6],
    ['D1', 'H5', 'B2'],
    ['W1', 'I1', 'I2'],
  ],
  6,
)
assert.equal(solve(islands).floating.length, 4)
assert.equal(solve(islands).volts.size, 2)
close(solve(islands).amps, 0)
// In a source-connected dangling passive chain, no current flows.
const leaf = design(
  [
    ['V1', 'A1', 'J6', 3],
    ['R1', 'B1', 'A3', 10],
    ['R2', 'B3', 'F5', 1e6],
    ['D1', 'H5', 'B2'],
  ],
  6,
)
for (const v of solve(leaf).loads.filter(Boolean)) close(v.amps, 0)
const original = JSON.stringify(toggle)
for (const { v, ma } of sweep(toggle).rows) close(ma, (v / 470) * 1000)
assert.equal(JSON.stringify(toggle), original)
for (const a of [10, 330, 1e3, 1e6])
  for (const b of [10, 330, 1e3, 1e6]) {
    const divider = design(
      [
        ['V1', 'A1', 'J6', 5],
        ['R1', 'B1', 'B4', a],
        ['R2', 'C4', 'H6', b],
      ],
      6,
    )
    close(solve(divider).loads[2].drop, (5 * b) / (a + b))
    close(solve(divider).amps, 5 / (a + b))
  }
// Piecewise analytical solution for identical LEDs in parallel, including leakage.
for (const count of [1, 2, 3, 4])
  for (const r of [10, 220, 1e6])
    for (const v of [0.1, 1.8, 1.801, 3.3, 5]) {
      const b = design(
        [
          ['V1', 'A1', 'J6', v],
          ['R1', 'B1', 'A4', r],
          ...Array.from({ length: count }, (_, i) => [
            'D' + (i + 1),
            'BCDE'[i] + '4',
            'FGHI'[i] + '6',
          ]),
        ],
        6,
      )
      const off = v / (1 + (r * count) / 1e8)
      const d =
        off <= 1.8
          ? off
          : (v + (r * count * 1.8) / 20) / (1 + r * count * (1 / 20 + 1e-8))
      close(solve(b).amps, (v - d) / r)
      close(solve(b).loads[2].drop, d)
    }
// Exhaustive reachability of the strip graph, using string labels only.
const holes = [...'ABCDEFGHIJ'].flatMap((x) =>
  [1, 2, 3, 4, 5, 6].map((n) => x + n),
)
const node = (p) => p.slice(1) + (p[0] < 'F' ? 'a' : 'b')
function signature(parts) {
  const graph = new Map(),
    pins = []
  function add(a, b) {
    if (!graph.has(a)) graph.set(a, [])
    graph.get(a).push(b)
  }
  for (const { id, p, v } of parts) {
    const [a, b] = p.map(node)
    if (id[0] === 'W' || (id[0] === 'S' && v === 1)) {
      add(a, b)
      add(b, a)
    }
    if (id[0] !== 'W')
      pins.push(
        [a, id + ('VD'.includes(id[0]) ? 'a' : '')],
        [b, id + ('VD'.includes(id[0]) ? 'b' : '')],
      )
  }
  const seen = new Set(),
    result = []
  for (const [n] of pins) {
    if (seen.has(n)) continue
    const set = new Set([n])
    for (const key of set) {
      seen.add(key)
      for (const j of graph.get(key) || []) set.add(j)
    }
    result.push(
      pins
        .filter(([k]) => set.has(k))
        .map(([, id]) => id)
        .sort()
        .join(','),
    )
  }
  return result.sort().join('|')
}
function oneMovePossible(b) {
  const test = clone(b.parts),
    target = signature(b.goal)
  const used = new Set(test.flatMap((c) => c.p))
  for (const c of test)
    for (let k = 0; k < 2; k++) {
      const old = c.p[k]
      for (const p of holes)
        if (!used.has(p)) {
          c.p[k] = p
          if (signature(test) === target) return true
        }
      c.p[k] = old
    }
  return false
}
let runs = 0,
  two = 0
const fixtures = [
  toggle,
  load,
  design(
    [
      ['V1', 'A1', 'J6', 3],
      ['W1', 'C1', 'H3'],
      ['R1', 'I3', 'F6', 220],
      ['D1', 'D1', 'I6'],
    ],
    6,
  ),
]
for (const ref of fixtures) {
  for (let i = 0; i < 48; i++) {
    const b = clone(ref)
    b.goal = clone(ref.parts)
    for (const j of [i, i + 1]) {
      const free = holes.filter((p) => !b.parts.some((c) => c.p.includes(p)))
      b.parts[j % b.parts.length].p[j % 2] = free[(j * 11) % free.length]
    }
    const target = signature(b.goal),
      good = signature(b.parts) === target
    assert.equal(!L.inspect(b).issues.length, good)
    if (good) continue
    const distance = oneMovePossible(b) ? 1 : 2
    two += Number(distance === 2)
    const answer = repairs(b)
    assert(answer.exact)
    for (const path of answer.plans) {
      assert.equal(path.length, distance)
      const state = clone(b)
      for (const m of path) {
        state.parts[m.idx >> 1].p[m.idx % 2] = m.to
        validate(state)
      }
      assert.equal(signature(state.parts), target)
    }
    runs++
  }
}
assert(runs >= 100 && two > 40)
const puzzle = clone(toggle)
puzzle.goal = clone(toggle.parts)
puzzle.parts[1].p[1] = 'B5'
checkPuzzle(puzzle)
const moves = {
  kind: 'faraday-run-v1',
  start: puzzle,
  frames: [toggle.parts.flatMap((x) => x.p)],
}
assert(!L.inspect(replay(moves)[1]).issues.length)
for (const frames of [[['A1']], Array(101).fill([]), [Array(6).fill('B1')]])
  assert.throws(() => replay({ ...moves, frames }))
for (const b of [
  load,
  { ...load, goal: load.parts },
  { ...short, goal: short.parts },
  { ...islands, goal: islands.parts },
])
  assert.throws(() => checkPuzzle(b))
console.log({ comparisons, maxError, runs, two })
