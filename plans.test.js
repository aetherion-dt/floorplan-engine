const test=require('node:test')
const assert=require('node:assert/strict')
const {sample,inspect,analyze,repairPlan}=require('./engine')
const {clinic,clinicFaults,rounds,inMm,travellers,repair,meet,moveWall,toFile,fromFile,pack,unpack}=require('./plans')

test('every example has the fault it is named after, and the button clears it',()=>{
  assert.deepEqual(inspect(clinic()),[])
  for(const mode of Object.keys(clinicFaults)){
    const plan=clinic(mode),faults=inspect(plan)
    if(mode==='cut'){
      assert.deepEqual(analyze(plan,'Reception','Toilet',false).isolated.map(r=>r.name),['Treatment 1'])
      continue
    }
    assert.equal(faults.length,1,mode)
    const next=repair(plan,faults[0])
    if(mode==='coords') assert.equal(next,null,'nobody but the person at the plan knows the number')
    else assert.deepEqual(inspect(next),[],mode)
    assert.deepEqual(inspect(plan).length,1,'the plan itself is left alone')
  }
  // Moved as a whole, a room overlaps on one side and leaves a gap on the other.
  let six=inMm(sample('overlap'))
  for(const code of ['overlap','loose']){
    assert.equal(inspect(six)[0].code,code)
    six=repair(six,inspect(six)[0])
  }
  assert.deepEqual(inspect(six),[])
})

test('a missing name, two bad doors and three rooms with one name',()=>{
  let plan=clinic('offset')
  plan.doors.push({...plan.doors[0]})
  plan.rooms[0].name=' '
  plan.rooms[1].name=plan.rooms[2].name=plan.rooms[4].name
  for(let i=0;i<10&&inspect(plan).length;i++) plan=repair(plan,inspect(plan)[0])
  assert.deepEqual(inspect(plan),[])
  assert.equal(new Set(plan.rooms.map(r=>r.name)).size,8)
})

test('the four checks count 3, 2, 2 and 1 open faults',()=>{
  assert.deepEqual(rounds.map(p=>inspect(p).length),[3,2,2,1])
})

test('trying each step of the work opens every room, for every traveller',()=>{
  for(const [who,{flat,limits}] of Object.entries(travellers)){
    let plan=clinic()
    for(const {items} of repairPlan(plan,'Reception',flat,limits)){
      // Items belong to the first plan, so look them up again by position.
      const first=clinic()
      for(const {item,kind} of items){
        const same=list=>list.find(o=>o.x===item.x&&o.y===item.y)
        plan=meet(plan,{kind,item:same(kind==='door'?plan.doors:kind==='turn'?plan.rooms:plan.obstacles)},{flat,limits})
      }
      assert.equal(first.doors.length,plan.doors.length)
    }
    assert.deepEqual(analyze(plan,'Reception','Toilet',flat,limits).blocked,[],who)
  }
  const unknown=clinic()
  delete unknown.doors[5].widthMm
  const {flat,limits}=travellers.wheelchair
  assert.equal(meet(unknown,{kind:'door',item:unknown.doors[5]},{flat,limits}).doors[5].widthMm,900)
})

test('a wall moves with both of its rooms and its doors',()=>{
  const plan=clinic(),wider=moveWall(plan,5,'left',4500)
  assert.deepEqual([wider.rooms[4].w,wider.rooms[5].x,wider.rooms[5].w],[4500,4500,3500])
  assert.deepEqual(inspect(wider),[])
  // The corridor wall touches four rooms below it. All of them follow.
  const lower=moveWall(plan,3,'bottom',7400)
  assert.deepEqual(lower.rooms.slice(4).map(r=>[r.y,r.h]),Array(4).fill([7400,4600]))
  assert.deepEqual(lower.doors.map(d=>d.y).filter(y=>y===7400).length,4)
  assert.deepEqual(inspect(lower),[])
  assert.equal(moveWall(plan,5,'left',-9000).rooms[4].w,300,'a room keeps 0.30 m')
  assert.equal(moveWall(plan,5,'left',99999).rooms[5].w,300)
  assert.deepEqual(plan,clinic())
})

test('a saved plan reads back the same and carries its graph',()=>{
  const plan=clinic(),data=JSON.parse(toFile(plan,'Clinic'))
  assert.deepEqual(fromFile(JSON.stringify(data)),plan)
  assert.equal(data.graph.edges.length,9)
  assert.deepEqual(data.graph.edges[5],{a:'Corridor',b:'Toilet',door:5,widthMm:800})
  const six=fromFile(JSON.stringify(sample()))
  assert.deepEqual([six.mmPerUnit,six.rooms[1].x,six.doors[1].x,six.doors[1].widthMm],[1,8000,15200,850])
  assert.equal(analyze(six,'Studio','Lab',false).path.length,2)
  // Unknown stays unknown, also through a file.
  const holes=clinic('coords')
  delete holes.doors[5].widthMm
  const back=fromFile(toFile(holes))
  assert.equal(back.rooms[6].x,null)
  assert.equal('widthMm' in back.doors[5],false)
})

test('files that are no plan say why',()=>{
  const code=text=>{
    try{fromFile(text)}catch(e){return e.code}
  }
  assert.equal(code('{'),'json')
  for(const text of ['null','{}','{"rooms":[]}','{"rooms":[1]}','{"rooms":{}}','{"rooms":[{}],"mmPerUnit":0}']) assert.equal(code(text),'shape',text)
  assert.equal(code(JSON.stringify({rooms:Array(201).fill({})})),'large')
  assert.equal(code(' '.repeat(1e6+1)),'large')
  // Fields nobody asked for do not come along.
  assert.equal(fromFile('{"rooms":[{"name":"A","x":0,"y":0,"w":1,"h":1,"onclick":"x"}]}').rooms[0].onclick,undefined)
})

test('a plan travels in a link',async()=>{
  const plan=clinic()
  plan.rooms[0].name='접수 & 로비 ロビー'
  plan.doors[2].closed=true
  delete plan.doors[6].widthMm
  const text=await pack(plan)
  assert.match(text,/^1[\w-]+$/)
  assert(text.length<700,text.length+' characters')
  assert.deepEqual(await unpack(text),plan)
  for(const bad of ['','1','1abc','0e30','zzz']) await assert.rejects(unpack(bad),e=>['link','shape','json'].includes(e.code),bad)
})
