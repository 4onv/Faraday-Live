// Faraday-Live | Pure board, netlist, repair and DC functions.
const Lab = (() => {
  const rows = 'ABCDEFGHIJ'
  const strip = (p) => 2 * (+p.slice(1) - 1) + Number(rows.indexOf(p[0]) >= 5)
  const address = (s, i) => rows[5 * (s % 2) + i] + (1 + (s >> 1))
  const holeList = (n) =>
    Array.from({ length: n * 10 }, (_, i) => address(Math.floor(i / 5), i % 5))
  const labels = {
    S: ['1', '2'],
    V: ['+', '−'],
    D: ['A', 'K'],
    R: ['1', '2'],
    W: ['1', '2'],
  }
  const name = (part, k) => part.id + '.' + labels[part.id[0]][k]
  const pins = (parts) => parts.flatMap((p) => p.p)
  function validate(b) {
    function require(ok, msg) {
      if (!ok) throw Error(msg)
    }
    require(b?.version === 2 &&
      Number.isInteger(b.size) &&
      b.size >= 6 &&
      b.size <= 30, 'Choose a board with 6–30 columns.')
    function check(parts) {
      require(Array.isArray(parts) &&
        parts.length > 0 &&
        parts.length <= 16, 'Use 1–16 parts.')
      const ids = new Set(),
        holes = new Set(holeList(b.size))
      // Array.from visits missing entries in sparse arrays passed by JS callers.
      return Array.from(parts, (part, i) => {
        const { id, p, v } = part || {}
        require(!(
          i > 0 &&
          typeof id === 'string' &&
          id.startsWith('V')
        ), 'Only V1 is supported. Remove all additional supplies.')
        require(!(
          id?.[0] === 'S' &&
          v !== 0 &&
          v !== 1
        ), 'Switch state must be 0 (open) or 1 (closed).')
        require(typeof id === 'string' &&
          (i === 0 ? id === 'V1' : /^[RDWS][1-9][0-9]?$/.test(id)) &&
          !ids.has(
            id,
          ), 'Start with V1 and use unique R, D, W or S identifiers.')
        ids.add(id)
        require(Array.isArray(p) &&
          p.length === 2 &&
          holes.delete(p[0]) && holes.delete(p[1]), 'Two different, unoccupied holes are required for each part.')
        require(Number.isFinite(v) &&
          (id[0] === 'V'
            ? v >= 0.1 && v <= 5
            : id[0] === 'S'
              ? true
              : id[0] === 'R'
                ? v >= 10 && v <= 1e6
                : v ===
                  0), 'Supply range 0.1–5 V, resistance 10–1,000,000 Ω. Wire and LED values must be zero.')
        return { id, p: [...p], v }
      })
    }
    const parts = check(b.parts),
      goal = b.goal == null ? null : check(b.goal)
    require(parts.filter((x) => x.id[0] === 'D').length <=
      4, 'At most four LEDs.')
    require(!goal ||
      (goal.length === parts.length &&
        goal.every(
          (g, i) => g.id === parts[i].id && g.v === parts[i].v,
        )), 'Reference parts and values must match the board.')
    return { version: 2, size: b.size, parts, goal }
  }
  function design(parts, size = 12) {
    return validate({
      version: 2,
      size,
      parts: parts.map(([id, a, b, v = 0]) => ({ id, p: [a, b], v })),
    })
  }
  const lessons = [
    [
      'First light',
      'Follow the positive terminal through R1 and D1. Which upper strip reaches the anode?',
      [
        ['V1', 'A1', 'J12', 3.3],
        ['R1', 'C4', 'C7', 330],
        ['D1', 'E9', 'F9'],
        ['W1', 'B1', 'B4'],
        ['W2', 'D7', 'D9'],
        ['W3', 'H9', 'H12'],
      ],
      [[4, 1, 'D8']],
    ],
    [
      'Half supply',
      'Two equal resistors should split 5 V equally. Probe their junction and find the open return.',
      [
        ['V1', 'A2', 'J11', 5],
        ['R1', 'C2', 'C6', 1000],
        ['R2', 'D6', 'G8', 1000],
        ['W1', 'H8', 'H11'],
      ],
      [[3, 0, 'H9']],
    ],
    [
      'Parallel paths',
      'Two 1 kΩ branches at 3 V should draw 6 mA together. Trace the bypass before reconnecting.',
      [
        ['V1', 'A2', 'J10', 3],
        ['R1', 'C2', 'C10', 1000],
        ['R2', 'G2', 'G10', 1000],
        ['W1', 'E2', 'F2'],
        ['W2', 'E10', 'F10'],
      ],
      [[4, 0, 'D2']],
    ],
    [
      'Reverse bias',
      'A and K designate anode and cathode. Restore forward bias. Watch the signed voltage.',
      [
        ['V1', 'A2', 'J8', 3.3],
        ['R1', 'C2', 'C8', 220],
        ['D1', 'E8', 'F8'],
      ],
      [
        [2, 0, 'G8'],
        [2, 1, 'D8'],
      ],
    ],
    [
      'Balance the bridge',
      'Restore both halves of a balanced bridge. R5 should carry zero current with both paths intact.',
      [
        ['V1', 'A1', 'J12', 5],
        ['R1', 'B1', 'B5', 1000],
        ['R2', 'C5', 'C12', 1000],
        ['R3', 'G1', 'G7', 1000],
        ['R4', 'H7', 'H12', 1000],
        ['R5', 'D5', 'F7', 2000],
        ['W1', 'E1', 'F1'],
        ['W2', 'E12', 'F12'],
      ],
      [
        [6, 1, 'F2'],
        [7, 0, 'E11'],
      ],
    ],
  ]
  function lesson(i) {
    const b = design(lessons[i][2])
    b.goal = structuredClone(b.parts)
    for (const [j, k, p] of lessons[i][3]) b.parts[j].p[k] = p
    return validate(b)
  }
  function topology(parts) {
    const terminals = [],
      wires = []
    parts.forEach((x, i) => {
      if (x.id[0] !== 'W') terminals.push(2 * i, 2 * i + 1)
      if (x.id[0] === 'W' || (x.id[0] === 'S' && x.v === 1))
        wires.push(2 * i, 2 * i + 1)
    })
    const parent = new Int8Array(60)
    function root(i) {
      while (parent[i] !== i) i = parent[i]
      return i
    }
    function nets(s) {
      for (let i = 0; i < 60; i++) parent[i] = i
      for (let j = 0; j < wires.length; j += 2)
        parent[root(s[wires[j]])] = root(s[wires[j + 1]])
      return s.map(root)
    }
    return { terminals, nets }
  }
  // Encode terminal incidence as a base-three integer. A resistor contributes
  // one digit with multiplicity 0, 1 or 2. Each polarized pin has its own
  // digit. At most 21 digits (one V, four D, eleven R), within 53 bits.
  function comparator(parts, terminals, target) {
    const digits = []
    let next = 1
    for (const i of terminals) {
      if (i % 2 && 'RS'.includes(parts[i >> 1].id[0])) digits[i] = digits[i - 1]
      else {
        digits[i] = next
        next *= 3
      }
    }
    const sum = (ns, out) => {
      out.fill(0)
      for (const i of terminals) out[ns[i]] += digits[i]
      return out
    }
    const expected = sum(target, new Float64Array(60))
    const actual = new Float64Array(60)
    // Compare incident signature(s) for each component. Identical nets
    // have identical multiplicity because each terminal occurs once.
    return (ns) => {
      sum(ns, actual)
      for (let k = 0; k < terminals.length; k += 2) {
        const i = terminals[k]
        const a = actual[ns[i]],
          b = actual[ns[i + 1]]
        const c = expected[target[i]],
          d = expected[target[i + 1]]
        if (a === c && b === d) continue
        if ('RS'.includes(parts[i >> 1].id[0]) && a === d && b === c) continue
        return false
      }
      return true
    }
  }
  // Display a partially broken circuit with the best local orientation
  // for each resistor. The acceptance check above is order independent.
  function orient(parts, terminals, net, target) {
    const key = (i) => ('RS'.includes(parts[i >> 1].id[0]) ? i & ~1 : i)
    function overlap(i, j) {
      let count = 0
      for (const k of terminals)
        if (net[k] === net[i] && key(k) !== key(i))
          for (const l of terminals)
            if (target[l] === target[j] && key(k) === key(l)) count++
      return count
    }
    for (const i of terminals)
      if (!(i % 2) && 'RS'.includes(parts[i >> 1].id[0])) {
        if (
          overlap(i, i + 1) + overlap(i + 1, i) >
          overlap(i, i) + overlap(i + 1, i + 1)
        )
          [target[i], target[i + 1]] = [target[i + 1], target[i]]
      }
  }
  function inspect(b) {
    return analyzeTopology(validate(b))
  }
  function analyzeTopology(b) {
    const { terminals, nets } = topology(b.parts)
    const net = nets(pins(b.parts).map(strip))
    const target = b.goal ? nets(pins(b.goal).map(strip)) : null
    const issues = []
    const label = (i) => name(b.parts[i >> 1], i % 2)
    if (target) orient(b.parts, terminals, net, target)
    if (target && !comparator(b.parts, terminals, target)(net))
      for (const i of terminals)
        for (const j of terminals)
          if (j > i) {
            const want = target[i] === target[j]
            if (want !== (net[i] === net[j]))
              issues.push({
                i,
                j,
                text:
                  label(i) +
                  (want ? ' disconnected from ' : ' bridged to ') +
                  label(j),
              })
          }
    const groups = new Map()
    net.forEach((n, i) => {
      if (!groups.has(n)) groups.set(n, [])
      groups.get(n).push(i)
    })
    return { net, groups, issues, label, target }
  }
  // Enumerate endpoint edits in breadth-first order. Holes on one strip
  // are equivalent for connectivity, so choose a nearby free representative.
  function repairs(b, budget = 60000, compress = true) {
    b = validate(b)
    if (b.goal && operatingPoint({ ...b, parts: b.goal }).error)
      throw Error('Reference cannot be solved.')
    const info = analyzeTopology(b),
      { terminals, nets } = topology(b.parts)
    let tested = 0
    const result = (plans, exact) => ({ plans, exact, tested })
    if (!info.issues.length) return result([], true)
    const base = pins(b.parts),
      initial = base.map(strip)
    const accepts = comparator(b.parts, terminals, info.target)
    const matches = (s) => accepts(nets(s))
    const order = initial
      .map((_, i) => i)
      .sort(
        (a, b) => Number(terminals.includes(a)) - Number(terminals.includes(b)),
      )
    const wanted = pins(b.goal).map(strip)
    const solutions = []
    // For two-edit search, permuting originally empty strips preserves
    // connectivity. Keep one representative for a new strip and the first
    // move's destination to cover both independent and shared destinations.
    const used = new Set(initial)
    const empty = initial.map((from, i) =>
      Array.from({ length: 2 * b.size }, (_, k) => k)
        .filter((k) => !used.has(k))
        .sort((a, b) => {
          const cost = (k) =>
            Math.abs((from >> 1) - (k >> 1)) + (from % 2 !== k % 2 ? 5 : 0)
          return cost(a) - cost(b)
        }),
    )
    function visit(s, start, depth, moves) {
      for (let z = start; z < order.length; z++) {
        const i = order[z],
          old = s[i]
        const first = moves[0]?.[1]
        const spare = empty[i].find((d) => d !== first)
        for (let x = -1; x < 2 * b.size; x++) {
          const d = x < 0 ? wanted[i] : x
          if (d === old || (x >= 0 && d === wanted[i])) continue
          if (
            compress &&
            depth + moves.length === 2 &&
            !used.has(d) &&
            d !== first &&
            d !== spare
          )
            continue
          if (tested >= budget) return false
          s[i] = d
          moves.push([i, d])
          if (depth === 1) {
            tested++
            if (matches(s)) {
              const ps = [...base],
                steps = []
              // Either order is valid unless the first destination is full.
              const todo = moves.slice()
              while (todo.length) {
                const at = todo.findIndex(
                  ([, dest]) => ps.filter((p) => strip(p) === dest).length < 5,
                )
                if (at < 0) break
                const [idx, dest] = todo.splice(at, 1)[0]
                const from = ps[idx]
                const distance = (p) =>
                  Math.abs(+from.slice(1) - +p.slice(1)) +
                  Math.abs(rows.indexOf(from[0]) - rows.indexOf(p[0]))
                const to = Array.from({ length: 5 }, (_, r) => address(dest, r))
                  .filter((p) => !ps.includes(p))
                  .sort((a, b) => distance(a) - distance(b))[0]
                steps.push({ idx, from, to, distance: distance(to) })
                ps[idx] = to
              }
              if (!todo.length) solutions.push(steps)
            }
          } else if (!visit(s, z + 1, depth - 1, moves)) return false
          moves.pop()
          s[i] = old
        }
      }
      return true
    }
    for (let d = 1; d <= 2; d++) {
      const complete = visit([...initial], 0, d, [])
      if (solutions.length) {
        const score = (plan) =>
          plan.reduce(
            (sum, m) =>
              sum + m.distance + (terminals.includes(m.idx) ? 100 : 0),
            0,
          )
        return result(
          solutions.sort((a, b) => score(a) - score(b)).slice(0, 3),
          complete,
        )
      }
      if (!complete) break
    }
    // Guaranteed restoration path using one spare hole for pin permutations.
    const ps = [...base],
      end = pins(b.goal),
      steps = []
    while (!matches(ps.map(strip))) {
      let idx = ps.findIndex((p, i) => p !== end[i] && !ps.includes(end[i]))
      const blocked = idx < 0
      if (blocked) idx = ps.findIndex((p, i) => p !== end[i])
      const to = blocked
        ? holeList(b.size).find((p) => !ps.includes(p) && !end.includes(p))
        : end[idx]
      steps.push({ idx, from: ps[idx], to })
      ps[idx] = to
    }
    return result([steps], false)
  }
  function eliminate(a) {
    const n = a.length
    for (let k = 0; k < n; k++) {
      let best = k
      for (let i = k + 1; i < n; i++)
        if (Math.abs(a[i][k]) > Math.abs(a[best][k])) best = i
      ;[a[k], a[best]] = [a[best], a[k]]
      if (Math.abs(a[k][k]) < 1e-14) throw Error('Ill-conditioned circuit')
      const scale = a[k][k]
      for (let j = k; j <= n; j++) a[k][j] /= scale
      for (let i = 0; i < n; i++)
        if (i !== k) {
          const factor = a[i][k]
          for (let j = k; j <= n; j++) a[i][j] -= factor * a[k][j]
        }
    }
    return a.map((r) => r[n])
  }
  function solve(input) {
    let b
    try {
      b = validate(input)
    } catch (error) {
      return { error: error.message, code: 'unsupported' }
    }
    return operatingPoint(b)
  }
  function operatingPoint(b) {
    const { net, groups } = analyzeTopology(b)
    if (net[0] === net[1])
      return {
        code: 'short',
        error: 'Supply short. The ideal source has no finite solution.',
      }
    const supply = b.parts[0].v
    let leds = 0
    const edges = []
    b.parts.forEach((p, i) => {
      if ('RD'.includes(p.id[0]))
        edges.push({
          i,
          a: net[2 * i],
          b: net[2 * i + 1],
          v: p.v,
          bit: p.id[0] === 'D' ? 1 << leds++ : 0,
        })
    })
    const live = new Set(net.slice(0, 2))
    for (let pass = 0; pass < edges.length; pass++)
      for (const e of edges)
        if (live.has(e.a) || live.has(e.b)) {
          live.add(e.a)
          live.add(e.b)
        }
    const floating = [...groups.keys()].filter((k) => !live.has(k))
    const unknown = [...live].slice(2)
    const n = unknown.length
    for (let mask = 0; mask < 1 << leds; mask++) {
      const volts = new Map([
        [net[0], supply],
        [net[1], 0],
      ])
      const matrix = unknown.map(() => new Float64Array(n + 1))
      for (const e of edges) {
        if (!live.has(e.a)) continue
        e.g = e.bit ? 1e-8 + (mask & e.bit ? 1 / 20 : 0) : 1 / e.v
        e.bias = mask & e.bit ? 1.8 / 20 : 0
        for (const [a, b, sign] of [
          [e.a, e.b, 1],
          [e.b, e.a, -1],
        ]) {
          const k = unknown.indexOf(a),
            j = unknown.indexOf(b)
          if (k < 0) continue
          matrix[k][k] += e.g
          matrix[k][n] += sign * e.bias
          if (j < 0) matrix[k][n] += e.g * volts.get(b)
          else matrix[k][j] -= e.g
        }
      }
      let solution
      try {
        solution = eliminate(matrix)
      } catch {
        return {
          error: 'Singular nodal system. No stable reading.',
          code: 'singular',
        }
      }
      if (
        solution.some(
          (v) => !Number.isFinite(v) || v < -1e-7 || v > supply + 1e-7,
        )
      )
        continue
      unknown.forEach((k, i) => volts.set(k, solution[i]))
      const loads = [],
        balance = new Map([...live].map((k) => [k, 0]))
      let valid = true,
        power = 0
      for (const e of edges) {
        if (!live.has(e.a)) continue
        const drop = volts.get(e.a) - volts.get(e.b)
        if (e.bit && (mask & e.bit ? drop < 1.8 - 1e-12 : drop > 1.8 + 1e-12)) {
          valid = false
          break
        }
        const amps = drop * e.g - e.bias
        loads[e.i] = {
          drop,
          amps,
          watts: drop * amps,
          on: Boolean(mask & e.bit),
        }
        balance.set(e.a, balance.get(e.a) + amps)
        balance.set(e.b, balance.get(e.b) - amps)
        power += drop * amps
      }
      if (!valid) continue
      const amps = balance.get(net[0])
      const residual = Math.max(
        0,
        ...unknown.map((k) => Math.abs(balance.get(k))),
      )
      if (
        !Number.isFinite(power) ||
        residual > 1e-8 ||
        Math.abs(supply * amps - power) > 1e-7
      )
        return { error: 'Numerical checks failed.' }
      return { volts, amps, power, loads, residual, floating }
    }
    return { error: 'No consistent LED state.' }
  }
  // Re-solve a family of static operating points without modifying the board.
  function sweep(input) {
    const b = validate(input)
    const rows = []
    for (let tick = 1; tick <= 50; tick++) {
      b.parts[0].v = tick / 10
      const result = operatingPoint(b)
      if (result.error) return { error: result.error }
      rows.push({ v: tick / 10, ma: result.amps * 1000 })
    }
    return { rows }
  }

  function checkPuzzle(input) {
    const b = validate(input)
    if (!b.goal) throw Error('Set a working reference first.')
    const goal = operatingPoint({ ...b, parts: b.goal })
    if (goal.error) throw Error('The reference has no DC solution.')
    if (goal.floating.length)
      throw Error('Connect all floating reference nets.')
    if (goal.amps < 1e-7)
      throw Error('The reference needs a conducting load of at least 0.1 µA.')
    if (
      goal.loads.some(
        (m, i) =>
          m && (b.parts[i].id[0] === 'D' ? m.amps > 0.02 : m.watts > 0.25),
      )
    )
      throw Error('Reference exceeds exercise current or power limits.')
    if (!inspect(b).issues.length)
      throw Error('Move a lead to introduce a fault before making a challenge.')
    const result = repairs(b)
    const test = structuredClone(b)
    for (const m of result.plans[0]) {
      if (pins(test.parts).includes(m.to)) throw Error('Blocked repair route.')
      test.parts[m.idx >> 1].p[m.idx % 2] = m.to
    }
    if (inspect(test).issues.length || operatingPoint(test).error)
      throw Error('No verified repair route.')
    return b
  }
  // A run contains only endpoint placements. No commands or imported HTML.
  function replay(data) {
    if (
      data?.kind !== 'faraday-run-v1' ||
      !Array.isArray(data.frames) ||
      data.frames.length > 100
    )
      throw Error('Invalid run. Use up to 100 frames.')
    const base = checkPuzzle(data.start)
    return [
      base,
      ...Array.from(data.frames, (frame) => {
        if (!Array.isArray(frame) || frame.length !== base.parts.length * 2)
          throw Error('Incomplete run frame.')
        const b = structuredClone(base)
        b.parts.forEach((p, i) => (p.p = frame.slice(i * 2, i * 2 + 2)))
        return validate(b)
      }),
    ]
  }
  function challenge(seed) {
    let x = (seed ^ 0x73845a31) >>> 0
    const rnd = (n) => {
      x ^= x << 13
      x ^= x >>> 17
      x ^= x << 5
      return Math.floor(((x >>> 0) * n) / 4294967296)
    }
    rnd(1)
    rnd(1)
    const i = rnd(lessons.length)
    const b = lesson(i)
    b.parts = structuredClone(b.goal)
    const ends = pins(b.parts)
      .map((_, i) => i)
      .slice(2)
    for (let j = 0; j < 2; j++) {
      const [idx] = ends.splice(rnd(ends.length), 1)
      const ix = idx >> 1,
        k = idx % 2
      const free = holeList(b.size).filter(
        (p) =>
          !pins(b.parts).includes(p) && strip(p) !== strip(b.parts[ix].p[k]),
      )
      b.parts[ix].p[k] = free[rnd(free.length)]
    }
    if (!inspect(b).issues.length) return { b: lesson(i), i }
    return { b, i }
  }
  return {
    rows,
    strip,
    address,
    holeList,
    labels,
    name,
    pins,
    validate,
    design,
    lessons,
    lesson,
    inspect,
    repairs,
    solve,
    sweep,
    checkPuzzle,
    replay,
    challenge,
  }
})()
if (typeof module !== 'undefined') module.exports = Lab
