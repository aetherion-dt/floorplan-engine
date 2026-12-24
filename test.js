const assert=require('node:assert/strict')
const {sample,analyze,robotRoutes}=require('./engine')
const run=(mode,flat=false)=>analyze(sample(mode),'Studio','Lab',flat)
assert.equal(run('ok').path.length,2)
assert.equal(run('ok',true).path.length,4)
assert.deepEqual(run('cut').isolated.map(r=>r.name),['Lab'])
assert.equal(run('cut').path,undefined)
assert.equal(run('repeat').errors[0].reason,'Duplicate door')
assert.equal(run('repeat').edges.length,6)
assert.equal(run('step').path.length,2)
assert.equal(run('step',true).path,undefined)
assert.equal(run('step',true).isolated.length,0)
assert.deepEqual(run('step',true).blocked.map(r=>r.name),['Lab'])
assert.equal(run('offset').errors[0].reason,'Off shared wall')
assert.equal(run('offset').path.length,4)
assert.deepEqual(analyze(sample(),'Lab','Lab',true).path,[])
const plan=sample()
plan.doors.push({x:200,y:170})
assert.equal(analyze(plan,'Lab','Studio',false).errors.length,1)
const route=(minWidthMm,maxSlopePct,flat=false,input=sample())=>
  analyze(input,'Studio','Lab',flat,{minWidthMm,maxSlopePct})
assert.equal(route(850,8).path.length,2)
for(const limits of [[851,8],[850,7.99],[1000,4]]){
  assert.deepEqual(route(...limits).path.map(p=>p.to),['Lobby','Lounge','Atrium','Lab'])
}
for(const limits of [[1001,8],[850,3.99]]){
  const result=route(...limits)
  assert.equal(result.path,undefined)
  assert.equal(result.isolated.length,0)
  assert(result.blocked.some(r=>r.name==='Lab'))
}
assert.equal(route(850,8,true).path.length,4)
assert.deepEqual([...route(900,6).exclusions.values()],[['850 mm < 900 mm','8% > 6%']])
const missing=sample()
delete missing.doors[1].widthMm
assert.equal(route(850,8,false,missing).path.length,4)
assert.equal(route(undefined,8,false,missing).path.length,2)
assert.throws(()=>route(-1,8),RangeError)
assert.throws(()=>route(850,NaN),RangeError)
function indoor(minTurnMm,obstaclesOn,extra={},input=sample(),reverse=false){
  const endpoints=reverse?['Lab','Studio']:['Studio','Lab']
  return analyze(input,...endpoints,false,{minTurnMm,obstaclesOn,...extra})
}
for(const reverse of [true,false]){
  for(const [diameter,box,count] of [[1300,true,2],[1301,false,4],[1700,false,4],[1701,false,undefined],[1500,true,undefined]]){
    const result=indoor(diameter,box,{},sample(),reverse)
    assert.equal(result.path?.length,count)
    assert.equal(result.baseline.length,2)
    assert.equal(result.isolated.length,0)
  }
}
assert.equal(indoor(1300,true,{minWidthMm:850,maxSlopePct:8}).path.length,2)
for(const extra of [{minWidthMm:851},{maxSlopePct:7.9}]){
  assert.equal(indoor(1300,true,extra).path,undefined)
}
assert.equal(analyze(sample(),'Studio','Lab',true,{obstaclesOn:true}).path,undefined)
assert.equal(analyze(sample(),'Studio','Gallery',false,{minTurnMm:1800}).path.length,1)
assert.equal(analyze(sample(),'Lobby','Gallery',false,{minTurnMm:1800}).path.length,2)
// Required radius is in mm. The engine expects a diameter.
// Obstacle offsets are drawing units relative to the Lounge centerline.
for(const [width,radius] of [[850,650],[1000,850]]){
  for(const minWidthMm of [width-1,width,width+1]){
    for(const radiusMm of [radius-1,radius,radius+1]){
      for(const offset of [-1,0,1]){
        const fixture=sample()
        fixture.obstacles[0].y=245+offset
        const direct=minWidthMm<=850 && radiusMm<=650
        const detour=minWidthMm<=1000 && radiusMm<=850 && offset>0
        const expected=direct?2:detour?4:undefined
        for(const reverse of [false,true]){
          const context=JSON.stringify({minWidthMm,radiusMm,offset,reverse})
          const result=indoor(2*radiusMm,true,{minWidthMm,maxSlopePct:8},fixture,reverse)
          const reasons=result.exclusions.get(fixture.doors[4])||[]
          assert.equal(reasons.includes('Lounge obstacle'),offset<=0,context)
          assert.equal(result.path?.length,expected,context)
          assert.equal(result.isolated.length,0,context)
        }
      }
    }
  }
}
assert.throws(()=>indoor(-1,false),RangeError)
// Block the bypass to isolate the Gallery door and turn thresholds.
for(const dw of [-1,0,1]) for(const dt of [-1,0,1]){
  for(const reverse of [false,true]){
    const fixture=sample()
    const result=indoor(1300+dt,true,{minWidthMm:850+dw},fixture,reverse)
    const gap=Math.max(0,dw,dt)
    const expected=[]
    if(dw>0) expected.push({label:(reverse?'Gallery – Studio':'Studio – Gallery')+' door (380, 95)',mm:dw})
    if(dt>0) expected.push({label:'Gallery turn diameter',mm:dt})
    if(reverse) expected.reverse()
    assert.equal(result.exclusions.has(fixture.doors[1]),dw>0)
    assert.deepEqual(result.bottleneck,gap?{mm:gap,locations:expected}:undefined)
    assert.equal(result.path?.length,gap?undefined:2)
  }
}
const both=indoor(1500,true,{minWidthMm:900}).bottleneck
assert.equal(both.mm,200)
assert.deepEqual(both.locations.map(item=>item.mm),[50,200])
assert.equal(indoor(1500,false,{minWidthMm:1050}).bottleneck.mm,50)
assert.equal(indoor(1500,true,{minWidthMm:900,maxSlopePct:6}).bottleneck,undefined)
assert.equal(indoor(1500,true,{minWidthMm:900},missing).bottleneck,undefined)
assert.equal(run('cut').bottleneck,undefined)
// Three branches. The short approach to Atrium requires a turn, while
// the longer approach through Lounge crosses the same junction straight.
function checkJunction(mask,reverse,reverseDoors){
  const fixture=sample()
  fixture.rooms.find(r=>r.name==='Atrium').turnMm=1500
  fixture.rooms.find(r=>r.name==='Gallery').turnMm=1700
  fixture.doors.push({x:290,y:170,widthMm:1000,slopePct:4,step:false})
  if(reverseDoors) fixture.doors.reverse()
  const stepFree=Boolean(mask&1),tight=Boolean(mask&2),obstaclesOn=Boolean(mask&4)
  const routes=[]
  if(!stepFree) routes.push(['Studio','Gallery','Lab'])
  if(!tight) routes.push(['Studio','Atrium','Lab'])
  if(!obstaclesOn) routes.push(['Studio','Lobby','Lounge','Atrium','Lab'])
  const [start,end]=reverse?['Lab','Studio']:['Studio','Lab']
  const result=analyze(fixture,start,end,stepFree,{
    minWidthMm:850,maxSlopePct:8,minTurnMm:tight?1501:1500,obstaclesOn
  })
  const context=JSON.stringify({stepFree,tight,obstaclesOn,reverse,reverseDoors})
  assert.equal(result.baseline.length,2,context)
  assert.equal(result.isolated.length,0,context)
  if(!routes.length){
    assert.equal(result.path,undefined,context)
    assert(result.blocked.some(r=>r.name===end),context)
    assert.deepEqual(result.bottleneck.locations,[{label:'Atrium turn diameter',mm:1}],context)
    return
  }
  const actual=[start,...result.path.map(edge=>edge.to)]
  if(reverse) actual.reverse()
  const shortest=Math.min(...routes.map(route=>route.length))
  assert.equal(actual.length,shortest,context)
  assert(routes.some(route=>route.join('/')===actual.join('/')),context)
  assert(result.path.every(edge=>!result.exclusions.has(edge.d)),context)
  assert.equal(result.bottleneck,undefined,context)
}
for(let mask=0;mask<8;mask++){
  for(const reverse of [false,true]){
    for(const reverseDoors of [false,true]) checkJunction(mask,reverse,reverseDoors)
  }
}
const compact={widthMm:750,sideGapMm:50,turnMm:1300,maxSlopePct:8,allowSteps:true}
const robot=(changes={},fixture=sample(),blocked=false)=>
  robotRoutes(fixture,'Studio','Lab',{...compact,...changes},blocked)
for(const fixture of [sample(),sample('repeat')]){
  const {path,backup}=robot({},fixture)
  assert.deepEqual(path.map(e=>e.to),['Gallery','Lab'])
  assert.deepEqual(backup.map(e=>e.to),['Lobby','Lounge','Atrium','Lab'])
  assert(backup.every(e=>!path.some(p=>p.d.x===e.d.x&&p.d.y===e.d.y)))
}
for(const change of [{widthMm:751},{sideGapMm:51},{turnMm:1301},{maxSlopePct:7},{allowSteps:false}]){
  const r=robot(change)
  assert.equal(r.detour,2)
  assert.equal(r.backup,undefined)
  assert.equal(robot(change,sample(),true).path,undefined)
}
assert.equal(robot({widthMm:920}).bottleneck.mm,20)
assert.equal(robot({},sample('cut')).path,undefined)
const unknownStep=sample()
delete unknownStep.doors[2].step
assert.equal(robot({},unknownStep).detour,2)
assert.throws(()=>robot({sideGapMm:-1}),RangeError)
assert.throws(()=>robot({allowSteps:undefined}),RangeError)
assert.deepEqual(robotRoutes(sample(),'Lab','Lab',compact).path,[])
// A shared last door prevents a disjoint backup but still permits a local bypass.
const branch=sample()
branch.doors.push({x:290,y:170,widthMm:1000,slopePct:4,step:false})
const original=JSON.stringify(branch)
for(const reverse of [false,true]){
  const [a,b]=reverse?['Lab','Studio']:['Studio','Lab']
  const report=robotRoutes(branch,a,b,{...compact,allowSteps:false})
  assert.equal(report.backup,undefined)
  const bypass=report.closures.find(c=>c.d.x===290)
  assert.equal(bypass.path.length,4)
  assert(bypass.path.some(e=>e.d.x===380&&e.d.y===245))
  assert.equal(report.closures.find(c=>c.d.x===380).path,undefined)
}
assert.equal(JSON.stringify(branch),original)
assert.equal(robot({},sample('repeat')).closures[0].path.length,4)
assert(robot({},sample(),true).closures.every(c=>!c.path&&c.connected))
const tree=sample()
tree.doors.splice(5,1)
assert(robot({},tree).closures.every(c=>!c.path&&!c.connected))
assert.deepEqual(robot({},sample('cut')).closures,[])
console.log('Graph and routing checks passed, including 32 junction cases')
