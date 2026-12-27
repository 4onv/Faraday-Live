// A–E and F–J are separate five-hole strips in each column.
const rows = 'ABCDEFGHIJ'
const strip = pin => (rows.indexOf(pin[0]) < 5 ? 'upper ' : 'lower ') + pin.slice(1)
const pins = [...rows].flatMap(r => Array.from({length:12}, (_,i)=>r+(i+1)))
const fixed = ['A1','C4','C7','E9','F9','J12']
const target = ['B1','B4','D7','D9','H9','H12']
const labs = [
  ['One hole off', 'D8', 3],
  ['Broken return', 'H10', 4],
  ['Bypassed resistor', 'B7', 0],
  ['Supply short', 'F12', 1],
  ['Working reference', 'D9', 3]
]
function example(i) {
  const w = [...target]
  w[labs[i][2]] = labs[i][1]
  return w
}
function analyze(w) {
  if (w.length!==6 || w.some(p=>!pins.includes(p)) || new Set([...fixed,...w]).size!==12)
    throw Error('Use six distinct, unoccupied holes.')
  const parent = new Map()
  function find(x) {
    return parent.has(x) ? find(parent.get(x)) : x
  }
  for(let i=0;i<w.length;i+=2) {
    const a=find(strip(w[i])), b=find(strip(w[i+1]))
    if(a!==b) parent.set(a,b)
  }
  const net = fixed.map(p=>find(strip(p)))
  const links = [0,2,4].map(i=>net[i]===net[i+1])
  const faults = []
  if(net[0]===net[5]) faults.push('Supply short')
  if(net[1]===net[2]) faults.push('Resistor shorted')
  if(net[3]===net[4]) faults.push('LED shorted')
  for(let i=0;i<6;i++) for(let j=i+1;j<6;j++)
    if(net[i]===net[j] && (i>>1)!==(j>>1) && !faults.length) faults.push('Unexpected bridge')
  links.forEach((ok,i)=>{ if(!ok) faults.push(['Open feed','Open LED path','Open return'][i]) })
  const connected = p=>pins.filter(q=>find(strip(p))===find(strip(q)))
  return {links,faults,connected,ok:!faults.length}
}
// Find a minimum number of endpoint moves for the three required links.
// With exactly three wires, each must serve one terminal pair.
function repair(w) {
  if(analyze(w).ok) return []
  let best
  function search(i,left,plan) {
    if(best && plan.length>=best.length) return
    if(i===6) { best=plan; return }
    for(const a of left) for(const b of [a,a+1]) {
      const next=[...plan]
      let possible=true
      for(const k of [0,1]) {
        const idx=i+k, dest=fixed[k ? (b^1) : b]
        if(strip(w[idx])===strip(dest)) continue
        const options=pins.filter(p=>strip(p)===strip(dest) && ![...fixed,...w].includes(p))
        options.sort((p,q)=>Math.abs(rows.indexOf(p[0])-rows.indexOf(w[idx][0]))-Math.abs(rows.indexOf(q[0])-rows.indexOf(w[idx][0])))
        if(!options.length) { possible=false; break }
        next.push({idx,from:w[idx],to:options[0],dest})
      }
      if(possible) search(i+2,left.filter(v=>v!==a),next)
    }
  }
  search(0,[0,2,4],[])
  return best || []
}
if(typeof module!=='undefined') module.exports={pins,fixed,example,analyze,repair,strip}
