const c=buildCampus(),get=id=>document.getElementById(id)
const role=new URLSearchParams(location.search).get('role')
const staff=role==='staff'
get('blocks').hidden=staff
get('title').textContent=staff?'Find a meeting room':role==='field'?'Check a detour':'Compare campus routes'
const endpoints={from:'A01-Z4',to:'C48-M1'}
let target='to',path,closed,previous
function results(){
  const q=get('query').value.trim()
  const hits=c.search(q)
  get('count').textContent=!q?'':!hits.length?'No match. Try A01, B32 or C48.':hits.length>8?'First 8 of '+hits.length+' · refine by code':hits.length+' matches'
  get('matches').replaceChildren()
  if(!q) return
  for(const z of hits.slice(0,8)){
    const b=document.createElement('button')
    b.textContent=z.id+' · '+(z.code.startsWith('M')?'Meeting room':'Zone')
    b.onclick=()=>{
      endpoints[target]=z.id
      get('query').value=''
      results()
      update()
      get('picker').close()
    }
    get('matches').append(b)
  }
}
get('picker').onclose=()=>get(target).focus({preventScroll:true})
get('cancel').onclick=()=>get('picker').close()
get('query').onkeydown=event=>{
  if(event.key==='Enter'){event.preventDefault();get('matches').firstElementChild?.click()}
}
get('query').oninput=results
for(const id of ['from','to']) get(id).onclick=()=>{
  target=id
  get('query').value=''
  results()
  get('pickTitle').textContent=id==='from'?'Choose start':'Choose destination'
  get('picker').showModal()
  get('query').focus()
}
function floor(){
  const level=get('level').value
  const here=path?.filter(s=>s.zone.level===level)||[]
  const point=z=>[z.x*68+34,z.y*68+34]
  let svg='<svg viewBox="0 0 612 170" role="img" aria-label="Floor '+level+'">'
  for(const z of c.floors.get(level)){
    const [x,y]=point(z)
    const endpoint=Object.values(endpoints).includes(z.id)
    const fill=endpoint?'#ffda83':here.some(s=>s.zone===z)?'#92f4d2':'#27584f'
    svg+='<rect x="'+(x-32)+'" y="'+(y-32)+'" width="64" height="64" rx="6" fill="'+fill+'"/><text text-anchor="middle" x="'+x+'" y="'+(y+7)+'" font-size="23" fill="'+(fill==='#27584f'?'white':'#103833')+'">'+z.code+'</text>'
  }
  for(let i=1;i<here.length;i++){
    const [x,y]=point(here[i-1].zone),[u,v]=point(here[i].zone)
    const cx=(x+u)/2,cy=(y+v)/2
    svg+='<rect x="'+(cx-8)+'" y="'+(cy-8)+'" width="16" height="16" rx="4" fill="#08735f"/>'
  }
  for(const [x,label] of [[4,'West lift'],[306,'Stairs'],[608,'East lift']]){
    svg+='<text x="'+x+'" y="161" text-anchor="'+(x===4?'start':x===608?'end':'middle')+'" font-size="21" fill="'+(closed.includes(label)?'#ffae98':'white')+'">'+(closed.includes(label)?'× ':'')+label+'</text>'
  }
  get('map').innerHTML=svg+'</svg>'
}
get('impact').hidden=staff
function showImpact(from,flat,active){
  const rows=c.closureImpact(from,flat)
  get('priority').textContent='Largest disruption · '+rows[0].name+' · '+rows[0].lost+' lost'
  get('basis').textContent=from+' · '+(flat?'Step-free':'Stairs allowed')+' · '+(c.zones.length-1)+' destinations'
  get('ranking').replaceChildren()
  for(const row of rows){
    const button=document.createElement('button')
    button.textContent=row.name+'\n'+row.lost+' lost · '+row.longer+' longer\n'+row.extra+' extra edges'
    button.setAttribute('aria-pressed',row.name===active)
    button.onclick=()=>{
      get('closure').value=row.name
      update()
      get('closure').focus()
    }
    get('ranking').append(button)
  }
}
function explainClosure(from,to,flat){
  const options=c.reopeningOptions(from,to,{closed,flat})
  if(!options.length) return 'No route · No modeled reopening restores this trip.'
  const cause=closed.includes('Bridge')?'Level 01 bridges closed':'Both lifts closed'
  const choices=options.map(o=>o.reopen.join(' + ')+' ('+o.edges+' edges)').join(' or ')
  return 'No route · '+cause+'. '+(flat?'Step-free':'Route')+' if reopened: '+choices
}
function update(){
  for(const [id,value] of Object.entries(endpoints)){
    get(id).textContent=(id==='from'?'From ':'To ')+value
    get(id).setAttribute('aria-label',(id==='from'?'From ':'To ')+value+', change room')
  }
  const block=get('closure').value,flat=get('flat').checked
  closed=block==='Both lifts'?['West lift','East lift']:block?[block]:[]
  const {from,to}=endpoints
  if(!staff) showImpact(from,flat,block)
  path=c.route(from,to,{closed,flat})
  const context=[from,to,flat].join('/')
  const restored=previous?.context===context&&c.recovery(from,flat,previous.closed,closed)
  const panel=get('recovery')
  panel.hidden=!restored
  panel.textContent=''
  if(restored){
    const before=previous.path
    const outcome=!path?'Still blocked':!before?'Route restored':
      before.length!==path.length?'Shorter route':
      before.some((s,i)=>s.zone.id!==path[i].zone.id)?'Equal-length reroute':'Route unchanged'
    const length=p=>p?(p.length-1)+' edges':'No route'
    panel.textContent=outcome+' · '+length(before)+' → '+length(path)+
      ' · Destinations: '+restored.restored+' restored, '+restored.shorter+' shorter, '+restored.stillLost+' blocked'
  }
  previous={context,path,closed}
  const normal=c.route(from,to,{flat})
  const delta=path?path.length-normal.length:0
  const status=get('status')
  status.className=path?'':'warn'
  const transport=path?.find(s=>s.via&&s.via!=='Bridge')?.via
  status.textContent=!path?explainClosure(from,to,flat):path.length===1?'Already at destination':
    [transport,(path.length-1)+' edges',delta?'+'+delta+' vs open':''].filter(Boolean).join(' · ')
  get('directions').hidden=!path||path.length===1
  const levels=new Set(path?path.map(s=>s.zone.level):[from.slice(0,3),to.slice(0,3)])
  get('level').replaceChildren(...Array.from(levels,l=>new Option(l,l)))
  get('level').value=to.slice(0,3)
  floor()
  const list=get('steps')
  list.replaceChildren()
  if(!path) return
  for(let i=1;i<path.length;){
    const via=path[i].via,first=path[i-1].zone
    let last=path[i++].zone
    while(i<path.length&&path[i].via===via) last=path[i++].zone
    const item=document.createElement('li')
    item.textContent=(via||'Walk')+' · '+first.id+' → '+last.id
    list.append(item)
  }
}
get('level').onchange=floor
get('closure').onchange=get('flat').onchange=update
update()
