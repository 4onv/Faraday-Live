const assert=require('node:assert/strict')
const {pins,fixed,example,analyze,repair}=require('./circuit')
const faults=['Open LED path','Open return','Resistor shorted','Supply short']
faults.forEach((name,i)=>assert.equal(analyze(example(i)).faults[0],name))
assert(analyze(example(4)).ok)
assert.throws(()=>analyze(['A1',...example(4).slice(1)]))
assert.throws(()=>analyze(['Z1',...example(4).slice(1)]))
assert.throws(()=>analyze(Array(6).fill('A2')))
let count=0
for(let i=0;i<6;i++) for(const p of pins){
 const w=example(4)
 if([...w,...fixed].includes(p))continue
 w[i]=p
 const changes=repair(w)
 assert(changes.length<=1)
 for(const m of changes) w[m.idx]=m.to
 assert(analyze(w).ok)
 count++
}
let seed=192
for(let j=0;j<300;j++){
 const pool=pins.filter(p=>!fixed.includes(p))
 const w=Array.from({length:6},()=>pool.splice((seed=seed*16807%2147483647)%pool.length,1)[0])
 for(let step=0;step<6&&!analyze(w).ok;step++){
  const m=repair(w)[0]
  w[m.idx]=m.to
 }
 assert(analyze(w).ok)
}
console.log(count,'single moves, 300 shuffled boards, five examples and invalid inputs passed')
