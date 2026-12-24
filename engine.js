// Convert source widths once, before assigning widthMm or minWidthMm.
// Shift the decimal exponent to avoid e.g. 1.001 * 1000 < 1001.
function widthToMm(value,unit){
  const shift=unit==='m'?3:unit==='cm'?1:unit==='mm'?0:null
  if(shift===null||!Number.isFinite(value)||value<0) throw RangeError('Invalid width or unit')
  const [digits,power='0']=String(value).split('e')
  const mm=Number(digits+'e'+(Number(power)+shift))
  if(!Number.isFinite(mm)) throw RangeError('Width overflow')
  return mm
}

function sample(mode='ok'){
  const rooms=['Lobby','Studio','Gallery','Lounge','Atrium','Lab'].map((name,i)=>({
    name,turnMm:i===2?1300:1700,x:20+i%3*180,y:20+Math.floor(i/3)*150,w:180,h:150
  }))
  const doors=[[200,95],[380,95],[470,170],[110,170],[200,245],[380,245]]
    .map(([x,y],i)=>({x,y,step:i===2,widthMm:i===1?850:1000,slopePct:i===1?8:4}))
  if(mode==='cut') doors.splice(5,1),doors.splice(2,1)
  if(mode==='repeat') doors.push({...doors[1]})
  if(mode==='step') doors[5].step=true
  if(mode==='offset') doors[1].x+=12
  if(mode==='names') rooms[1].name=rooms[0].name
  if(mode==='overlap') rooms[1].x-=1
  if(mode==='coords') rooms[1].x=NaN
  return {rooms,doors,obstacles:[{room:'Lounge',x:146,y:231,w:26,h:28}]}
}

class PlanError extends Error {}

// Formatting is diagnostic only. Geometry comparisons remain exact.
function measure(value,scale){
  return Number((value*(scale??1)).toPrecision(10))+(scale?' mm':' units')
}

function wallGap(rooms,d,scale){
  for(const [axis,span,cross,size] of [['x','w','y','h'],['y','h','x','w']]){
    let left,right
    for(const r of rooms){
      if(d[cross]<=r[cross]||d[cross]>=r[cross]+r[size]) continue
      if(r[axis]<d[axis]&&r[axis]+r[span]>d[axis]) return
      if(r[axis]+r[span]<=d[axis]&&(!left||r[axis]+r[span]>left[axis]+left[span])) left=r
      if(r[axis]>=d[axis]&&(!right||r[axis]<right[axis])) right=r
    }
    if(left&&right){
      const from=left[axis]+left[span],to=right[axis]
      if(to>from) return 'Gap '+measure(to-from,scale)+' between '+left.name+' and '+right.name+
        ' at '+axis+' = '+from+' to '+to+', '+cross+' = '+d[cross]
    }
  }
}

function validatePlan(rooms,doors,obstacles,scale){
  if(!Array.isArray(rooms)||!rooms.length||!Array.isArray(doors)||!Array.isArray(obstacles))
    throw new PlanError('Expected room, door and obstacle lists with at least one room.')
  function validPoint(p){
    return Number.isFinite(p?.x)&&Number.isFinite(p?.y)
  }
  function validRect(r){
    return validPoint(r)&&Number.isFinite(r.w)&&Number.isFinite(r.h)&&
      Number.isFinite(r.x+r.w)&&Number.isFinite(r.y+r.h)&&r.x+r.w>r.x&&r.y+r.h>r.y
  }
  const names=new Map()
  for(const [i,r] of rooms.entries()){
    if(typeof r?.name!=='string'||!r.name.trim())
      throw new PlanError('Invalid room name at position '+(i+1)+'. Enter a nonblank name.')
    const key=r.name.trim()
    if(names.has(key))
      throw new PlanError('Duplicate room name at positions '+names.get(key)+' and '+(i+1)+'. Use unique names.')
    names.set(key,i+1)
    if(!validRect(r))
      throw new PlanError('Invalid room rectangle at position '+(i+1)+'. Use finite coordinates and positive dimensions.')
    for(let j=0;j<i;j++){
      const q=rooms[j]
      // Strict interval intersection permits shared walls and corners.
      if(r.x<q.x+q.w&&q.x<r.x+r.w&&r.y<q.y+q.h&&q.y<r.y+r.h){
          const x=Math.max(r.x,q.x),y=Math.max(r.y,q.y)
          const w=Math.min(r.x+r.w,q.x+q.w)-x,h=Math.min(r.y+r.h,q.y+q.h)-y
          throw new PlanError('Rooms '+(j+1)+' and '+(i+1)+' overlap ('+q.name+' / '+r.name+
            ') at x = '+x+', y = '+y+'. Width '+measure(w,scale)+', height '+measure(h,scale)+'. Shared walls are allowed.')
        }
    }
  }
  for(const [i,d] of doors.entries())
    if(!validPoint(d)) throw new PlanError('Invalid door coordinates at position '+(i+1)+'.')
  for(const [i,o] of obstacles.entries())
    if(!validRect(o)) throw new PlanError('Invalid obstacle rectangle at position '+(i+1)+'.')
}

function analyze({rooms,doors,obstacles=[],mmPerUnit},start,end,flat,{minWidthMm,maxSlopePct,minTurnMm,obstaclesOn=false,requireStepFlag=false}={}){
  const scale=Number.isFinite(mmPerUnit)&&mmPerUnit>0?mmPerUnit:undefined
  validatePlan(rooms,doors,obstacles,scale)
  for(const n of [minWidthMm,maxSlopePct,minTurnMm]){
    if(n!==undefined&&(!Number.isFinite(n)||n<0)) throw RangeError('Invalid route limit')
  }
  const byName=new Map(rooms.map(r=>[r.name,r]))
  const exclusions=new Map(),turns=new Set()
  function intersects(d,box){
    const r=byName.get(box.room)
    const x=r.x+r.w/2,y=r.y+r.h/2
    // Clip the center-to-door segment against both closed rectangle slabs.
    let lo=0,hi=1
    for(const [origin,delta,min,size] of [[x,d.x-x,box.x,box.w],[y,d.y-y,box.y,box.h]]){
      if(delta===0){
        if(origin<min||origin>min+size) return false
      }else{
        const a=(min-origin)/delta,b=(min+size-origin)/delta
        lo=Math.max(lo,Math.min(a,b))
        hi=Math.min(hi,Math.max(a,b))
      }
    }
    return lo<=hi
  }
  const widthGaps=new Map()
  const turnGap=r=>minTurnMm===undefined?0:
    Number.isFinite(r.turnMm)&&r.turnMm>=0?Math.max(0,minTurnMm-r.turnMm):Infinity
  function restrictions(d){
    const reasons=[]
    if(requireStepFlag&&typeof d.step!=='boolean') reasons.push('unknown step status')
    else if(flat&&d.step) reasons.push('steps')
    if(minWidthMm!==undefined){
      if(!Number.isFinite(d.widthMm)||d.widthMm<=0) reasons.push('unknown width')
      else if(d.widthMm<minWidthMm){
        widthGaps.set(d,minWidthMm-d.widthMm)
        reasons.push(d.widthMm+' mm < '+minWidthMm+' mm')
      }
    }
    if(maxSlopePct!==undefined){
      if(!Number.isFinite(d.slopePct)||d.slopePct<0) reasons.push('unknown slope')
      else if(d.slopePct>maxSlopePct) reasons.push(d.slopePct+'% > '+maxSlopePct+'%')
    }
    return reasons
  }
  const graph=new Map(rooms.map(r=>[r.name,[]]))
  if(!graph.has(start)||!graph.has(end))
    throw Error('Invalid room IDs')
  const seen=new Set(), errors=[],edges=[]
  for(const d of doors){
    const key=[d.x,d.y].join(',')
    const hits=rooms.filter(({x,y,w,h})=>
      ((d.x===x||d.x===x+w)&&d.y>y&&d.y<y+h)||
      ((d.y===y||d.y===y+h)&&d.x>x&&d.x<x+w))
    if(seen.has(key)||hits.length!==2){
      const issue={...d,reason:seen.has(key)?'Duplicate door':'Off shared wall'}
      if(!seen.has(key)){
        const gap=wallGap(rooms,d,scale)
        if(gap) issue.gap=gap
      }
      errors.push(issue)
      continue
    }
    seen.add(key)
    const [a,b]=hits.map(r=>r.name)
    const reasons=restrictions(d)
    if(obstaclesOn) for(const box of obstacles){
      if((box.room===a||box.room===b)&&intersects(d,box))
        reasons.push(box.room+' obstacle')
    }
    if(reasons.length) exclusions.set(d,reasons)
    edges.push({a,b,d})
    graph.get(a).push({to:b,d})
    graph.get(b).push({to:a,d})
  }
  function needsTurn(r,entry,d){
    if(!entry) return false
    const cx=r.x+r.w/2,cy=r.y+r.h/2
    return (entry.x-cx)*(d.y-cy)!==(entry.y-cy)*(d.x-cx)
  }
  function search(filtered,allowance=0){
    // A different entry door can allow a straight crossing instead of a turn.
    const paths=new Map([[start,[]]]),queue=[{from:start,path:[]}],visited=new Set()
    for(const {from,path} of queue){
      const r=byName.get(from),entry=path.at(-1)?.d
      for(const edge of graph.get(from)){
        const {to,d}=edge
        if(entry===d) continue
        if(filtered&&exclusions.has(d)){
          // Only a measured width deficit can be relaxed in a diagnostic pass.
          if(exclusions.get(d).length!==1||!widthGaps.has(d)||widthGaps.get(d)>allowance) continue
        }
        if(filtered&&needsTurn(r,entry,d)&&turnGap(r)>allowance){
          if(!allowance) turns.add(r)
          continue
        }
        if(visited.has(edge)) continue
        visited.add(edge)
        const next=[...path,{to,d}]
        if(!paths.has(to)) paths.set(to,next)
        queue.push({from:to,path:next})
      }
    }
    return paths
  }
  const all=search(false),paths=search(true)
  function diagnose(){
    if(paths.has(end)||!all.has(end)) return
    // Reachability changes only at observed deficits. First feasible bound
    // minimizes the largest shortfall, with BFS breaking ties by door count.
    const bounds=new Set([...widthGaps.values(),...rooms.map(turnGap)])
    for(const mm of [...bounds].filter(n=>n>0&&Number.isFinite(n)).sort((a,b)=>a-b)){
      const route=search(true,mm).get(end)
      if(!route) continue
      const locations=[]
      let from=start,entry
      for(const {to,d} of route){
        const room=byName.get(from)
        if(needsTurn(room,entry,d)&&turnGap(room)>0)
          locations.push({label:from+' turn diameter',mm:turnGap(room)})
        if(widthGaps.has(d))
          locations.push({label:from+' – '+to+' door ('+d.x+', '+d.y+')',mm:widthGaps.get(d)})
        from=to
        entry=d
      }
      return {mm,locations}
    }
  }
  return {bottleneck:diagnose(),turns,baseline:all.get(end),exclusions,edges,errors,path:paths.get(end),isolated:rooms.filter(r=>!all.has(r.name)),
    blocked:rooms.filter(r=>all.has(r.name)&&!paths.has(r.name))}
}
// Evaluate a synthetic mobility envelope. Reserve all primary door locations
// so duplicate door records cannot masquerade as a separate fallback.
function robotRoutes(plan,start,end,profile,obstaclesOn=false){
  const {widthMm,sideGapMm,turnMm,maxSlopePct,allowSteps}=profile
  if(![widthMm,sideGapMm,turnMm,maxSlopePct].every(Number.isFinite)||
     widthMm<=0||sideGapMm<0||turnMm<=0||maxSlopePct<0||typeof allowSteps!=='boolean')
    throw RangeError('Invalid robot profile')
  const minWidthMm=widthMm+2*sideGapMm
  const limits={minWidthMm,minTurnMm:turnMm,maxSlopePct,obstaclesOn,requireStepFlag:true}
  const run=input=>analyze(input,start,end,!allowSteps,limits)
  const {path,baseline,bottleneck}=run(plan)
  const result={minWidthMm,path,bottleneck,closures:[],detour:path?path.length-baseline.length:undefined}
  if(path?.length){
    const key=d=>d.x+','+d.y
    const avoid=blocked=>run({...plan,doors:plan.doors.filter(d=>!blocked.has(key(d)))})
    const used=new Set(path.map(({d})=>key(d)))
    result.backup=avoid(used).path
    // A local closure can leave other primary doors usable.
    let from=start
    for(const {d,to} of path){
      const test=avoid(new Set([key(d)]))
      result.closures.push({from,to,d,path:test.path,connected:Boolean(test.baseline)})
      from=to
    }
  }
  return result
}

// A single simple room outline, with optional repeated closing vertex.
// Keep this drawing anchor separate from routing and clearance geometry.
function roomLabelPoint(ring){
  if(!Array.isArray(ring)||ring.length<3||
     !ring.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)))
    throw new PlanError('Invalid room outline')
  const origin=ring[0]
  const points=ring.map(p=>({x:p.x-origin.x,y:p.y-origin.y}))
  const edges=points.map((a,i)=>[a,points[(i+1)%points.length]])
  let area2=0,sx=0,sy=0
  for(const [a,b] of edges){
    const cross=a.x*b.y-a.y*b.x
    area2+=cross
    sx+=(a.x+b.x)*cross
    sy+=(a.y+b.y)*cross
  }
  if(!Number.isFinite(area2)||!area2) throw new PlanError('Invalid room area')

  function interior(x,y){
    // Check the actual returned coordinates after rounding back to drawing units.
    const result={x:x+origin.x,y:y+origin.y}
    x=result.x-origin.x
    y=result.y-origin.y
    let inside=false
    for(const [a,b] of edges){
      const side=(b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x)
      if(side===0&&x>=Math.min(a.x,b.x)&&x<=Math.max(a.x,b.x)&&
          y>=Math.min(a.y,b.y)&&y<=Math.max(a.y,b.y)) return null
      if((a.y>y)!==(b.y>y)&&(side>0)===(b.y>a.y)) inside=!inside
    }
    return inside?result:null
  }
  const centroid=interior(sx/(3*area2),sy/(3*area2))
  if(centroid) return centroid

  // Scan between vertex heights so horizontal edges never count as crossings.
  const levels=[...new Set(points.map(p=>p.y))].sort((a,b)=>a-b)
  let best=null,width=0
  for(let i=1;i<levels.length;i++){
    const y=(levels[i-1]+levels[i])/2
    const xs=[]
    for(const [a,b] of edges){
      if((a.y>y)!==(b.y>y)) xs.push(a.x+(y-a.y)*(b.x-a.x)/(b.y-a.y))
    }
    xs.sort((a,b)=>a-b)
    for(let j=1;j<xs.length;j+=2){
      const span=xs[j]-xs[j-1]
      if(span<=width) continue
      const candidate=interior(xs[j-1]+span/2,y)
      if(candidate){best=candidate;width=span}
    }
  }
  if(!best) throw new PlanError('No representable interior label point')
  return best
}
if(typeof module!=='undefined') module.exports={sample,analyze,robotRoutes,roomLabelPoint,widthToMm}
