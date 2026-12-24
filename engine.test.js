const test=require('node:test')
const assert=require('node:assert/strict')
const {sample,inspect,nearestWall,roomSpace,turnIn,analyze,openQuestions,secondWay,improvements,repairPlan,widthSteps,
  directions,robotLimits,robotRoutes,roomLabelPoint,widthToMm}=require('./engine')
const {clinic}=require('./plans')

const names=path=>path?.map(p=>p.to)
const run=(mode,flat=false,limits={})=>analyze(sample(mode),'Studio','Lab',flat,limits)
// Repeatable pseudo-random numbers, so a failure can be looked at again.
function dice(seed){
  return ()=>{
    seed=(seed+0x6d2b79f5)|0
    let t=Math.imul(seed^(seed>>>15),1|seed)
    t=(t+Math.imul(t^(t>>>7),61|t))^t
    return ((t^(t>>>14))>>>0)/4294967296
  }
}

test('doors join rooms by coordinates, and a bad door is left out',()=>{
  assert.deepEqual(names(run('ok').path),['Gallery','Lab'])
  assert.deepEqual(names(run('ok',true).path),['Lobby','Lounge','Atrium','Lab'])
  assert.deepEqual(run('cut').isolated.map(r=>r.name),['Lab'])
  assert.equal(run('cut').path,undefined)
  assert.equal(run('repeat').errors[0].reason,'Duplicate door')
  assert.equal(run('repeat').edges.length,6)
  assert.equal(run('offset').errors[0].reason,'Off shared wall')
  assert.equal(run('offset').path.length,4)
  assert.deepEqual(run('step',true).blocked.map(r=>r.name),['Lab'])
  assert.deepEqual(analyze(sample(),'Lab','Lab',true).path,[])
  const plan=sample()
  plan.doors.push({x:200,y:170})
  assert.equal(analyze(plan,'Lab','Studio',false).errors.length,1,'a corner belongs to no wall')
})

test('width and slope: equal passes, unknown does not',()=>{
  const route=(minWidthMm,maxSlopePct,flat=false,plan=sample())=>
    analyze(plan,'Studio','Lab',flat,{minWidthMm,maxSlopePct})
  assert.equal(route(850,8).path.length,2)
  for(const limits of [[851,8],[850,7.99],[1000,4]]) assert.equal(route(...limits).path.length,4)
  for(const limits of [[1001,8],[850,3.99]]){
    assert.equal(route(...limits).path,undefined)
    assert.equal(route(...limits).isolated.length,0)
  }
  assert.deepEqual([...route(900,6).exclusions.values()],[['850 mm < 900 mm','8% > 6%']])
  const missing=sample()
  delete missing.doors[1].widthMm
  assert.equal(route(850,8,false,missing).path.length,4)
  assert.equal(route(undefined,8,false,missing).path.length,2)
  const closed=sample()
  closed.doors[1].closed=true
  assert.equal(route(undefined,undefined,false,closed).path.length,4)
  assert.throws(()=>route(-1,8),RangeError)
  assert.throws(()=>route(850,NaN),RangeError)
})

test('turning circle: only a bend needs it, whichever way you go',()=>{
  for(const [from,to] of [['Studio','Lab'],['Lab','Studio']]){
    for(const [circle,mode,count] of [[1300,'block',2],[1301,'ok',4],[1700,'ok',4],[1701,'ok',undefined]]){
      const r=analyze(sample(mode),from,to,false,{minTurnMm:circle,minWidthMm:800})
      assert.equal(r.path?.length,count,from+' '+circle)
    }
  }
  assert.equal(analyze(sample(),'Lobby','Gallery',false,{minTurnMm:1800}).path.length,2,'straight through')
  const room={x:0,y:0,w:1000,h:1000}
  assert.deepEqual(turnIn(room,{x:0,y:500},{x:1000,y:500}),{bend:false,side:'ahead'})
  assert.deepEqual(turnIn(room,{x:0,y:500},{x:500,y:1000}),{bend:true,side:'right'})
  assert.deepEqual(turnIn(room,{x:0,y:500},{x:500,y:0}),{bend:true,side:'left'})
  assert.equal(turnIn(room,{x:0,y:100},{x:0,y:900}).bend,true)
  const hall={x:0,y:0,w:9000,h:2000}
  assert.equal(turnIn(hall,{x:1000,y:0},{x:3000,y:2000}).bend,false,'45° is still straight on')
  assert.equal(turnIn(hall,{x:1000,y:0},{x:3001,y:2000}).bend,true)
  // Without a recorded circle the short side of the room is the most it can be.
  const plan=clinic()
  assert.equal(analyze(plan,'Reception','Toilet',false,{minTurnMm:2000}).path.length,2)
  assert.equal(analyze(plan,'Reception','Toilet',false,{minTurnMm:2001}).path,undefined)
})

test('a cupboard stops whoever is wider than the gap beside it',()=>{
  const way=minWidthMm=>analyze(sample('block'),'Studio','Lab',true,{minWidthMm})
  assert.equal(way(800).path.length,4)
  assert.equal(way(801).path,undefined)
  assert.deepEqual([...way(801).tight].map(r=>r.name),['Lounge'])
  assert.equal(way(900).bottleneck.mm,100)
  assert.deepEqual(way(900).bottleneck.locations.map(l=>l.label),['Lounge passage'])
  const full=sample('block')
  Object.assign(full.obstacles[0],{y:170,h:150})
  assert.deepEqual(analyze(full,'Studio','Lab',true).blocked.map(r=>r.name),['Atrium','Lab'],'nobody walks through it')
  full.doors.splice(2,1)
  assert.deepEqual(analyze(full,'Studio','Lab',false).isolated.map(r=>r.name),['Atrium','Lab'])
})

/* The ways inside a room, checked against a flood fill over every whole unit.
   All sizes are whole and even, so walls and blocks lie on the same raster. */
test('300 random rooms: a way exists exactly where a flood fill finds one',()=>{
  const roll=dice(7),pick=(a,b)=>a+Math.floor(roll()*(b-a+1))
  let ways=0,none=0
  for(let n=0;n<300;n++){
    const r={x:0,y:0,w:pick(12,30),h:pick(12,30)},w=2*pick(1,3)
    const blocks=Array.from({length:pick(1,4)},()=>({x:pick(-2,r.w-2),y:pick(-2,r.h-2),w:pick(2,14),h:pick(2,14)}))
    const p={x:0,y:pick(w/2,r.h-w/2)},q=roll()<.5?{x:r.w,y:pick(w/2,r.h-w/2)}:{x:pick(w/2,r.w-w/2),y:r.h}
    const found=roomSpace(r,blocks,w).way(p,q),m=w/2
    const free=(x,y)=>x>=m&&y>=m&&x<=r.w-m&&y<=r.h-m&&
      blocks.every(b=>x<=b.x-m||x>=b.x+b.w+m||y<=b.y-m||y>=b.y+b.h+m)
    const a=[Math.max(m,p.x),p.y],z=[Math.min(q.x,r.w-m),Math.min(q.y,r.h-m)]
    const seen=new Set(),queue=free(...a)?[[...a,0]]:[]
    let steps=null
    for(const [x,y,k] of queue){
      if(seen.has(x+','+y)) continue
      seen.add(x+','+y)
      if(x===z[0]&&y===z[1]) steps??=k
      for(const [u,v] of [[1,0],[-1,0],[0,1],[0,-1]]) if(free(x+u,y+v)) queue.push([x+u,y+v,k+1])
    }
    assert.equal(Boolean(found),steps!==null,JSON.stringify({r,w,blocks,p,q}))
    if(!found){none++;continue}
    ways++
    // Never longer than along the raster, never shorter than a straight line.
    assert(found.length<=steps+2*m+1e-9&&found.length>=Math.hypot(p.x-q.x,p.y-q.y)-1e-9)
    const inner=found.points.slice(1,-1)
    for(let i=1;i<inner.length;i++) for(let t=0;t<=1;t+=1/64){
      const x=inner[i-1].x+(inner[i].x-inner[i-1].x)*t,y=inner[i-1].y+(inner[i].y-inner[i-1].y)*t
      assert(blocks.every(b=>x<=b.x-m+1e-9||x>=b.x+b.w+m-1e-9||y<=b.y-m+1e-9||y>=b.y+b.h+m-1e-9))
    }
  }
  assert(ways>60&&none>60,ways+' ways, '+none+' without')
})

// A grid of rooms with random sizes, doors, limits and cupboards.
function randomPlan(roll){
  const pick=(a,b)=>a+Math.floor(roll()*(b-a+1))
  const xs=[0],ys=[0],nx=pick(2,3),ny=pick(1,2)
  for(let i=0;i<nx;i++) xs.push(xs.at(-1)+100*pick(20,50))
  for(let i=0;i<ny;i++) ys.push(ys.at(-1)+100*pick(20,50))
  const plan={mmPerUnit:1,rooms:[],doors:[],obstacles:[]}
  const door=(x,y)=>plan.doors.push({x,y,widthMm:pick(7,12)*100,step:roll()<.15,slopePct:pick(0,8)})
  for(let j=0;j<ny;j++) for(let i=0;i<nx;i++){
    const r={name:'R'+plan.rooms.length,x:xs[i],y:ys[j],w:xs[i+1]-xs[i],h:ys[j+1]-ys[j]}
    if(roll()<.4) r.turnMm=pick(10,20)*100
    plan.rooms.push(r)
    if(i+1<nx) for(let k=pick(0,2);k>0;k--) door(xs[i+1],ys[j]+100*pick(6,r.h/100-6))
    if(j+1<ny) for(let k=pick(0,2);k>0;k--) door(xs[i]+100*pick(6,r.w/100-6),ys[j+1])
    if(roll()<.4) plan.obstacles.push({x:r.x+100*pick(2,r.w/100-8),y:r.y+100*pick(2,r.h/100-8),w:600,h:600})
  }
  plan.doors=plan.doors.filter((d,i)=>plan.doors.findIndex(e=>e.x===d.x&&e.y===d.y)===i)
  return plan
}

test('150 random plans: the way found is the shortest of all possible ones',()=>{
  const roll=dice(11)
  let compared=0
  for(let n=0;n<150;n++){
    const plan=randomPlan(roll),flat=roll()<.5
    const limits=roll()<.2?{}:{minWidthMm:800+100*Math.floor(roll()*3),minTurnMm:roll()<.5?1500:undefined}
    const from=plan.rooms[0].name,to=plan.rooms.at(-1).name
    const result=analyze(plan,from,to,flat,limits)
    // Every order of doors, each door at most once in each direction.
    const w=limits.minWidthMm??1,space=new Map(plan.rooms.map(r=>[r.name,roomSpace(r,plan.obstacles,w)]))
    const passes=d=>(!flat||!d.step)&&(limits.minWidthMm===undefined||d.widthMm>=w)
    const circle=r=>r.turnMm??Math.min(r.w,r.h)
    let best=Infinity
    const go=(name,entry,length,used)=>{
      if(length>=best) return
      const r=plan.rooms.find(r=>r.name===name)
      if(name===to){
        const last=space.get(name).fromMiddle(entry)
        if(last) best=Math.min(best,length+last.length)
      }
      for(const {a,b,d} of result.edges){
        if((a!==name&&b!==name)||d===entry||!passes(d)) continue
        const next=a===name?b:a,key=result.edges.findIndex(e=>e.d===d)+next
        if(used.has(key)) continue
        if(entry&&limits.minTurnMm>circle(r)&&turnIn(r,entry,d).bend) continue
        const step=entry?space.get(name).way(entry,d):space.get(name).fromMiddle(d)
        if(step) go(next,d,length+step.length,new Set([...used,key]))
      }
    }
    go(from,null,0,new Set())
    assert.equal(Boolean(result.path),best<Infinity,JSON.stringify({n,plan,limits,flat}))
    if(result.path){
      assert(Math.abs(result.length-best)<1e-6,n+': '+result.length+' / '+best)
      compared++
      const back=analyze(plan,to,from,flat,limits)
      assert(!back.path||limits.minTurnMm||Math.abs(back.length-result.length)<1e-6,'same length back')
      // The drawn line runs from door to door without a break.
      const line=[...result.path.flatMap(p=>p.way),...result.tail]
      const total=line.slice(1).reduce((n,p,i)=>n+Math.hypot(p.x-line[i].x,p.y-line[i].y),0)
      assert(Math.abs(total-result.length)<1e-6)
    }
  }
  assert(compared>50,compared+' plans had a way')
})

test('the smallest shortfall that would open the way',()=>{
  const block=(limits,mode='block')=>analyze(sample(mode),'Studio','Lab',true,limits).bottleneck
  assert.equal(block({minWidthMm:900}).mm,100)
  assert.equal(block({minWidthMm:1050}).mm,250)
  assert.equal(analyze(sample(),'Studio','Lab',false,{minWidthMm:1050,minTurnMm:1500}).bottleneck.mm,50)
  // Block the bypass to look at the gallery door and its turning circle alone.
  for(const dw of [-1,0,1]) for(const dt of [-1,0,1]) for(const back of [false,true]){
    const plan=sample('block'),[a,b]=back?['Lab','Studio']:['Studio','Lab']
    const r=analyze(plan,a,b,false,{minWidthMm:850+dw,minTurnMm:1300+dt}),gap=Math.max(0,dw,dt)
    const expected=[]
    if(dw>0) expected.push([(back?'Gallery – Studio':'Studio – Gallery')+' door (380, 95)',dw])
    if(dt>0) expected.push(['Gallery turn diameter',dt])
    if(back) expected.reverse()
    assert.equal(r.path?.length,gap?undefined:2)
    assert.deepEqual(r.bottleneck?.locations.map(l=>[l.label,l.mm]),gap?expected:undefined)
    assert.equal(r.bottleneck?.mm,gap||undefined)
  }
  assert.equal(run('cut',false,{minWidthMm:900}).bottleneck,undefined,'no way for anyone')
  assert.equal(analyze(sample('cut'),'Studio','Atrium',false,{minWidthMm:900,maxSlopePct:3}).bottleneck,undefined,'slope has no mm')
})

test('what to change: one door, two doors together, a cupboard, a tight room',()=>{
  const plan=clinic(),wheelchair={minWidthMm:900,minTurnMm:1500}
  const label=({item,kind})=>kind==='door'?'door '+(plan.doors.indexOf(item)+1):kind
  assert.deepEqual(improvements(plan,'Reception','Toilet',true,wheelchair).map(i=>[label(i),i.opened]),
    [['door 6',['Toilet']],['door 8',['Storage']],['door 9',['Storage']]])
  const steps=repairPlan(plan,'Reception',true,wheelchair)
  assert.deepEqual(steps.map(s=>[s.items.map(label),s.opened]),[[['door 6'],['Toilet']],[['door 9'],['Storage']]])
  // Do the work in that order: after each step the promised rooms are open.
  const large=robotLimits({widthMm:920,sideGapMm:50,turnMm:1700,maxSlopePct:4,allowSteps:false})
  const work=repairPlan(plan,'Reception',true,large),exempt=new Set()
  let shut=analyze(plan,'Reception','Toilet',true,large).blocked.length
  for(const {items,opened} of work){
    items.forEach(({item})=>exempt.add(item))
    const r=analyze(plan,'Reception','Toilet',true,{...large,exempt})
    assert.equal(r.blocked.length,shut-opened.length)
    shut=r.blocked.length
  }
  assert.equal(shut,0)
  assert(work.some(s=>s.items.some(i=>i.kind==='block')))
  assert.deepEqual(repairPlan(sample(),'Studio',false,{minTurnMm:1500}).length,0,'every room can be entered')
  const [best]=improvements(sample(),'Studio','Lab',false,{minTurnMm:1500})
  assert.equal(best.kind,'turn')
  assert(best.saved*40>10000,'the gallery saves more than 10 m')
})

test('150 random plans: the order of work opens every room that can be opened',()=>{
  const roll=dice(23)
  let steps=0
  for(let n=0;n<150;n++){
    const plan=randomPlan(roll),limits={minWidthMm:1000,minTurnMm:1500},start='R0'
    const work=repairPlan(plan,start,true,limits),exempt=new Set(work.flatMap(s=>s.items.map(i=>i.item)))
    const after=analyze(plan,start,start,true,{...limits,exempt})
    // No room is that narrow, so whatever has a door for people is open now.
    assert.deepEqual(after.blocked.map(r=>r.name),[],JSON.stringify({n,plan}))
    steps+=work.length
  }
  assert(steps>75,steps+' steps in all')
})

test('how wide a traveller may be',()=>{
  const rows=widthSteps(sample(),'Studio','Lab',false)
  assert.deepEqual(rows.map(r=>[r.upTo,r.count]),[[850,2],[1000,4]])
  assert.deepEqual(widthSteps(sample('block'),'Studio','Lab',true).map(r=>[r.upTo,r.count]),[[800,4]])
  for(const {upTo,count} of rows){
    assert.equal(run('ok',false,{minWidthMm:upTo}).path.length,count)
    assert.notEqual(run('ok',false,{minWidthMm:upTo+1}).path?.length,count)
  }
})

test('directions turn the way a person would',()=>{
  const plan=clinic(),{path}=analyze(plan,'Reception','Toilet',false)
  assert.deepEqual(directions(plan,'Reception',path).map(s=>[s.room,s.turn,s.door]),
    [['Reception',null,0],['Corridor','left',5],['Toilet',null,null]])
  const back=analyze(plan,'Toilet','Reception',false).path
  assert.equal(directions(plan,'Toilet',back)[1].turn,'left','from the south, the west is on the left')
})

test('robots: limits, a second way and one closed door',()=>{
  const compact={widthMm:750,sideGapMm:50,turnMm:1300,maxSlopePct:8,allowSteps:true}
  const robot=(change={},plan=sample())=>robotRoutes(plan,'Studio','Lab',{...compact,...change})
  for(const plan of [sample(),sample('repeat')]){
    const {path,backup}=robot({},plan)
    assert.deepEqual(names(path),['Gallery','Lab'])
    assert.deepEqual(names(backup),['Lobby','Lounge','Atrium','Lab'])
  }
  for(const change of [{widthMm:751},{sideGapMm:51},{turnMm:1301},{maxSlopePct:7},{allowSteps:false}]){
    assert.equal(robot(change).detour,2)
    assert.equal(robot(change).backup,undefined)
    assert.equal(robot(change,sample('block')).path,undefined)
  }
  assert.equal(robot({widthMm:920}).bottleneck.mm,20)
  assert.equal(robot().closures[0].path.length,4)
  assert(robot({},sample('block')).closures.every(c=>!c.path&&c.connected),'the cupboard shuts the other way')
  const unknown=sample()
  delete unknown.doors[2].step
  assert.equal(robot({},unknown).detour,2)
  assert.throws(()=>robot({sideGapMm:-1}),RangeError)
  assert.throws(()=>robot({allowSteps:undefined}),RangeError)
  assert.deepEqual(secondWay(sample('cut'),'Studio','Lounge',false,{},analyze(sample('cut'),'Studio','Lounge',false).path).path,undefined)
})

test('32 ways through one junction, all limits combined',()=>{
  for(let mask=0;mask<8;mask++) for(const back of [false,true]) for(const swapped of [false,true]){
    const plan=sample(mask&4?'block':'ok')
    plan.rooms.find(r=>r.name==='Atrium').turnMm=1500
    plan.rooms.find(r=>r.name==='Gallery').turnMm=1700
    plan.doors.push({x:290,y:170,widthMm:1000,slopePct:4,step:false})
    if(swapped) plan.doors.reverse()
    const stepFree=Boolean(mask&1),tight=Boolean(mask&2),block=Boolean(mask&4),open=[]
    if(!stepFree) open.push('Studio Gallery Lab')
    if(!tight) open.push('Studio Atrium Lab')
    if(!block) open.push('Studio Lobby Lounge Atrium Lab')
    const [a,b]=back?['Lab','Studio']:['Studio','Lab']
    const r=analyze(plan,a,b,stepFree,{minWidthMm:850,maxSlopePct:8,minTurnMm:tight?1501:1500})
    if(!open.length){
      assert.equal(r.path,undefined)
      assert.deepEqual(r.bottleneck.locations.map(l=>[l.label,l.mm]),[['Atrium turn diameter',1]])
      continue
    }
    const way=[a,...names(r.path)]
    if(back) way.reverse()
    assert(open.includes(way.join(' ')),way.join(' '))
    assert.equal(way.length,Math.min(...open.map(o=>o.split(' ').length)))
  }
})

test('faults: all of them at once, and the first one that stops routing is thrown',()=>{
  const plan=clinic()
  plan.rooms[4].name=plan.rooms[2].name
  plan.rooms[6].x=null
  plan.doors[0].y='5'
  assert.deepEqual(inspect(plan).map(f=>f.code),['twin','size','point'])
  assert.throws(()=>analyze(plan,'Reception','Toilet',false),e=>e.fault.code==='twin'&&/Duplicate room name/.test(e.message))
  const codes=mode=>inspect(clinic(mode)).map(f=>f.code)
  assert.deepEqual(['ok','offset','repeat','cut','names','overlap','coords','gap'].map(codes),
    [[],['loose'],['repeat'],[],['twin'],['overlap'],['size'],['loose']])
  assert.equal(inspect(clinic('gap'))[0].gap.mm,1)
  assert.equal(inspect({rooms:[]})[0].code,'empty')
  assert.equal(inspect(null)[0].code,'empty')
})

test('names, rectangles and coordinates that are no plan',()=>{
  function check(change){
    const plan={rooms:[{name:'A',x:-10,y:0,w:10,h:10},{name:'B',x:0,y:2,w:5,h:4}],doors:[{x:0,y:4}]}
    change(plan)
    return analyze(plan,'A','B',false)
  }
  assert.equal(check(()=>{}).path.length,1)
  assert.equal(check(p=>{p.rooms[1].y=10}).errors.length,1,'rooms that touch at a corner')
  for(const name of ['A',' A ']) assert.throws(()=>check(p=>{p.rooms[1].name=name}),/Duplicate room name/)
  for(const name of [null,42,'  ']) assert.throws(()=>check(p=>{p.rooms[1].name=name}),/Invalid room name/)
  for(const x of [-.001,-4,-9]) assert.throws(()=>check(p=>{p.rooms[1].x=x}),/overlap/)
  for(const field of ['x','y','w','h']) for(const value of [NaN,Infinity,-Infinity,null,undefined,'2'])
    assert.throws(()=>check(p=>{p.rooms[1][field]=value}),/Invalid room rectangle/)
  for(const field of ['w','h']) for(const value of [0,-1])
    assert.throws(()=>check(p=>{p.rooms[1][field]=value}),/Invalid room rectangle/)
  assert.throws(()=>check(p=>{p.rooms[1].x=1e30}),/Invalid room rectangle/)
  assert.throws(()=>check(p=>{p.doors[0].y='4'}),/Invalid door coordinates/)
  assert.throws(()=>check(p=>{p.obstacles=[{x:NaN,y:2,w:1,h:1}]}),/Invalid obstacle rectangle/)
})

test('a gap or an overlap of 0.1 mm is found and measured',()=>{
  for(const mmPerUnit of [1,10]) for(const axis of ['x','y']) for(const delta of [-5,-1,-.1,0,.1,1,5]){
    const cross=axis==='x'?'y':'x',a={name:'A',x:0,y:0,w:100,h:100},b={...a,name:'B',[axis]:100+delta/mmPerUnit}
    const plan={rooms:[b,a],doors:[{[axis]:100,[cross]:50}],mmPerUnit},go=()=>analyze(plan,'A','B',false)
    if(delta<0) assert.throws(go,e=>e.message.includes((axis==='x'?'Width ':'height ')+-delta+' mm'))
    else if(!delta) assert.equal(go().path.length,1)
    else assert.equal(go().errors[0].gap,'Gap '+delta+' mm between A and B at '+axis+' = 100 to '+b[axis]+', '+cross+' = 50')
  }
})

test('the nearest shared wall, away from its ends',()=>{
  const {rooms}=clinic(),wall=(x,y,clear)=>{
    const {a,b,...p}=nearestWall(rooms,{x,y},clear)
    return [p.x,p.y,a.name,b.name]
  }
  assert.deepEqual(wall(6500,6700),[6500,7000,'Corridor','Toilet'])
  assert.deepEqual(wall(5100,6900,500),[5500,7000,'Corridor','Toilet'])
  assert.deepEqual(wall(5900,100),[6000,100,'Reception','Waiting room'])
  assert.equal(nearestWall([rooms[0]],{x:0,y:0}),null)
  for(const p of [[0,0],[18000,12000],[5000,7000],[9000,6000]]){
    const {x,y}=nearestWall(rooms,{x:p[0],y:p[1]})
    assert.deepEqual(inspect({rooms,doors:[{x,y}]}),[],'always a place where a door can be')
  }
})

test('a door that nobody measured is a question, not a wall',()=>{
  const room=(name,x)=>({name,x,y:0,w:4000,h:4000}),door=(x,widthMm)=>({x,y:2000,...(widthMm&&{widthMm}),step:false,slopePct:0})
  const plan=(...widths)=>({mmPerUnit:1,rooms:['A','B','C'].map((n,i)=>room(n,i*4000)),doors:widths.map((w,i)=>door((i+1)*4000,w)),obstacles:[]})
  const ask=p=>{
    const {path,doors,rooms}=openQuestions(p,'A','C',true,{minWidthMm:900,maxSlopePct:8})
    return [path?.length??null,doors.map(d=>p.doors.indexOf(d)),rooms.map(r=>r.name)]
  }
  assert.deepEqual(ask(plan(undefined,undefined)),[2,[0,1],['B','C']])
  assert.deepEqual(ask(plan(900,undefined)),[2,[1],['C']])
  assert.deepEqual(ask(plan(undefined,800)),[null,[],['B']],'a known narrow door still stops')
  assert.deepEqual(ask(plan(900,900)),[null,[],[]])
  const slope=plan(900,900)
  delete slope.doors[1].slopePct
  assert.deepEqual(ask(slope),[2,[1],['C']])
  const step=plan(900,undefined)
  step.doors[1].step=true
  assert.deepEqual(ask(step),[null,[],[]],'a step stops whatever the width is')
})

test('labels stay inside rooms of any outline',()=>{
  const L=[[0,0],[10,0],[10,2],[2,2],[2,10],[0,10]].map(([x,y])=>({x,y}))
  const inside=({x,y})=>(x>0&&x<10&&y>0&&y<2)||(x>0&&x<2&&y>0&&y<10)
  for(const ring of [L,L.toReversed(),[...L,L[0]],L.map(p=>({x:p.x+1e9,y:p.y-1e9}))]){
    const o=ring===L||ring.length===7||ring[0].x<1e6?{x:0,y:0}:{x:1e9,y:-1e9},p=roomLabelPoint(ring)
    assert(inside({x:p.x-o.x,y:p.y-o.y}))
  }
  for(const ring of [null,[],[{x:0,y:0},{x:1,y:1}],[{x:0,y:0},{x:1,y:1},{x:2,y:2}]]) assert.throws(()=>roomLabelPoint(ring))
})

test('widths in m, cm and mm are the same width',()=>{
  for(const mm of [1,1001,849.9,850,850.1,1e6]) for(const [unit,by] of [['mm',1],['cm',10],['m',1000]])
    assert.equal(widthToMm(Number((mm/by).toPrecision(15)),unit),mm)
  assert.equal(widthToMm(1.001,'m'),1001)
  for(const [value,unit] of [[-1,'m'],[NaN,'m'],[1,'ft'],[1e308,'m']]) assert.throws(()=>widthToMm(value,unit),RangeError)
})
