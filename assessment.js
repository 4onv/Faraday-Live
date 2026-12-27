// Authoritative evaluation. Called inside a bounded worker, never in the UI.
const L = require('./engine')
const { parentPort } = require('node:worker_threads')

function requireInput(ok, reason) {
  if (!ok) throw Error(reason)
}

function fields(obj, keys) {
  requireInput(
    obj &&
      typeof obj === 'object' &&
      !Array.isArray(obj) &&
      Object.keys(obj).every((k) => keys.includes(k)),
    'Unexpected fields in request.',
  )
}

function boardInput(raw) {
  fields(raw, ['version', 'size', 'parts', 'goal'])
  const board = L.validate(raw)
  for (const part of raw.parts.concat(raw.goal || []))
    fields(part, ['id', 'p', 'v'])
  if (board.goal) {
    const target = L.solve({ ...board, parts: board.goal })
    requireInput(
      !target.error,
      'Reference cannot be solved. Check its supply and connections.',
    )
  }
  return board
}

// Independent graph traversal. Strip names and string multisets are deliberately
// different from the production solver's integer roots and base-three encoding.
const contact = (p) => p.slice(1) + ('ABCDE'.includes(p[0]) ? 'top' : 'bottom')
function walk(parts) {
  const adjacent = new Map()
  for (const { id, p, v } of parts) {
    const [a, b] = p.map(contact)
    for (const k of [a, b]) if (!adjacent.has(k)) adjacent.set(k, [])
    if (id[0] === 'W' || (id[0] === 'S' && v === 1)) {
      adjacent.get(a).push(b)
      adjacent.get(b).push(a)
    }
  }
  const bus = new Map()
  for (const node of adjacent.keys()) {
    if (bus.has(node)) continue
    const queue = new Set([node])
    for (const here of queue) {
      bus.set(here, node)
      for (const there of adjacent.get(here)) queue.add(there)
    }
  }
  const groups = new Map()
  const ends = parts.flatMap(({ id, p }) =>
    p.map((point, i) => {
      const node = bus.get(contact(point))
      if (!groups.has(node)) groups.set(node, [])
      if (id[0] !== 'W')
        groups.get(node).push(id + ('VD'.includes(id[0]) ? '.' + i : ''))
      return node
    }),
  )
  const key = [...groups.values()]
    .filter((g) => g.length)
    .map((g) => g.sort().join(','))
    .sort()
    .join('|')
  return { ends, bus, key }
}

function audit(ok) {
  if (!ok) throw Error('Cross-check failed. No result was recorded.')
}

// Verify a proposed set of potentials directly against the branch laws.
// Does not use production branch currents, matrix stamps or union-find roots.
function crossCheck(board, info, dc, graph) {
  const { ends } = graph
  const positive = ends[0],
    negative = ends[1]
  const nodes = [...new Set(ends)]
  const roots = new Map()
  for (const [i, n] of ends.entries()) {
    if (roots.has(n)) audit(roots.get(n) === info.net[i])
    roots.set(n, info.net[i])
  }
  audit(new Set(roots.values()).size === nodes.length)
  if (positive === negative) {
    audit(dc.code === 'short')
    return { state: 'short', maxError: null }
  }
  if (dc.error) return { state: 'unresolved', maxError: null }
  const referenced = new Set([positive, negative])
  for (let i = 0; i < board.parts.length; i++) {
    board.parts.forEach(({ id }, k) => {
      if (!'RD'.includes(id[0])) return
      const a = ends[2 * k],
        b = ends[2 * k + 1]
      if (referenced.has(a) || referenced.has(b)) {
        referenced.add(a)
        referenced.add(b)
      }
    })
  }
  const volts = (n) => dc.volts.get(roots.get(n))
  audit(volts(negative) === 0 && volts(positive) === board.parts[0].v)
  for (const n of nodes) audit(referenced.has(n) === Number.isFinite(volts(n)))
  const outgoing = new Map(nodes.map((n) => [n, 0]))
  let power = 0
  board.parts.forEach(({ id, v }, i) => {
    const a = ends[2 * i],
      b = ends[2 * i + 1]
    if (!referenced.has(a) || !'RD'.includes(id[0])) return
    const drop = volts(a) - volts(b)
    const flow =
      id[0] === 'R' ? drop / v : drop / 1e8 + Math.max(0, drop - 1.8) / 20
    outgoing.set(a, outgoing.get(a) + flow)
    outgoing.set(b, outgoing.get(b) - flow)
    power += flow * drop
  })
  const maxError = Math.max(
    ...nodes.map((n) =>
      Math.abs(
        outgoing.get(n) -
          (n === positive ? dc.amps : n === negative ? -dc.amps : 0),
      ),
    ),
  )
  audit(
    maxError <= 1e-8 && Math.abs(power - dc.amps * board.parts[0].v) <= 1e-7,
  )
  return { state: 'balanced', maxError }
}

function grade(board, request, reference) {
  const { lesson, red, black } = request
  if (reference) {
    requireInput(
      board.size === reference.size &&
        JSON.stringify(board.goal) === JSON.stringify(reference.goal),
      'The board does not belong to this exercise. Restore the original reference.',
    )
    // Matching the canonical goal also binds every component ID, value and order.
    board.goal = reference.goal
  }
  for (const p of [red, black])
    requireInput(
      !p || L.holeList(board.size).includes(p),
      'Invalid probe address.',
    )
  const info = L.inspect(board),
    dc = L.solve(board),
    graph = walk(board.parts)
  const check = crossCheck(board, info, dc, graph)
  const target = board.goal && walk(board.goal)
  const matched = target ? target.key === graph.key : null
  if (target) audit(matched === !info.issues.length)
  const nets = [...info.groups].map(([key, indices]) => ({
    pins: indices.map((i) => info.label(i)),
    volts: dc.volts?.get(key) ?? null,
  }))
  let repair = null
  if (matched === false) {
    const result = L.repairs(board)
    const plans = result.plans.map((steps) => {
      const fixed = structuredClone(board)
      for (const { idx, from, to } of steps) {
        audit(
          L.pins(fixed.parts)[idx] === from &&
            !L.pins(fixed.parts).includes(to),
        )
        fixed.parts[idx >> 1].p[idx % 2] = to
      }
      const after = L.solve(fixed)
      audit(walk(fixed.parts).key === target.key && !after.error)
      return {
        steps: steps.map((m) => ({ ...m, pin: info.label(m.idx) })),
        amps: after.amps,
      }
    })
    repair = { tested: result.tested, minimum: result.exact, plans }
  }
  const onBus = (point) => graph.bus.get(contact(point))
  const at = (pin) => graph.ends[pin]
  const com = black ? onBus(black) : at(1)
  const hot = red ? onBus(red) : undefined
  const voltage = (n) =>
    n ? dc.volts?.get(info.net[graph.ends.indexOf(n)]) : undefined
  const difference = voltage(hot) - voltage(com)
  const sample = Number.isFinite(difference)
    ? { red, black: black || 'V1−', volts: difference }
    : null
  let task = null
  if (matched && !dc.error && lesson != null) {
    const junction = [at(2), at(3)].find((n) => n !== at(0) && n !== at(1))
    const point = (n) => L.pins(board.parts)[graph.ends.indexOf(n)]
    const tasks = [
      [at(4), at(1), 'Measure the LED anode relative to the negative supply.'],
      [
        junction,
        at(1),
        'Measure the divider midpoint relative to the negative supply.',
      ],
      [
        at(0),
        at(1),
        'Measure the voltage across one parallel branch. Put red on the higher side.',
      ],
      [at(4), at(5), 'Measure the anode relative to the cathode.'],
      [
        at(10),
        at(11),
        'Compare the two ends of R5. Equal voltage can occur on different nets.',
      ],
    ]
    const [a, b, text] = tasks[lesson]
    const success = Boolean(
      sample &&
      ((hot === a && com === b) || (lesson === 4 && hot === b && com === a)),
    )
    task = {
      text,
      // Suggest the labelled device itself where possible. Other contacts on
      // these same nets are equally valid readings.
      red:
        lesson === 4
          ? board.parts[5].p[0]
          : [0, 3].includes(lesson)
            ? board.parts[2].p[0]
            : point(a),
      black:
        lesson === 4 ? board.parts[5].p[1] : b === at(1) ? 'V1−' : point(b),
      success,
    }
  }
  const warnings = []
  if (!dc.error) {
    if (dc.floating.length)
      warnings.push('Floating nets have no referenced voltage.')
    for (const [i, part] of board.parts.entries()) {
      const current = dc.loads[i]
      if (!current) continue
      if (part.id[0] === 'R' && current.watts > 0.25)
        warnings.push(part.id + ' exceeds the 250 mW exercise limit.')
      if (part.id[0] === 'D' && current.amps > 0.02)
        warnings.push(part.id + ' exceeds the 20 mA exercise limit.')
      if (part.id[0] === 'D' && current.drop < -0.01)
        warnings.push(part.id + ' is reverse biased.')
      if (graph.ends[2 * i] === graph.ends[2 * i + 1])
        warnings.push(part.id + ' is bypassed.')
    }
  }
  return {
    matched,
    warnings,
    check,
    nets,
    sample,
    task,
    repair,
    issues: info.issues.map((i) => i.text),
    amps: dc.amps ?? null,
    watts: dc.power ?? null,
    error: dc.error ?? null,
    supply: board.parts[0].v,
    floating: dc.floating?.length ?? null,
  }
}

function evaluate({ action, input, shared }) {
  if (action === 'publish') return L.checkPuzzle(boardInput(input))
  if (action === 'save') return boardInput(input)
  fields(input, ['board', 'lesson', 'shared', 'red', 'black'])
  requireInput(
    input.lesson === undefined ||
      (Number.isInteger(input.lesson) &&
        input.lesson >= 0 &&
        input.lesson < 5 &&
        !input.shared),
    'Invalid exercise.',
  )
  for (const p of [input.red, input.black])
    requireInput(
      p === undefined || typeof p === 'string',
      'Invalid probe address.',
    )
  const reference =
    shared || (input.lesson !== undefined ? L.lesson(input.lesson) : null)
  return grade(boardInput(input.board), input, reference)
}
if (parentPort)
  parentPort.on('message', (job) => {
    try {
      parentPort.postMessage({ result: evaluate(job) })
    } catch (e) {
      parentPort.postMessage({ error: e.message })
    }
  })
module.exports = { evaluate, walk }
