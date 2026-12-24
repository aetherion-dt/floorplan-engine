const el=id=>document.getElementById(id)
const names={'3.00':'Entrance','3.01':'MK','3.02':'Toilet','3.03':'Living room','3.05':'Hall','3.06':'Bedroom 1','3.08':'Bathroom','3.09':'Utility'}
const saved='Stored IFC extract · Retrieved 2026-12-21 04:56 UTC'
let edges,timer,path,index,limit
const extractHash='f0e6aca7c0b4b9578ca55b06c370fb3291e394e7c116932877ae87802568ebe1'
async function sha256(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}
async function checkedExtract(records){
  const json=JSON.stringify(records)
  if(await sha256(new TextEncoder().encode(json))!==extractHash) throw Error('Extract mismatch')
  return JSON.parse(json)
}
let storedIssue=''
function diagnostic(message=''){
  const box=el('diagnostic')
  box.hidden=!message
  box.textContent=message
}
async function loadStored(){
  el('refresh').disabled=true
  el('source').textContent='Checking stored design record…'
  reset()
  try{
    edges=await checkedExtract(storedEdges)
    el('source').textContent=saved+' · Checksum matched'
  }catch(error){
    el('source').textContent='Stored extract unverifiable · No active record'
    diagnostic(typeof storedEdges==='undefined'?'Stored file missing or unreadable. Restore the snapshot or fetch the public IFC.':
      error.message==='Extract mismatch'?'Stored checksum mismatch. Restore the original snapshot or fetch the public IFC.':
      'Local verification unavailable. Check browser support for Web Crypto in a secure context.')
  }
  storedIssue=el('diagnostic').textContent
  el('refresh').disabled=false
  reset()
}
for(const id of ['start','end']){
  for(const [key,name] of Object.entries(names)) el(id).add(new Option(key+' '+name,key))
  el(id).value=id==='start'?'3.06':'3.01'
  el(id).onchange=reset
}
function finish(message,failed=false){
  clearInterval(timer)
  el('result').className=failed?'fail':''
  el('result').textContent=message
  el('next').disabled=true
}
// Integer tenths keep inclusive boundaries stable even at 0.1 mm.
function assessDoor(edge){
  const nominal=edge.width*10-limit*10
  const spread=Number(el('error').value)*20
  const low=nominal-spread,high=nominal+spread
  const state=high<0?'fail':low<0?'review':'pass'
  return {edge,nominal,low,high,state}
}
function showImpact(gains,count,multiple){
  const panel=el('impact')
  const heading=document.createElement('strong')
  heading.textContent='One-door scenarios · modeled widths'
  panel.replaceChildren(heading)
  const ranked=[...gains.values()].sort((a,b)=>b.rooms.length-a.rooms.length||a.extra-b.extra)
  for(const {edge,extra,rooms} of ranked){
    const row=document.createElement('p')
    row.textContent='#'+edge.id+' ('+edge.a+' ↔ '+edge.b+') · +'+extra/10+' mm → '+
      count+' to '+(count+rooms.length)+' destinations meet the width range. New routes to '+rooms.join(', ')
    panel.append(row)
  }
  if(!ranked.length) panel.append(document.createElement('br'),multiple?
    'No single door resolves a remaining route.':'No widening needed for recorded routes.')
  if(multiple) panel.append(document.createElement('br'),multiple+(multiple===1?' destination needs':' destinations require')+' changes at multiple doors.')
}
function showPriority(candidates){
  const panel=el('priority')
  panel.className=candidates.size?'review':''
  if(!candidates.size){
    panel.textContent='No destinations with uncertain width outcomes.'
    return
  }
  const peak=Math.max(...Array.from(candidates.values(),item=>item.rooms.length))
  const lines=['Check first · most shared uncertain doors']
  for(const {edge,rooms} of candidates.values()){
    if(rooms.length!==peak) continue
    lines.push('#'+edge.id+' ('+edge.a+' ↔ '+edge.b+') · '+peak+
      (peak===1?' destination':' destinations')+' — '+rooms.join(', '))
  }
  lines.push('Other doors may still need checking. Counts can overlap.')
  panel.textContent=lines.join('\n')
}
function compareDestinations(){
  const start=el('start').value
  const labels={pass:'Meets',review:'Sensitive',fail:'Short'}
  const gains=new Map(),candidates=new Map()
  let count=0,multiple=0
  for(const [id,name] of Object.entries(names)){
    if(id===start) continue
    const route=findRoute(edges,start,id)
    const button=document.createElement('button')
    button.dataset.room=id
    button.setAttribute('aria-pressed',id===el('end').value)
    button.textContent=id+' '+name+'\n'
    if(route?.length){
      const checks=route.map(assessDoor)
      // A single change helps only when all other doors meet the lower bound.
      const blockers=checks.filter(check=>check.low<0)
      if(blockers.length===1){
        const {edge,low}=blockers[0]
        if(!gains.has(edge.id)) gains.set(edge.id,{edge,extra:-low,rooms:[]})
        gains.get(edge.id).rooms.push(id)
      }else if(blockers.length>1) multiple++
      const worst=checks.reduce((a,b)=>a.low<=b.low?a:b)
      if(worst.state==='pass') count++
      // A definite shortage elsewhere makes this route ineligible for triage.
      if(worst.state==='review'){
        for(const {edge} of blockers){
          if(!candidates.has(edge.id)) candidates.set(edge.id,{edge,rooms:[]})
          candidates.get(edge.id).rooms.push(id)
        }
      }
      button.className=worst.state
      button.append(labels[worst.state]+' · '+worst.low/10+' to '+worst.high/10+' mm')
    }else{
      button.append('No recorded path')
      button.disabled=true
    }
    button.onclick=()=>{
      el('end').value=id
      el('compare').open=false
      reset()
      el('range').focus()
    }
    el('targets').append(button)
  }
  showPriority(candidates)
  showImpact(gains,count,multiple)
  el('compare').querySelector('summary').textContent='Compare destinations · '+count+' of '+el('targets').childElementCount+' meet across range'
}
let pinned,current
el('pin').onclick=()=>{
  if(!pinned){
    pinned=current
  }else{
    el('width').value=pinned.widthTenths/(10*widthToMm(1,el('unit').value))
    el('error').value=pinned.error
    pinned=null
  }
  reset()
}
function showRange(checks){
  const worst=Math.min(...checks.map(c=>c.low))
  const tight=checks.filter(c=>c.low===worst)
  const {edge:narrow,nominal,low,high,state}=tight[0]
  const first=checks.find(c=>c.state!=='pass')
  el('summary').textContent=tight.length+' narrowest · '+tight.map(c=>'#'+c.edge.id).join(', ')+
    (first?' · First at risk #'+first.edge.id:' · All meet the range')
  const box=el('range')
  box.hidden=false
  box.className=state
  const verdict={fail:'Short throughout',review:'Sensitive · check on site',pass:'Meets across range'}[state]
  current={route:routeKey(),widthTenths:limit*10,error:el('error').value,low,verdict}
  el('pin').disabled=false
  if(pinned){
    const change=(low-pinned.low)/10
    el('delta').textContent=[
      'Pinned · '+pinned.widthTenths/10+' mm · ±'+pinned.error+' mm per jamb',
      pinned.verdict+' → '+verdict,
      'Minimum margin '+pinned.low/10+' → '+low/10+' mm ('+(change>0?'+':'')+change+' mm)'
    ].join('\n')
  }
  box.textContent=[verdict+' · #'+narrow.id,
    narrow.width+' − '+limit+' = '+nominal/10+' mm nominal margin',
    'Route margin '+low/10+' to '+high/10+' mm · minimum modeled width '+(limit*10+low)/10+' mm'
  ].join('\n')
}
// Seconds since the start of a synthetic BLE scan sequence.
const scans=[[0,'3.06'],[5,'3.05'],[17,'3.00'],[19,'3.01'],[21,'3.00']]
function showTransitions(){
  el('ble').hidden=false
  for(let i=1;i<scans.length;i++){
    const [t0,from]=scans[i-1],[t1,to]=scans[i]
    const route=findRoute(edges,from,to)
    const notes=[]
    const checks=route?.map(assessDoor)||[]
    const conflict=checks.find(c=>c.state==='fail')
    const uncertain=checks.find(c=>c.state==='review')
    if(!route) notes.push('No recorded route')
    if(conflict) notes.push('Width conflict #'+conflict.edge.id+' · short by at least '+(-conflict.high/10)+' mm')
    else if(uncertain) notes.push('Width uncertain #'+uncertain.edge.id)
    if(route?.length>1) notes.push('Unobserved via '+route.slice(0,-1).map(e=>e.next).join(' → '))
    if(i>=2&&scans[i-2][1]===to&&from!==to&&t1-scans[i-2][0]<=4)
      notes.push('Rapid return · check BLE overlap')
    const button=document.createElement('button')
    button.className=conflict||!route?'fail':notes.length?'review':'pass'
    button.textContent=t0+'–'+t1+' s · '+from+' → '+to+'\n'+(notes.join('\n')||'No modeled conflict')
    button.setAttribute('aria-pressed',from===el('start').value&&to===el('end').value)
    button.onclick=()=>{
      el('start').value=from
      el('end').value=to
      reset()
      el('range').focus()
    }
    el('observations').append(button)
  }
}
function routeKey(){
  return el('start').value+'→'+el('end').value
}
function reset(){
  if(pinned&&pinned.route!==routeKey()) pinned=null
  el('pin').textContent=pinned?'Restore pinned settings':'Pin current settings'
  el('pin').disabled=!pinned
  el('ble').hidden=true
  el('observations').replaceChildren()
  el('delta').textContent=''
  clearInterval(timer)
  index=0
  el('range').hidden=true
  el('targets').replaceChildren()
  el('impact').replaceChildren()
  el('priority').replaceChildren()
  el('compare').hidden=true
  el('summary').textContent=''
  path=edges&&findRoute(edges,el('start').value,el('end').value)
  el('trace').replaceChildren()
  el('progress').textContent=''
  el('play').disabled=true
  if(!edges) return finish('Checks paused · Verified design record required.',true)
  const invalid='Use a positive width in 0.1 mm increments.'
  if(!el('width').validity.valid) return finish(invalid,true)
  try{limit=widthToMm(el('width').valueAsNumber,el('unit').value)}
  catch{return finish(invalid,true)}
  if(!Number.isSafeInteger(limit*10)||limit<=0) return finish(invalid,true)
  el('compare').hidden=false
  compareDestinations()
  showTransitions()
  if(!path) return finish('No shared-door sequence in this extract.',true)
  if(!path.length) return finish('Same room · no doors to check')
  const checks=path.map(assessDoor)
  showRange(checks)
  el('play').disabled=el('next').disabled=false
  el('result').className=''
  el('result').textContent=path.length+' doors · Ready to check'
  let room=el('start').value
  for(const {edge,low,high,state} of checks){
    const row=document.createElement('li')
    row.textContent=room+' → '+edge.next+' · '+edge.width+' mm · #'+edge.id
    const detail=document.createElement('span')
    detail.className='margin '+state
    detail.textContent={fail:'Short throughout',review:'Sensitive',pass:'Meets across range'}[state]+
      ' · '+low/10+' to '+high/10+' mm'
    row.append(detail)
    el('trace').append(row)
    room=edge.next
  }
}
function step(){
  if(el('next').disabled) return
  const edge=path[index],row=el('trace').children[index++]
  const gap=(limit*10-edge.width*10)/10
  row.className='checked'
  row.append(gap>0?'Nominal · Short':'Nominal · Fits')
  el('progress').textContent=index+' / '+path.length+' checked'
  if(gap>0) finish('Door #'+edge.id+' · '+gap+' mm short',true)
  else if(index===path.length) finish('All design widths meet '+limit+' mm')
  else el('result').textContent='Door #'+edge.id+' · '+(-gap)+' mm margin'
}
function replay(){
  reset()
  if(el('play').disabled) return
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){
    while(!el('next').disabled) step()
  }else{
    timer=setInterval(step,700)
    step()
  }
}
el('play').onclick=replay
el('next').onclick=()=>{clearInterval(timer);step()}
el('width').oninput=reset
el('error').onchange=reset
let priorUnit='mm'
el('unit').onchange=()=>{
  const unit=el('unit').value
  const input=el('width')
  const factor=widthToMm(1,unit)
  input.min=String(1/(10*factor))
  if(Number.isFinite(input.valueAsNumber)){
    try{
      const mm=widthToMm(input.valueAsNumber,priorUnit)
      input.value=Number.isSafeInteger(mm*10)?mm*10/(10*factor):''
    }catch{input.value=''}
  }
  priorUnit=unit
  reset()
}
el('refresh').onclick=async()=>{
  el('refresh').disabled=true
  const previous=el('source').textContent
  const priorIssue=edges?'':storedIssue
  let issue='Download failed. Check connectivity and browser access to the public file.'
  diagnostic()
  el('source').textContent='Reading static IFC…'
  try{
    const response=await fetch(sourceIFC,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(30000)})
    if(!response.ok){
      issue='Source returned HTTP '+response.status+'. Check source availability before retrying.'
      throw Error()
    }
    const bytes=await response.arrayBuffer()
    issue='Cannot verify download. Check Web Crypto support and secure context.'
    const digest=await sha256(bytes)
    issue='Downloaded IFC checksum mismatch. Check the pinned revision before using this file.'
    if(digest!==sourceDigest) throw Error()
    issue='IFC extraction failed. Check millimetre units and shared door boundaries.'
    const records=extractWing(new TextDecoder().decode(bytes))
    issue='Extract checksum mismatch. Compare parsed doors with the pinned record.'
    edges=await checkedExtract(records)
    el('source').textContent='Public IFC verified · Static revision · Read '+new Date().toISOString()
    replay()
  }catch(error){
    el('source').textContent=previous
    if(error.name==='TimeoutError') issue='Download timed out after 30 seconds. Retry on a stable connection.'
    diagnostic(issue+' '+(edges?'Previous verified record retained.':priorIssue))
  }finally{
    el('refresh').disabled=false
  }
}
loadStored()
