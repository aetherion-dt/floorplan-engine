// Local presentation modes. URL selection is not an authorization boundary.
function historyPanel(){
  const panel=document.createElement('section')
  panel.className='history'
  const rounds=[3,2,2,1]
  panel.innerHTML='<small>LEVEL 01 · SYNTHETIC HISTORY</small><h2>Unresolved door faults</h2><div class="bars"></div><p>1 open · down from 2 last round</p>'
  rounds.forEach((n,i)=>{
    const bar=document.createElement('div')
    bar.innerHTML='<strong>'+n+'</strong><i style="height:'+n*24+'px"></i>Round '+(i+1)
    panel.querySelector('.bars').append(bar)
  })
  return panel
}

function staffRoutes(){
  const key='floorplan.staff.route.v1'
  const save=document.createElement('button')
  save.id='saved'
  save.textContent='Save regular route'
  const note=document.createElement('span')
  note.id='saveNote'
  note.setAttribute('role','status')
  el('choices').after(save,note)
  try{
    const data=JSON.parse(localStorage.getItem(key))
    const valid=name=>sample().rooms.some(r=>r.name===name)
    if(data&&valid(data.from)&&valid(data.to)&&typeof data.flat==='boolean'){
      el('src').value=data.from
      el('dst').value=data.to
      stepFree=data.flat
      note.textContent='Restored from this browser.'
    }
  }catch{note.textContent='Saved route unavailable.'}
  save.onclick=()=>{
    try{
      localStorage.setItem(key,JSON.stringify({from:el('src').value,to:el('dst').value,flat:stepFree}))
      note.textContent='Saved in this browser. Reopen this view to restore.'
    }catch{note.textContent='Storage unavailable. This route is temporary.'}
  }
}

function initRole(){
  const role=new URLSearchParams(location.search).get('role')
  const titles=new Map([['desk','Plan review'],['field','Check door D02'],['owner','Building overview'],['staff','My regular route'],['guest','Lobby to Lab']])
  if(!titles.has(role)) return draw()
  document.body.dataset.role=role
  document.title=document.querySelector('h1').textContent=titles.get(role)
  document.querySelector('.roles').remove()
  document.querySelector('.intro').textContent='Synthetic demo · No live connection · View only simulates permissions'
  const main=document.querySelector('main')
  const footer=document.querySelector('footer')
  if(role==='owner'){
    document.onchange=null
    el('cases').remove()
    document.querySelectorAll('details').forEach(panel=>panel.remove())
    const open=document.createElement('aside')
    const report=analyze(sample('offset'),'Studio','Lab',false)
    open.innerHTML='<small>READ ONLY · ROUND 4</small><h2>Open issue · D02</h2><div>Studio – Gallery</div><output class="warn">Door off shared wall</output><div>Studio to Lab still has a route through Lobby. Steps allowed · '+report.path.length+' crossings.</div>'
    main.replaceChildren(historyPanel(),open)
    footer.textContent='Illustrative inspection rounds · Local previews do not update this history.'
    return
  }
  view=['desk','field'].includes(role)?'admin':'visitor'
  if(role==='staff') staffRoutes()
  if(role==='guest') el('src').value='Lobby'
  draw()
  if(role==='desk'){
    main.after(historyPanel())
    footer.textContent='Historical counts stay fixed during local correction previews.'
  }
  if(role==='field'){
    const cancel=document.createElement('button')
    cancel.id='cancel'
    cancel.textContent='Cancel check'
    el('fix').after(cancel)
    const update=()=>{
      draw()
      el('fix').textContent=fixed?'Undo preview':'Preview alignment'
      cancel.disabled=false
    }
    el('fix').onclick=()=>{fixed=!fixed;update()}
    cancel.onclick=()=>{
      fixed=false
      update()
      el('change').textContent='Check cancelled · Original position restored'
      cancel.disabled=true
    }
    update()
  }
  if(role==='guest'){
    document.onchange=null
    el('cases').remove()
    document.querySelectorAll('details').forEach(panel=>panel.remove())
    el('stats').remove()
    const article=document.querySelector('article')
    article.lastElementChild.textContent='━ Step-free route · Level 01'
    // Keep only room names on the guest route and hide inspection symbols.
    const guide=document.querySelector('aside')
    const route=analyze(sample(),'Lobby','Lab',true)
    guide.innerHTML='<small>STEP-FREE DIRECTIONS</small>'
    const list=document.createElement('ol')
    if(route.path){
      const names=['Lobby',...route.path.map(edge=>edge.to)]
      for(const label of el('map').querySelectorAll('text')){
        if(!names.includes(label.textContent)&&!['FROM','TO'].includes(label.textContent)) label.textContent=''
      }
      el('map').querySelectorAll('g.excluded,rect[transform]').forEach(node=>node.remove())
      for(const name of names){
        const item=document.createElement('li')
        item.textContent=name
        list.append(item)
      }
      guide.append(list)
    }else guide.append('No step-free route available.')
    document.querySelector('.intro').textContent='Synthetic directions · No live guidance'
    footer.textContent='Illustrative route only · Confirm conditions on site.'
  }
}
initRole()

const campusRole=new URLSearchParams(location.search).get('role')
if(!campusRole||['desk','field','staff'].includes(campusRole)){
  const link=document.createElement('a')
  link.href='campus.html?role='+(campusRole||'desk')
  link.textContent=campusRole==='staff'?'Find a meeting room':'Explore campus routes'
  document.querySelector('.intro').append(' · ',link)
}
