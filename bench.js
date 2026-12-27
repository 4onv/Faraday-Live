const $ = (id) => document.getElementById(id)
const {
  rows,
  strip,
  address,
  holeList,
  pins,
  validate,
  design,
  lessons,
  lesson,
  inspect,
  repairs,
  solve,
  challenge,
} = Lab
const clone = structuredClone
const fmt = (v, d = 3) =>
  Math.abs(v) < 0.5 * 10 ** -d ? (0).toFixed(d) : v.toFixed(d)
const ma = (v) => fmt(v * 1000)
const col = (p) => +p.slice(1)
const color = (id) =>
  ({ V: '#ff654b', R: '#e1ac6c', D: '#9de950' })[id[0]] ||
  ['#ff6948', '#2997fc', '#b387fb', '#16baa4', '#ffb01e'][
    (+id.slice(1) - 1) % 5
  ]
const txt = (x, y, s, c = '#45544f', size = 13) =>
  `<text x="${x}" y="${y}" font-family="monospace" font-size="${size}" font-weight="700" fill="${c}" text-anchor="middle">${s}</text>`
const circle = (x, y, r, c) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`
let board,
  original,
  info,
  dc,
  mode = 'guided',
  tab = 'debug',
  tool = 'move',
  selected = -1,
  probe = '',
  cursor = 'B1',
  zoom = false
let index = 0,
  seed = 0,
  past = [],
  future = [],
  attempts = 0,
  hints = 0,
  level = 0,
  search = null
const pressed = (key, yes) => $(key).setAttribute('aria-pressed', yes)
const notice = (s) => ($('hint').textContent = s)
const occupied = () => pins(board.parts)
const netFor = (p) =>
  info.net[occupied().findIndex((q) => strip(p) === strip(q))]
const voltage = (p) => dc.volts?.get(netFor(p))
function draw() {
  const svg = $('board'),
    n = board.size,
    w = 56 * n + 102,
    h = 466
  const x = (p) => 79 + 56 * (col(p) - 1),
    y = (p) => 69 + 31 * rows.indexOf(p[0]) + (rows.indexOf(p[0]) > 4 ? 49 : 0)
  const ps = occupied(),
    point = selected >= 0 ? ps[selected] : probe,
    active = point ? netFor(point) : null
  const glow = (p) =>
    point &&
    (strip(p) === strip(point) ||
      (active !== undefined && netFor(p) === active))
  svg.style.maxHeight = zoom ? 'none' : ''
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
  svg.style.minWidth =
    (zoom
      ? Math.max(w * 1.32, $('scroll').clientWidth * 1.45)
      : Math.max(295, n * 24)) + 'px'
  svg.style.maxWidth = Math.max(w, 690) + 'px'
  let s = `<defs>
  <linearGradient id="shell" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#fffefa"/><stop offset="1" stop-color="#dee2d9"/></linearGradient>
  <linearGradient id="metal" x2="0" y2="1"><stop stop-color="#626e6c"/><stop offset=".4" stop-color="#fff"/><stop offset="1" stop-color="#586662"/></linearGradient>
  <linearGradient id="ceramic" x2="0" y2="1"><stop stop-color="#9d7042"/><stop offset=".34" stop-color="#ffe2ae"/><stop offset="1" stop-color="#ad8554"/></linearGradient>
  <radialGradient id="lit"><stop stop-color="#feffcc"/><stop offset=".65" stop-color="#ceff5e"/><stop offset="1" stop-color="#73bc22"/></radialGradient>
  <radialGradient id="halo"><stop stop-color="#c3ff46"/><stop offset="1" stop-color="#b9ff3900"/></radialGradient>
  <g id="socket"><rect x="-9" y="-8" width="18" height="18" rx="4" fill="#fff"/><rect x="-9" y="-9" width="18" height="18" rx="4" fill="#bbc3ba"/><path d="M-8 -7h16L5 -4H-5Z" fill="#84908b"/><rect x="-5" y="-5" width="10" height="10" rx="2" fill="#26332e"/></g></defs>
  <rect x="19" y="22" width="${w - 38}" height="433" rx="18" fill="#0a1513"/>
  <rect x="18" y="17" width="${w - 36}" height="432" rx="17" fill="#919f99"/>
  <rect x="18" y="10" width="${w - 36}" height="430" rx="17" fill="url(#shell)"/>
  <path d="M18 229H${w - 18}" stroke="#c3cac0" stroke-width="23"/>
  <path d="M18 220H${w - 18}" stroke="#9ca89e" stroke-width="5"/>
  ${txt(w / 2, 235, 'F A R A D A Y    /    ' + n + ' × 10', '#59655e', 12)}`
  for (let i = 1; i <= n; i++)
    for (const a of [41, 429]) s += txt(x('A' + i), a, i)
  for (const a of rows)
    for (const u of [43, w - 43]) s += txt(u, y(a + '1') + 5, a)
  for (let i = 0; i < n * 2; i++) {
    const p = address(i, 0)
    if (glow(p))
      s += `<rect class="energized" x="${x(p) - 18}" y="${y(p) - 15}" width="36" height="154" rx="11" fill="#affb45" stroke="#477d0a" stroke-width="2"/>`
  }
  for (const p of holeList(n))
    s += `<use href="#socket" x="${x(p)}" y="${y(p)}"/>`
  // Component bodies are drawn between their actual terminals.
  board.parts.forEach(({ p: [a, b], id }, i) => {
    if (!i) return
    const ax = x(a),
      ay = y(a),
      bx = x(b),
      by = y(b),
      mx = (ax + bx) / 2,
      my = (ay + by) / 2
    const type = id[0],
      c = color(id),
      angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI
    const span = Math.hypot(by - ay, bx - ax)
    if (type === 'W') {
      const bend = Math.min(60, span * 0.29) * (ay < 230 ? -1 : 1)
      const cx = Math.abs(ax - bx) < 36 ? mx + 42 : mx,
        cy = Math.abs(ax - bx) < 36 ? my : my + bend
      const path = `M${ax} ${ay}Q${cx} ${cy} ${bx} ${by}`
      s += `<g fill="none" stroke-linecap="round"><path d="${path}" stroke="#10211d36" stroke-width="14" transform="translate(2 5)"/><path d="${path}" stroke="#25322c" stroke-width="12"/><path d="${path}" stroke="${c}" stroke-width="10"/><path d="${path}" stroke="#fff7" stroke-width="2" transform="translate(0 -2)"/></g>`
    } else {
      s += `<path d="M${ax} ${ay}L${bx} ${by}" stroke="#66796e" stroke-width="6"/><path d="M${ax} ${ay}L${bx} ${by}" stroke="#e2e8e4" stroke-width="2"/>`
      if (type === 'R') {
        const scale = Math.min(1, (span - 12) / 80)
        s += `<g transform="translate(${mx} ${my}) rotate(${angle}) scale(${scale} 1)"><rect x="-40" y="-12" width="80" height="24" rx="9" fill="url(#ceramic)" stroke="#835528"/><path d="M-30 -12v24M30 -12v24" stroke="#815526" stroke-width="4"/></g>`
        if (span > 75) s += txt(mx, my + 5, id, '#381d0c', 14)
      } else {
        const on = dc.loads?.[i]?.amps > 0.0001,
          r = Math.min(21, span * 0.27)
        if (on) s += circle(mx, my, 65, 'url(#halo)')
        s +=
          circle(mx, my, r + 2, '#394c42') +
          circle(mx, my, r, on ? 'url(#lit)' : '#657f6d') +
          circle(mx - r * 0.28, my - r * 0.35, r * 0.22, '#ffffffa0')
      }
    }
  })
  ps.forEach((p, i) => {
    const id = board.parts[i >> 1].id,
      c = i === 1 ? '#192825' : color(id)
    if (selected === i) s += circle(x(p), y(p), 17, '#142721')
    s += circle(x(p), y(p), 12, '#26352f') + circle(x(p), y(p) - 1, 10.5, c)
    if (i < 2 || id[0] === 'D')
      s += txt(
        x(p),
        y(p) + 4,
        Lab.labels[id[0]][i % 2],
        i === 1 ? 'white' : '#14251b',
        14,
      )
    else s += circle(x(p), y(p) - 1, 4, '#fff')
  })
  if (probe)
    s += `<circle cx="${x(probe)}" cy="${y(probe)}" r="15" stroke="#075c69" stroke-width="4" fill="none"/>`
  for (const r of rows) {
    s += '<g role="row">'
    for (let i = 1; i <= n; i++) {
      const p = r + i,
        at = ps.indexOf(p),
        desc = p + (at < 0 ? ' empty' : ' ' + info.label(at))
      s += `<g data-hole="${p}" role="gridcell" tabindex="${cursor === p ? 0 : -1}" aria-label="${desc}"><title>${desc}</title><circle cx="${x(p)}" cy="${y(p)}" r="15" fill="transparent"/></g>`
    }
    s += '</g>'
  }
  svg.innerHTML = s

  $('readout').textContent = point
    ? point +
      ' · ' +
      (voltage(point) == null ? 'unresolved' : fmt(voltage(point)) + ' V')
    : 'Select a terminal'
}
function meter() {
  const current = dc.error ? null : dc.amps * 1000
  const val = probe ? voltage(probe) : current
  const max = probe
    ? board.parts[0].v
    : Math.max(10, Math.ceil(current / 10) * 10)
  const old = $('meter').querySelector('.scale div')?.style.width || '0%'
  $('meter').innerHTML =
    `<div class="display"><div class="line"><small>${probe ? 'PROBE ' + probe + ' / V1−' : 'SOURCE CURRENT'}</small><small>DC ⎓</small></div>
  <div class="line"><div class="digits">${val == null ? '— — —' : fmt(val)} <span>${probe ? 'V' : 'mA'}</span></div><span class="tiny">${dc.error ? 'FAULT' : val == null ? 'FLOAT' : fmt(dc.power * 1000, 2) + ' mW'}</span></div>
  <div class="scale"><div style="width:${old}"></div></div><div class="line"><small>0</small><small>${max} ${probe ? 'V' : 'mA'}</small></div></div>`
  const fill = $('meter').querySelector('.scale div')
  requestAnimationFrame(
    () =>
      (fill.style.width =
        Math.max(0, Math.min(100, (100 * (val || 0)) / max)) + '%'),
  )
}
function warnings() {
  if (dc.error) return [dc.error]
  let list = []
  if (dc.floating.length)
    list.push('Floating nets have no defined potential relative to V1−.')
  board.parts.forEach(({ id }, i) => {
    if (i > 0 && id[0] !== 'W' && info.net[2 * i] === info.net[2 * i + 1])
      list.push(id + ' is bypassed. Both pins share a net.')
    const v = dc.loads[i]
    if (!v) return
    if (id[0] === 'D' && v.drop < -0.01) list.push(id + ' is reverse biased.')
    if (id[0] === 'D' && v.amps > 0.02)
      list.push(id + ' exceeds the exercise limit of 20 mA.')
    if (id[0] === 'R' && v.watts > 0.25)
      list.push(id + ' exceeds the exercise limit of 250 mW.')
  })
  return list
}
function network() {
  const groups = [...info.groups]
  return groups
    .map(([net, indices], i) => {
      const volts = dc.volts?.get(net)
      return `<div class="reading"><div class="line"><button data-net="${indices[0]}">Trace N${i + 1}</button><b>${volts == null ? '—' : fmt(volts) + ' V'}</b></div><p>${indices.map((j) => info.label(j) + ' (' + occupied()[j] + ')').join(' · ')}</p></div>`
    })
    .join('')
}
// Incidence graph: one row per component and one vertical bus per net.
// A filled intersection is an electrical terminal. Crossings have no dots.
function graphView() {
  const groups = [...info.groups]
  const h = board.parts.length * 36 + 85
  const w = Math.max(330, groups.length * 40 + 104)
  const x = (i) => 92 + ((w - 120) * i) / Math.max(groups.length - 1, 1)
  const y = (i) => 55 + i * 36
  let s = ''
  groups.forEach(([net], i) => {
    const active = probe && netFor(probe) === net
    s += `<path d="M${x(i)} 26V${h - 35}" stroke="${active ? '#88f159' : '#73887f'}" stroke-width="${active ? 4 : 1.5}"/>`
    s += txt(x(i), 18, 'N' + (i + 1), active ? '#bcff75' : '#eef6ef', 12)
  })
  board.parts.forEach(({ id }, i) => {
    const a = x(groups.findIndex(([n]) => n === info.net[2 * i]))
    const b = x(groups.findIndex(([n]) => n === info.net[2 * i + 1]))
    const c = color(id)
    s += txt(30, y(i) + 5, id, '#f3fcf1', 14)
    s += `<path d="M54 ${y(i)}H${Math.max(a, b)}" stroke="${c}" stroke-width="2"/>`
    for (const [j, u] of [a, b].entries()) {
      const cy = y(i) + (a === b ? (j ? 8 : -8) : 0)
      s +=
        circle(u, cy, 8, c) +
        txt(u, cy + 4, Lab.labels[id[0]][j], '#081712', 11)
    }
  })
  return `<div class="incidence" tabindex="0"><svg role="img" aria-label="Component terminals on each electrical net, listed below" width="${w}" viewBox="0 0 ${w} ${h - 20}">${s}</svg></div><p>Dots mark pins on each vertical net. A jumper has both ends on one net. Trace a net below.</p>`
}

function readings() {
  return (
    `<h2>Electrical graph</h2>${graphView()}<h3>Net voltages</h3><p>Probe any strip relative to V1−. An unreferenced strip reads —.</p>
  ${network()}<h3>Branch readings</h3><p>Signed from pin 1 to 2 or A to K.</p>` +
    board.parts
      .map(({ id }, i) => {
        const m = dc.loads?.[i]
        if (!'RD'.includes(id[0])) return ''
        return `<div class="reading"><b>${id} &nbsp; ${m ? fmt(m.drop) + ' V · ' + ma(m.amps) + ' mA' : '—'}</b><p>${m ? fmt(m.watts * 1000) + ' mW' + (id[0] === 'D' ? (m.amps > 0.0001 ? ' · Lit' : ' · Dark') : '') : 'Unresolved'}</p></div>`
      })
      .join('') +
    (dc.error
      ? ''
      : `<p>Max. node imbalance ${dc.residual.toExponential(2)} A · LED glow above 0.1 mA. Leakage may round to zero.</p>`)
  )
}
const quizzes = [
  [
    'Why does A9 also work in place of D9?',
    [
      'Both touch the upper strip in column 9',
      'Every hole in row A is connected',
      'The LED ignores polarity',
    ],
    0,
    'A9 through E9 share a conductor. F9 starts a separate strip.',
  ],
  [
    'What would the midpoint read if R2 doubled to 2 kΩ?',
    ['1.667 V', '2.500 V', '3.333 V'],
    2,
    'The lower resistor gets 2/3 of the 5 V supply. Its voltage is 5 × 2000 / 3000.',
  ],
  [
    'If one 1 kΩ branch opened, what would the source supply?',
    ['6 mA', '3 mA', '1.5 mA'],
    1,
    'One branch remains across 3 V. Ohm’s law gives 3 / 1000 A.',
  ],
  [
    'Why is the simulated current tiny in reverse?',
    [
      'Resistance becomes zero',
      'The model includes 100 MΩ leakage',
      'The supply disconnects',
    ],
    1,
    'The forward term is zero below 1.8 V, but the leakage path remains. Reverse breakdown is outside this model.',
  ],
  [
    'Why is R5 current zero in the balanced bridge?',
    [
      'Its ends have equal potential',
      'It must be an open circuit',
      'The supply is shorted',
    ],
    0,
    'Both midpoint nets sit at 2.5 V. Their voltage difference is zero even though they are distinct nets.',
  ],
]
function quiz() {
  const [q, choices] = quizzes[index]
  return (
    '<div class="quiz"><small>Check your reasoning</small><h3>' +
    q +
    '</h3>' +
    choices
      .map((a, i) => '<button data-answer="' + i + '">' + a + '</button>')
      .join('') +
    '<p role="status" id="feedback"></p></div>'
  )
}
function preview(plan) {
  const svg = $('board')
  svg.querySelector('#route')?.remove()
  if (!plan) return
  const points = (p) => [
    79 + 56 * (col(p) - 1),
    69 + 31 * rows.indexOf(p[0]) + (rows.indexOf(p[0]) > 4 ? 49 : 0),
  ]
  let s = '<g id="route" pointer-events="none">'
  plan.forEach(({ from, to }, k) => {
    const [a, b] = points(from),
      [x, y] = points(to)
    const path =
      'M' +
      a +
      ' ' +
      b +
      'Q' +
      (a + x) / 2 +
      ' ' +
      (Math.min(b, y) - 35) +
      ' ' +
      x +
      ' ' +
      y
    s +=
      '<path d="' +
      path +
      '" stroke="white" stroke-width="7" fill="none"/><path class="route" d="' +
      path +
      '" stroke="#0d5f52" stroke-width="4" stroke-dasharray="7 4" fill="none"/>'
    s += circle(x, y, 14, '#0d5f52') + txt(x, y + 5, k + 1, 'white', 15)
  })
  svg.insertAdjacentHTML('beforeend', s + '</g>')
}

function diagnosis() {
  const issues = info.issues,
    problems = warnings()
  const warning = problems
    .map((w) => `<p class="warn signal">${w}</p>`)
    .join('')
  if (!board.goal)
    return (
      warning +
      `<h2>Design a reference</h2><p>Use Parts to place components. Connect the circuit you intend, check its readings, then save its connections here. Move a lead to test the diagnosis.</p><button class="primary wide" id="capture">Set reference</button><h3>Live netlist</h3>` +
      network()
    )
  if (!issues.length)
    return (
      warning +
      `<h2 class="ok">Connections match</h2><p>${problems.length ? 'The reference has electrical warnings. Review the model before drawing conclusions.' : 'All terminal pairs agree with the reference.'}</p>
  <p>${attempts} edits · ${hints} hints · ${ma(dc.amps || 0)} mA simulated draw</p>
  <button class="primary wide" id="next">${mode === 'challenge' ? 'New challenge' : mode === 'guided' ? 'Next lesson' : 'Return to design'}</button>${mode === 'guided' ? quiz() : ''}<h3>Verify the result</h3>` +
      network()
    )
  const target = solve({ ...board, parts: board.goal })
  const goalText = target.error
    ? 'Reference short'
    : ma(target.amps) + ' mA target'
  const hidden = mode === 'challenge' && level === 0
  const issue = issues[0]
  const a = occupied()[issue.i],
    b = occupied()[issue.j]
  let out =
    `<small class="warn">${issues.length} pair mismatch${issues.length > 1 ? 'es' : ''} · ${goalText}</small><h2>${hidden ? 'Find the fault' : dc.error ? 'Supply short' : issue.text.includes('bridged') ? 'Unexpected bridge' : 'Open connection'}</h2>` +
    warning
  if (hidden)
    return (
      out +
      `<p>Match the intended nets below. Trace the actual connections with Probe or Measure. The current alone can be misleading.</p><button class="wide" id="hint1">Reveal a fault</button>` +
      targetList()
    )
  out += `<div class="signal warn"><strong>${issue.text}</strong><p>Check ${a} and ${b}. ${issue.text.includes('bridged') ? 'These terminals must stay separate.' : 'These terminals should share a conducting path.'}</p></div>`
  if (issues.length > 1)
    out +=
      '<details><summary>All mismatched pairs</summary>' +
      issues.map((f) => '<p>' + f.text + '</p>').join('') +
      '</details>'
  if (mode === 'challenge' && level < 2)
    return (
      out +
      '<button class="wide" id="hint2">Show ranked repairs</button>' +
      targetList()
    )
  if (!search) search = repairs(board)
  out += `<small>${search.exact ? 'Minimum edits' : 'Limited search'} · ${search.tested.toLocaleString()} tested</small>`
  if (!search.exact)
    out +=
      '<p>Search stopped at two edits or 60,000 candidates. These verified routes may have shorter alternatives.</p>'
  out += search.plans
    .map((plan, k) => {
      const changed = clone(board)
      plan.forEach((m) => (changed.parts[m.idx >> 1].p[m.idx % 2] = m.to))
      const forecast = solve(changed)
      const m = plan[0],
        term = info.label(m.idx)
      const destination = +m.to.slice(1)
      const mates = occupied()
        .map((p, i) =>
          strip(p) === strip(m.to) && !plan.some((x) => x.idx === i)
            ? info.label(i)
            : null,
        )
        .filter(Boolean)
      return `<div class="plan"><b>${k + 1} &nbsp; ${plan.map((x) => info.label(x.idx) + ' ' + x.from + ' → ' + x.to).join(' · ')}</b>
    <p>${term} moves to ${strip(m.to) % 2 ? 'lower' : 'upper'} strip ${destination}${mates.length ? ' with ' + mates.join(', ') : ''}. ${forecast.error ? 'Short in reference' : ma(forecast.amps) + ' mA after repair.'}</p>
    <div class="row"><button data-preview="${k}" aria-label="Trace repair ${k + 1}">Trace</button><button class="${k === 0 ? 'primary' : ''}" data-plan="${k}">Apply ${plan.length} edit${plan.length === 1 ? '' : 's'}</button></div></div>`
    })
    .join('')
  return out + targetList()
}
function targetList() {
  const sets = new Map()
  info.target.forEach((n, i) => {
    if (board.parts[i >> 1].id[0] === 'W') return
    if (!sets.has(n)) sets.set(n, [])
    sets.get(n).push(info.label(i))
  })
  return (
    '<h3>Intended nets</h3>' +
    [...sets.values()]
      .map((g) => '<div class="reading mono">' + g.join(' ─ ') + '</div>')
      .join('')
  )
}
const value = (p) =>
  ({ V: p.v + ' V', R: p.v + ' Ω', D: 'LED', W: 'Jumper' })[p.id[0]]
function partsPanel() {
  const edit = mode === 'free' && !board.goal
  const controls = edit
    ? '<div class="row"><button id="add" class="primary">+ Add part</button><button id="resize">Resize board</button></div><button id="capture" class="wide">Set reference</button>'
    : mode === 'free'
      ? '<button id="unlock">Clear reference to edit values</button>'
      : '<p>Move any lead. To change values or add parts, choose Design to copy this board.</p>'
  return (
    `<h2>Parts & pins</h2>${controls}` +
    board.parts
      .map(
        (p, i) =>
          `<div class="part line"><div><b><i class="dot" style="background:${color(p.id)}"></i>${p.id} · ${value(p)}</b><p>${p.p.join(' → ')}</p></div><button data-edit="${i}">Edit ${p.id}</button></div>`,
      )
      .join('')
  )
}
function render(note = '', keep = false) {
  info = inspect(board)
  dc = solve(board)
  $('number').textContent =
    mode === 'challenge'
      ? 'SEED ' + seed + '  /  ' + attempts + ' EDITS  /  ' + hints + ' HINTS'
      : mode === 'free'
        ? 'CUSTOM BOARD  /  ' +
          (board.goal ? 'REFERENCE LOCKED' : 'FREE PLACEMENT')
        : 'EXERCISE 0' + (index + 1) + '  /  05'
  $('title').textContent = mode === 'free' ? 'Design bench' : lessons[index][0]
  $('mission').textContent =
    mode === 'free'
      ? 'Choose Parts to edit your circuit. Set a reference to diagnose later changes.'
      : lessons[index][1]
  for (const id of [
    'guided',
    'challenge',
    'free',
    'debug',
    'measure',
    'build',
    'move',
    'probe',
  ])
    pressed(id, [mode, tab, tool].includes(id))
  $('lesson').hidden = mode !== 'guided'
  $('lesson').selectedIndex = index
  $('newround').hidden = mode !== 'challenge'
  $('blank').hidden = mode !== 'free'
  $('size').textContent = board.size * 10 + ' CONTACTS'
  $('undo').disabled = !past.length
  $('redo').disabled = !future.length
  $('supply').textContent = 'V1  /  ' + board.parts[0].v + ' V'
  $('zoom').textContent = zoom ? 'Fit −' : 'Zoom +'
  draw()
  meter()
  $('rack').innerHTML = board.parts
    .map(
      (p, i) =>
        `<button data-edit="${i}" aria-label="Edit ${p.id}, ${value(p)}"><i style="background:${color(p.id)}"></i>${p.id} · ${value(p)}</button>`,
    )
    .join('')
  const panel = $('panel')
  panel.innerHTML =
    tab === 'build'
      ? partsPanel()
      : tab === 'measure'
        ? warnings()
            .map((w) => '<p class="signal warn">' + w + '</p>')
            .join('') + readings()
        : diagnosis()
  if (!keep) panel.scrollTop = 0
  $('brief').textContent = dc.error
    ? 'Supply short'
    : !board.goal
      ? 'Design mode'
      : !info.issues.length
        ? '✓ Matched'
        : info.issues.length +
          ' pair mismatch' +
          (info.issues.length > 1 ? 'es' : '')
  $('brief').className = dc.error || info.issues.length ? 'attention' : ''
  const status = dc.error
    ? 'Supply short. '
    : board.goal && !info.issues.length
      ? 'Reference matched. '
      : ''
  notice(
    note ||
      status +
        (tool === 'move'
          ? 'Select a coloured endpoint, then an empty hole.'
          : 'Select a hole to trace its net and read voltage.'),
  )
}
function clearPick() {
  selected = -1
  probe = ''
  cursor = 'B1'
  tool = 'move'
  search = null
}
function start(b, nextMode, nextTab = 'debug') {
  board = validate(b)
  original = clone(board)
  mode = nextMode
  tab = nextTab
  past = []
  future = []
  attempts = 0
  level = 0
  hints = 0
  clearPick()
  render()
}
function change(next, edits = 1, message = '') {
  const checked = validate(next)
  past.push(board)
  if (past.length > 100) past.shift()
  future = []
  board = checked
  attempts += edits
  clearPick()
  render(message)
}
function restore(src, dest) {
  if (!src.length) return
  dest.push(board)
  board = src.pop()
  clearPick()
  render()
}
function pick(p) {
  preview(null)
  cursor = p
  const at = occupied().indexOf(p)
  if (tool === 'probe') {
    probe = p
    draw()
    meter()
    if (tab === 'measure')
      $('panel').querySelector('.incidence').outerHTML =
        graphView().split('<p>')[0]
    notice(
      'Probe ' +
        p +
        ' · ' +
        (voltage(p) == null
          ? 'No referenced voltage.'
          : fmt(voltage(p)) + ' V relative to V1−.'),
    )
  } else if (selected < 0) {
    if (at < 0)
      return notice(
        'Choose a component endpoint first. Probe can inspect empty holes.',
      )
    selected = at
    draw()
    notice(
      info.label(at) +
        ' at ' +
        p +
        ' selected. Choose an empty hole. Tap again to cancel.',
    )
  } else if (selected === at) {
    selected = -1
    draw()
    notice('Selection cancelled.')
  } else if (at >= 0)
    notice('Occupied by ' + info.label(at) + '. Choose a free hole.')
  else {
    const next = clone(board)
    next.parts[selected >> 1].p[selected % 2] = p
    change(next)
    cursor = p
  }
}
function focusCell(p) {
  const old = $('board').querySelector('[tabindex="0"]')
  if (old) old.setAttribute('tabindex', '-1')
  const cell = $('board').querySelector('[data-hole="' + p + '"]')
  cell.setAttribute('tabindex', '0')
  cell.focus()
}
$('board').onclick = (e) => {
  const p = e.target.closest('[data-hole]')?.dataset.hole
  if (p) pick(p)
}
$('board').onkeydown = (e) => {
  const p = e.target.closest('[data-hole]')?.dataset.hole
  if (!p) return
  let r = rows.indexOf(p[0]),
    c = col(p)
  switch (e.key) {
    case 'ArrowUp':
      r--
      break
    case 'ArrowDown':
      r++
      break
    case 'ArrowLeft':
      c--
      break
    case 'ArrowRight':
      c++
      break
    case 'Enter':
    case ' ':
      pick(p)
      break
    case 'Escape':
      selected = -1
      probe = ''
      render()
      break
    default:
      return
  }
  e.preventDefault()
  cursor =
    rows[Math.min(9, Math.max(0, r))] + Math.min(board.size, Math.max(1, c))
  focusCell(cursor)
}
function dialog(title, html) {
  $('dtitle').textContent = title
  $('content').innerHTML = html
  $('error').textContent = ''
  $('dialog').showModal()
}
function form(title, html, fn, submit = 'Save') {
  dialog(
    title,
    '<form>' +
      html +
      '<button class="primary wide">' +
      submit +
      '</button></form>',
  )
  $('content').querySelector('form').onsubmit = (e) => {
    e.preventDefault()
    try {
      fn(Object.fromEntries(new FormData(e.target)))
      $('dialog').close()
    } catch (err) {
      $('error').textContent = err.message
    }
  }
}
function edit(i) {
  const existing = board.parts[i],
    isNew = !existing,
    custom = mode === 'free' && !board.goal
  const available = holeList(board.size).filter(
    (p) => !occupied().includes(p) || existing?.p.includes(p),
  )
  const p = existing || { id: 'W', v: 0, p: available.slice(0, 2) }
  const holes = (k) =>
    `<label>Pin ${existing ? Lab.labels[p.id[0]][k] : k + 1}<select name="p${k}">${available.map((a) => '<option ' + (a === p.p[k] ? 'selected' : '') + '>' + a + '</option>').join('')}</select></label>`
  form(
    isNew ? 'Add component' : 'Edit ' + p.id,
    `
    ${isNew ? '<label>Component<select name="type"><option value="W">Jumper</option><option value="R">Resistor</option><option value="D">LED (1 = A, 2 = K)</option></select></label>' : '<p>' + value(p) + '</p>'}
    <div class="row">${holes(0)}${holes(1)}</div>
    <label id="val" ${!custom || !'RV'.includes(p.id[0]) ? 'hidden' : ''}>${i === 0 ? 'Supply (0.1–5 V)' : 'Resistance (10–1,000,000 Ω)'}<input type="number" step="any" name="v" value="${p.v || 330}"></label>
    ${custom && i > 0 ? '<button type="button" id="remove">Remove ' + p.id + '</button>' : ''}`,
    (d) => {
      const next = clone(board)
      const type = d.type || p.id[0]
      let id = p.id
      if (isNew) {
        let j = 1
        while (next.parts.some((x) => x.id === type + j)) j++
        id = type + j
      }
      const part = {
        id,
        p: [d.p0, d.p1],
        v: custom && 'RV'.includes(type) ? Number(d.v) : p.v,
      }
      if (isNew) next.parts.push(part)
      else next.parts[i] = part
      change(next, part.p.filter((a, k) => a !== p.p[k]).length)
    },
  )
  if (isNew)
    $('content').querySelector('select').onchange = (e) =>
      ($('val').hidden = e.target.value !== 'R')
  if ($('remove'))
    $('remove').onclick = () => {
      const next = clone(board)
      next.parts.splice(i, 1)
      change(next, 0)
      $('dialog').close()
    }
}
$('close').onclick = () => $('dialog').close()
$('guide').onclick = () =>
  dialog(
    'Read the bench',
    `
<h3>1 · Trace a net</h3><p>Each column connects A through E and separately F through J. Wires join strips. Crossings do not connect. Choose Probe and tap a hole. Green shows every hole sharing its voltage through ideal wires.</p>
<h3>2 · Predict a reading</h3><p>For the divider, 5 V across two 1 kΩ resistors gives 2.5 mA. The midpoint should read 2.5 V. Try the same circuit with an open return.</p>
<h3>3 · Repair by reasoning</h3><p>Move one end at a time. In Diagnose, alternatives prefer fewer edits, then jumper moves and shorter travel. Equivalent holes count. Challenge hides the suggestions until you ask. Selecting a different lesson starts over. Export first to keep work.</p>
<h3>4 · Make a puzzle</h3><p>In Design, edit parts and lock the good reference. Introduce faults, export JSON and import on another device. Undo retains the last 100 board edits for this session.</p>
<h3>Keyboard & limits</h3><p>Tab to the board, navigate with arrows and press Enter twice to move. Escape cancels. Parts also accepts precise coordinates. Use Zoom for larger targets.</p>
<p>Ideal wires and one DC supply. LEDs use a 1.8 V knee, 20 Ω slope and 100 MΩ leakage. No thermal effects, breakdown, timing, batteries or physical verification. Overload flags are exercise thresholds. Never use this model to approve hardware.</p>`,
  )
$('save').onclick = () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(board, null, 2)], { type: 'application/json' }),
  )
  a.download = 'Faraday-Live.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
$('open').onclick = () => {
  form(
    'Import board',
    '<p>Load a Faraday-Live v2 JSON board. Import replaces the current session. Files stay on-device.</p><input aria-label="Choose board file" id="file" type="file" accept=".json"><label>Board JSON<textarea name="json" maxlength="32768"></textarea></label>',
    (d) => {
      let data
      try {
        data = JSON.parse(d.json)
      } catch {
        throw Error('Invalid JSON. Check the file or paste a complete board.')
      }
      const b = validate(data)
      if (b.goal && solve({ ...b, parts: b.goal }).error)
        throw Error('Reference has an invalid electrical state.')
      start(b, 'free')
    },
    'Load board',
  )
  $('file').onchange = async (e) => {
    const f = e.target.files[0]
    $('content').querySelector('textarea').value = ''
    if (!f) return
    if (f.size > 32768)
      return ($('error').textContent = 'Choose a file under 32 KiB.')
    try {
      $('content').querySelector('textarea').value = await f.text()
      $('error').textContent = ''
    } catch {
      $('error').textContent = 'Could not read this file.'
    }
  }
}
function guided(i) {
  index = i
  start(lesson(i), 'guided')
}
function randomize(v) {
  seed = v
  const result = challenge(seed)
  index = result.i
  start(result.b, 'challenge')
}
$('lesson').innerHTML = lessons
  .map(([t], i) => '<option>0' + (i + 1) + ' · ' + t + '</option>')
  .join('')
$('lesson').onchange = (e) => guided(e.target.selectedIndex)
$('guided').onclick = () => guided(index)
$('challenge').onclick = () => randomize(Math.floor(Math.random() * 100000))
$('newround').onclick = () =>
  form(
    'Replay a seed',
    '<label>Challenge number<input required name="seed" type="number" min="0" max="999999" value="' +
      Math.floor(Math.random() * 100000) +
      '"></label>',
    (d) => randomize(+d.seed),
    'Start challenge',
  )
$('free').onclick = () => {
  if (mode !== 'free') start({ ...board, goal: null }, 'free', 'build')
}
$('blank').onclick = () =>
  start(design([['V1', 'A1', 'J12', 3.3]]), 'free', 'build')
$('undo').onclick = () => restore(past, future)
$('redo').onclick = () => restore(future, past)
$('reset').onclick = () => start(original, mode, tab)
$('zoom').onclick = () => {
  zoom = !zoom
  render()
}
for (const id of ['debug', 'measure', 'build'])
  $(id).onclick = () => {
    tab = id
    if (tab === 'measure') {
      selected = -1
      tool = 'probe'
    }
    if (tab === 'debug') {
      probe = ''
      tool = 'move'
    }
    render()
  }
for (const id of ['move', 'probe'])
  $(id).onclick = () => {
    tool = id
    selected = -1
    probe = ''
    render()
  }
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button')
  if (!btn) return
  const { edit: part, net, plan } = btn.dataset
  if (btn.dataset.answer != null) {
    const correct = +btn.dataset.answer === quizzes[index][2]
    $('feedback').className = correct ? 'ok' : 'warn'
    $('feedback').textContent = correct
      ? 'Correct. ' + quizzes[index][3]
      : 'Try again. ' + quizzes[index][3]
    return
  }
  if (btn.dataset.preview != null) {
    const steps = search.plans[+btn.dataset.preview]
    preview(steps)
    notice(
      'Preview only · ' +
        steps.map((m, i) => i + 1 + '. ' + m.from + ' → ' + m.to).join('  /  '),
    )
    $('mat').scrollIntoView({ block: 'nearest' })
    return
  }
  if (part != null) return edit(+part)
  if (net != null) {
    tool = 'probe'
    selected = -1
    probe = occupied()[+net]
    render('', true)
    $('mat').scrollIntoView({ block: 'nearest' })
  }
  if (plan != null) {
    const steps = search.plans[+plan],
      next = clone(board)
    steps.forEach((m) => (next.parts[m.idx >> 1].p[m.idx % 2] = m.to))
    change(next, steps.length)
    $('mat').scrollIntoView({ block: 'nearest' })
  }
  switch (btn.id) {
    case 'add':
      edit(-1)
      break
    case 'resize':
      form(
        'Resize board',
        '<label>Columns (6–30)<input required type="number" name="n" min="6" max="30" value="' +
          board.size +
          '"></label><p>Move any pins beyond the new boundary first.</p>',
        (d) => change({ ...board, size: +d.n }, 0),
      )
      break
    case 'capture':
      if (dc.error)
        return dialog(
          'Reference blocked',
          '<p>Resolve the supply short before saving a reference.</p>',
        )
      tab = 'debug'
      change({ ...board, goal: clone(board.parts) }, 0)
      break
    case 'unlock':
      change({ ...board, goal: null }, 0)
      break
    case 'hint1':
    case 'hint2':
      level++
      hints++
      render()
      break
    case 'next':
      if (mode === 'guided') guided((index + 1) % lessons.length)
      else if (mode === 'challenge') randomize((seed + 1) % 1000000)
      else {
        tab = 'build'
        change({ ...board, goal: null }, 0)
      }
      break
  }
})
guided(0)
