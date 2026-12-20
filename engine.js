function sample(mode='ok'){
  const rooms=['Lobby','Studio','Gallery','Lounge','Atrium','Lab'].map((name,i)=>({
    name,x:20+i%3*180,y:20+Math.floor(i/3)*150,w:180,h:150
  }))
  const doors=[[200,95],[380,95],[470,170],[110,170],[200,245],[380,245]]
    .map(([x,y],i)=>({x,y,step:i===2}))
  if(mode==='cut') doors.splice(5,1),doors.splice(2,1)
  if(mode==='repeat') doors.push({...doors[1]})
  if(mode==='step') doors[5].step=true
  if(mode==='offset') doors[1].x+=12
  return {rooms,doors}
}

function analyze({rooms,doors},start,end,flat){
  const graph=new Map(rooms.map(r=>[r.name,[]]))
  if(graph.size!==rooms.length||!graph.has(start)||!graph.has(end))
    throw Error('Invalid room IDs')
  const seen=new Set(), errors=[],edges=[]
  for(const d of doors){
    const key=[d.x,d.y].join(',')
    const hits=rooms.filter(({x,y,w,h})=>
      ((d.x===x||d.x===x+w)&&d.y>y&&d.y<y+h)||
      ((d.y===y||d.y===y+h)&&d.x>x&&d.x<x+w))
    if(seen.has(key)||hits.length!==2){
      errors.push({...d,reason:seen.has(key)?'Duplicate door':'Off shared wall'})
      continue
    }
    seen.add(key)
    const [a,b]=hits.map(r=>r.name)
    edges.push({a,b,d})
    graph.get(a).push({to:b,d})
    graph.get(b).push({to:a,d})
  }
  function search(skipSteps){
    const paths=new Map([[start,[]]]),queue=[start]
    for(const from of queue){
      for(const {to,d} of graph.get(from)){
        if(paths.has(to)||(skipSteps&&d.step)) continue
        paths.set(to,[...paths.get(from),{to,d}])
        queue.push(to)
      }
    }
    return paths
  }
  const all=search(false),paths=flat?search(true):all
  return {edges,errors,path:paths.get(end),isolated:rooms.filter(r=>!all.has(r.name)),
    blocked:rooms.filter(r=>all.has(r.name)&&!paths.has(r.name))}
}
if(typeof module!=='undefined') module.exports={sample,analyze}
