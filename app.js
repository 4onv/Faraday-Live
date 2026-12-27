const $=id=>document.getElementById(id)
const colors=['#e74b35','#087bdb','#7847cf']
const names=['Red','Blue','Violet']
let wires,selected=-1,historyStack=[],plan
const x=p=>82+36*(Number(p.slice(1))-1)
const y=p=>87+29*rows.indexOf(p[0])+(rows.indexOf(p[0])>=5?52:0)
function label(x,y,t,c='#414f52',s=13) {
  return `<text x="${x}" y="${y}" fill="${c}" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="${s}">${t}</text>`
}
function dot(x,y,r,c) {return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`}
function board(state) {
  let svg=`<defs>
    <linearGradient id="plastic" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#d8dfdd"/></linearGradient>
    <radialGradient id="light"><stop stop-color="#eaff9d"/><stop offset=".7" stop-color="#97ef23"/><stop offset="1" stop-color="#50ac16"/></radialGradient>
    <radialGradient id="glow"><stop stop-color="#b2ff32"/><stop offset="1" stop-color="#a5fc21" stop-opacity="0"/></radialGradient>
    </defs>
    <rect x="22" y="42" width="516" height="402" rx="18" fill="#85938f"/>
    <rect x="22" y="35" width="516" height="402" rx="18" fill="url(#plastic)"/>
    <rect x="23" y="225" width="514" height="24" fill="#a9b6b5"/>
    <rect x="23" y="230" width="514" height="19" fill="#c7d1d0"/>`
  for(let i=1;i<=12;i++) for(const h of [61,422]) svg+=label(x('A'+i),h,i)
  for(const r of rows) for(const a of [45,515]) svg+=label(a,y(r+'1')+5,r)
  const lit=selected<0?[]:state.connected(wires[selected])
  for(const p of pins) {
    const a=x(p),b=y(p)
    if(lit.includes(p)) svg+=`<rect x="${a-13}" y="${b-14.5}" width="26" height="29" fill="#bcfa65"/>`
    svg+=dot(a,b,8,'#c0cbc9')+dot(a,b,5,'#364348')
  }
  // Fixed components
  svg+=`<path d="M190 145 H298 M370 203 V284" stroke="#657374" stroke-width="5"/>
    <rect x="209" y="134" width="70" height="22" rx="8" fill="#eac291" stroke="#aa8053"/>
    <path d="M221 134v22 M231 134v22" stroke="#9c431e" stroke-width="6"/>
    <path d="M242 134v22" stroke="#603213" stroke-width="6"/><path d="M267 134v22" stroke="#b68d18" stroke-width="5"/>`
  svg+=label(244,244,'R1 · 330Ω')+label(422,243,'LED','#364348',15)
  svg+=dot(82,87,13,'#b42c19')+label(82,93,'+','white',20)+dot(478,400,13,'#202832')+label(478,406,'−','white',20)
  if(state.ok) svg+=dot(370,239,63,'url(#glow)')
  svg+=dot(370,239,21,'#435652')+dot(370,238,18,state.ok?'url(#light)':'#748880')+dot(364,231,5,'#ffffff99')
  for(let i=0;i<6;i+=2) {
    const a=wires[i],b=wires[i+1],bend=i===4?50:(i===0?-21:-31)
    const path=`M${x(a)} ${y(a)} C${x(a)} ${y(a)+bend} ${x(b)} ${y(b)+bend} ${x(b)} ${y(b)}`
    svg+=`<path d="${path}" stroke="#11202733" transform="translate(2 4)" stroke-width="10" fill="none"/><path d="${path}" stroke="${colors[i/2]}" stroke-width="8" fill="none"/>`
  }
  wires.forEach((p,i)=>{
    if(selected===i) svg+=dot(x(p),y(p),15,'#15241c')
    svg+=dot(x(p),y(p),11,colors[i>>1])+dot(x(p),y(p),4,'white')
  })
  for(const p of pins) {
    const idx=wires.indexOf(p)
    svg+=`<g data-pin="${p}" role="button" aria-label="${idx<0?'Hole':names[idx>>1]+' end'} ${p}" tabindex="${idx<0?-1:0}"><title>${p} · ${strip(p)}</title><circle class="hit" r="14" cx="${x(p)}" cy="${y(p)}" fill="transparent"/></g>`
  }
  $('board').innerHTML=svg
}
function render(note='') {
  const state=analyze(wires), n=state.faults.length
  plan=repair(wires)
  board(state)
  $('undo').disabled=!historyStack.length
  $('hint').textContent=note || (selected<0?'Tap a coloured wire end to trace its connections.':wires[selected]+' selected · Green holes share this net. Choose an empty hole.')
  const m=plan[0]
  $('report').innerHTML=`<span class="badge ${n?'':'good'}">${n?n+' issue'+(n===1?'':'s'):'✓ Verified'}</span>
  <h2>${state.faults[0] || 'LED connected'}</h2>
  <p>${n?state.faults.slice(1).map(f=>f+'. ').join('')+(m?`${names[m.idx>>1]} ends at ${m.from}. Move it to ${m.to} to share the ${strip(m.dest)} strip with ${m.dest}.`:'Reset to free a blocked strip.'):'All three links match the series circuit. Try moving one end across the centre gap.'}</p>`
  $('fix').textContent=m?`Move ${m.from} → ${m.to}`:(n?'Reset circuit':'Next example →')
  const titles=['+','R1','LED','−']
  let g=''
  titles.forEach((t,i)=>{
    const a=27+i*85
    if(i<3) g+=`<path d="M${a+20} 32h45" stroke="${state.links[i]?'#348960':'#cf4a24'}" stroke-width="3" stroke-dasharray="${state.links[i]?'none':'5 4'}"/>`
    g+=dot(a,32,21,'#192528')+label(a,37,t,'white',14)
  })
  $('graph').innerHTML='<svg viewBox="0 0 310 65" aria-label="Required series connections">'+g+'</svg>'
  $('checks').innerHTML=state.links.map((ok,i)=>`<div class="check"><span>${fixed[2*i]} → ${fixed[2*i+1]}</span><b style="color:${ok?'#177550':'#b23a16'}">${ok?'✓ Joined':'× Open'}</b></div>`).join('')
  $('wires').innerHTML=colors.map((c,i)=>`<div class="pair"><i style="background:${c}"></i>${[2*i,2*i+1].map(k=>`<select aria-label="${names[i]} end ${k%2+1}" data-index="${k}">${pins.map(p=>`<option ${wires[k]===p?'selected':fixed.includes(p)||wires.includes(p)?'disabled':''}>${p}</option>`).join('')}</select>`).join(' → ')}</div>`).join('')
}
function move(i,p) {
  if(fixed.includes(p)||wires.includes(p)) {render('Occupied hole · Choose a free hole or tap the selected end to cancel.');return}
  historyStack.push([...wires])
  wires[i]=p
  selected=-1
  render()
}
function pick(e) {
  const p=e.target.closest('[data-pin]')?.dataset.pin
  if(!p) return
  if(selected>=0 && wires[selected]!==p) return move(selected,p)
  selected=selected>=0?-1:wires.indexOf(p)
  render(selected<0 && !wires.includes(p)?'Select a coloured wire end first.':'')
}
$('board').onclick=pick
$('board').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){ e.preventDefault();pick(e) }}
$('wires').onchange=e=>move(+e.target.dataset.index,e.target.value)
$('lab').innerHTML=labs.map(([name],i)=>`<option>0${i+1} · ${name}</option>`).join('')
function reset(){wires=example($('lab').selectedIndex);selected=-1;historyStack=[];render()}
$('lab').onchange=$('reset').onclick=reset
$('fix').onclick=()=>{
  if(plan.length) return move(plan[0].idx,plan[0].to)
  if(analyze(wires).ok) $('lab').selectedIndex=($('lab').selectedIndex+1)%labs.length
  reset()
}
$('undo').onclick=()=>{wires=historyStack.pop();selected=-1;render()}
$('help').onclick=()=>document.querySelector('dialog').showModal()
reset()
