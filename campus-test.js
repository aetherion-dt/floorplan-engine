const assert=require('node:assert/strict')
const build=require('./campus')
const start=performance.now(),c=build(),elapsed=performance.now()-start
assert.equal(c.floors.size,100)
assert.equal(c.zones.length,1800)
assert.equal(c.search('meeting').length,600)
assert.equal(c.search('C48').length,18)
assert.equal(c.search('C49').length,0)
for(const z of c.zones){
  assert.equal(c.search(z.id)[0],z)
  for(const {to,via} of c.links[z.n]){
    const other=c.zones[to]
    assert(c.links[to].some(e=>e.to===z.n&&e.via===via))
    if(!via) assert(z.level===other.level&&Math.abs(z.x-other.x)+Math.abs(z.y-other.y)===1)
    else if(via==='Bridge') assert(z.floor===1&&other.floor===1)
    else assert(z.tower===other.tower&&Math.abs(z.floor-other.floor)===1&&z.code===other.code)
  }
}
const trip=opts=>c.route('A01-Z4','C48-M1',opts)
assert.equal(trip().filter(s=>s.via==='Bridge').length,2)
assert.equal(trip().filter(s=>s.via==='West lift').length,47)
const closed=['West lift']
const detour=trip({closed})
assert(detour.length>trip().length&&detour.every(s=>s.via!=='West lift'))
closed.push('East lift')
assert.equal(trip({closed}),null)
assert(trip({closed,flat:false}).some(s=>s.via==='Stairs'))
assert.equal(trip({closed:['Bridge']}),null)
assert.equal(c.route('C48-M1','C48-M1').length,1)
assert.throws(()=>c.route('X','A01-M1'),RangeError)
// Independent floor-to-tower checks. Every trip must descend to level 01
// and traverse the exact chain of first-floor bridges in either direction.
const heights={A:20,B:32,C:48}
let trips=0
for(const [tower,height] of Object.entries(heights)){
  for(let floor=1;floor<=height;floor++) for(const target of Object.keys(heights)){
    if(target===tower) continue
    const from=tower+String(floor).padStart(2,'0')+'-Z4'
    const to=target+heights[target]+'-Z4'
    const path=c.route(from,to)
    const distance=Math.abs('ABC'.indexOf(tower)-'ABC'.indexOf(target))
    const vertical=floor+heights[target]-2
    assert.equal(path.length-1,vertical+9*distance)
    assert.equal(path.filter(s=>s.via==='Bridge').length,distance)
    assert.equal(path.filter(s=>s.via.endsWith('lift')).length,vertical)
    assert.equal(c.route(from,to,{closed:['Bridge']}),null)
    trips++
  }
}
assert.equal(trips,200)
function corrupt(change,reason){
  const fixture=build()
  change(fixture)
  assert.throws(fixture.validate,reason)
}
corrupt(f=>f.floors.get('C48').pop(),/Missing floor or zone/)
corrupt(f=>{f.floors.get('B32')[1].x=0},/Invalid grid cell/)
corrupt(f=>{f.links[0].pop()},/Missing link/)
corrupt(f=>{f.links[0].push(f.links[0][0])},/duplicate link/)
corrupt(f=>{f.links[17].find(e=>e.via==='Bridge').to=f.floors.get('C01')[9].n},/Unexpected/)
corrupt(f=>{f.links[9].find(e=>e.via==='West lift').to=f.floors.get('A03')[9].n},/Unexpected/)
corrupt(f=>{f.links[13].find(e=>e.via==='Stairs').via='West lift'},/Unexpected/)
console.log(trips,'tower routes and bridge closures, 7 malformed plans passed')
function bench(label,fn){
  const times=[]
  for(let i=0;i<1000;i++){
    const t=performance.now()
    assert(fn(i))
    times.push(performance.now()-t)
  }
  times.sort((a,b)=>a-b)
  console.log(label,'1000 queries p95 ms',times[949].toFixed(4))
}
console.log('Index ms',elapsed.toFixed(2),'edges',c.links.reduce((s,x)=>s+x.length,0)/2)
bench('Prefix',i=>c.search(c.zones[i*37%1800].level).length===18)
bench('Route',i=>c.route(c.zones[i*37%1800].id,c.zones[(1799-i*43%1800)].id))

// Count floors independently of graph traversal. Only level 01 has bridges.
for(const [tower,height] of Object.entries(heights)){
  for(const floor of [1,height]){
    const start=tower+String(floor).padStart(2,'0')+'-Z4'
    const [lifts,bridge]=c.closureImpact(start)
    assert.equal(lifts.name,'Both lifts')
    assert.equal(lifts.lost,1800-(floor===1?54:18))
    assert.equal(bridge.name,'Bridge')
    assert.equal(bridge.lost,1800-height*18)
    const stairs=c.closureImpact(start,false)
    assert.equal(stairs[0].name,'Bridge')
    assert(stairs.slice(1).every(row=>row.lost===0))
  }
}
// From the west entrance, 8 of 9 columns on every upper floor pay
// an extra 16,14,...,2 edges per row when only the east lift runs.
assert.deepEqual(c.closureImpact('A01-Z4')[2],
  {name:'West lift',lost:0,longer:97*16,extra:97*2*72})
assert.throws(()=>c.closureImpact('A21-Z4'),RangeError)
console.log('Closure ranking checks passed')

const bothLifts=['West lift','East lift']
for(const origin of ['A01-Z4','B32-M6','C48-M1']){
  for(const flat of [true,false]){
    for(const {name,lost,longer} of c.closureImpact(origin,flat)){
      const before=name==='Both lifts'?bothLifts:[name]
      assert.deepEqual(c.recovery(origin,flat,before,[]),{restored:lost,shorter:longer,stillLost:0})
    }
  }
}
assert.deepEqual(c.recovery('A01-Z4',true,bothLifts,['West lift']),{restored:1746,shorter:0,stillLost:0})
assert.deepEqual(c.recovery('A01-Z4',true,[...bothLifts,'Bridge'],['Bridge']),{restored:342,shorter:0,stillLost:1440})
assert.equal(c.recovery('A01-Z4',true,['East lift'],['West lift']),null)
assert.equal(c.recovery('A01-Z4',true,bothLifts,bothLifts),null)
console.log('24 full reopenings, partial recovery and non-recovery checks passed')

const explain=(closed,flat=true)=>c.reopeningOptions('A01-Z4','C48-M1',{closed,flat})
assert.deepEqual(explain(bothLifts),[
  {reopen:['West lift'],edges:66},{reopen:['East lift'],edges:82}
])
assert.deepEqual(explain(['Bridge']),[{reopen:['Bridge'],edges:66}])
assert.deepEqual(explain(bothLifts,false),[])
assert.deepEqual(explain(['West lift']),[])
assert.deepEqual(explain([...bothLifts,'Bridge']),[
  {reopen:['West lift','Bridge'],edges:66},{reopen:['East lift','Bridge'],edges:82}
])
assert.deepEqual(explain([...bothLifts,'Bridge'],false),[{reopen:['Bridge'],edges:74}])
assert.deepEqual(c.reopeningOptions('B32-M1','B32-M2',{closed:bothLifts}),[])
console.log('Reopening diagnostics passed')

// The floors add up to the ranking, and a way is the sum of its parts.
for(const origin of ['A01-Z4','B32-M6']) for(const flat of [true,false]) for(const {name,lost,longer} of c.closureImpact(origin,flat)){
  const floors=[...c.floorImpact(origin,flat,name==='Both lifts'?bothLifts:[name]).values()]
  assert.equal(floors.length,100)
  assert.equal(floors.reduce((sum,f)=>sum+f.lost,0),lost)
  assert.equal(floors.reduce((sum,f)=>sum+f.longer,0),longer)
}
assert.deepEqual(c.measure(trip()),{metres:170,floors:47,bridges:2})
assert.deepEqual(c.measure(trip({closed:['West lift']})),{metres:330,floors:47,bridges:2})
assert.deepEqual(c.measure(c.route('A01-M1','A01-M1')),{metres:0,floors:0,bridges:0})
console.log('Floor by floor impact and distances passed')
