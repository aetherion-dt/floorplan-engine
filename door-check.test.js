const test=require('node:test'),assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {checkDoor,checkTrip,widenOne,measureFirst,widthLimits,checkReadings}=require('./door-check')
const apartment=require('./apartment'),graph=require('./ifc-graph.json'),augmented=require('./ifc-augmented.json'),evidence=require('./ifc-evidence.json')
const {extractGraph,extractWing,findRoute}=require('./ifc-record')
const edges=new Function(readFileSync(__dirname+'/ifc-snapshot.js','utf8')+';return storedEdges')()
const rooms=Object.keys(apartment.rooms),code=new Map(graph.nodes.map(n=>[n.id,n.code]))

test('the apartment repeats the record: widths, rooms and door posts',()=>{
  assert.deepEqual(apartment.doors.map(d=>d.id).sort(),edges.map(e=>e.id).sort())
  for(const e of edges){
    const source=graph.edges.find(x=>x.id===e.id)
    assert.equal(source.widthMm,e.width)
    assert.deepEqual([code.get(source.a),code.get(source.b)].sort(),[e.a,e.b].sort())
  }
  assert.deepEqual(apartment.recorded,{spaces:graph.nodes.length,doors:graph.edges.length+graph.unresolved.length,
    both:graph.edges.length,inferred:augmented.inferred.length,open:augmented.unresolved.length})
})
test('every room is drawn on the side of the door where the model has it',()=>{
  for(const {id,from,along} of apartment.doors){
    const proof=evidence.doors.find(d=>d.id===id)
    from.forEach((v,i)=>assert(Math.abs(v-proof.origin[i])<.06,id))
    assert.deepEqual(along,proof.axis.slice(0,2).map(v=>v+0))
    const [ax,ay]=along
    // The first hits lie against the normal, the second ones along it.
    proof.hits.forEach((hits,side)=>{
      const {at}=apartment.rooms[code.get(hits[0][0])],across=(at[0]-from[0])*-ay+(at[1]-from[1])*ax
      assert(side?across>300:across<-300,id+' '+code.get(hits[0][0]))
    })
  }
})
test('56 ways at six widths agree with a separate walk through the original record',()=>{
  const near=new Map()
  for(const {a,b,id,widthMm} of graph.edges){
    if(!code.get(a).startsWith('3.')||!code.get(b).startsWith('3.')) continue
    for(const [u,v] of [[a,b],[b,a]]) near.set(u,[...near.get(u)??[],{to:v,id,widthMm}])
  }
  assert.equal(near.size,8)
  let cases=0
  const visit=(start,room,seen,doors)=>{
    if(doors.length){
      const least=Math.min(...doors.map(d=>d.widthMm))
      for(const delta of [-10,-9.9,0,.1,10,10.1]){
        const need=Number((least+delta).toFixed(1)),trip=checkTrip(edges,code.get(start),code.get(room),need,5)
        assert.deepEqual(trip.path.map(d=>d.id),doors.map(d=>d.id))
        assert.equal(trip.state,delta<=-10?'pass':delta<=10?'unsure':'fail')
        const exact=checkTrip(edges,code.get(start),code.get(room),need,0)
        assert.equal(exact.stop,doors.findIndex(d=>d.widthMm<need))
        cases++
      }
    }
    for(const d of near.get(room)) if(!seen.has(d.to)) visit(start,d.to,new Set([...seen,d.to]),[...doors,d])
  }
  for(const start of near.keys()) visit(start,start,new Set([start]),[])
  assert.equal(cases,336)
})
test('a limit is met exactly, also with an error at each post',()=>{
  const door={width:680}
  assert.equal(checkDoor(door,680).state,'pass')
  assert.equal(checkDoor(door,680.1).state,'fail')
  assert.deepEqual([670,670.1,690,690.1].map(mm=>checkDoor(door,mm,5).state),['pass','unsure','unsure','fail'])
  assert.deepEqual(checkDoor(door,680,.1),{door,margin:0,low:-.2,high:.2,state:'unsure'})
})
test('the door worth widening and the door worth measuring',()=>{
  const one=(from,need,error)=>widenOne(edges,rooms,from,need,error)
  assert.deepEqual(one('3.06',850,0).doors.map(d=>[d.door.id,d.by,d.rooms]),[['249851',170,['3.01']]])
  assert.deepEqual(one('3.01',850,0).doors.map(d=>[d.door.id,d.by,d.rooms.length]),[['249851',170,7]])
  assert.deepEqual(one('3.01',680,0),{several:0,doors:[]})
  const wide=one('3.06',930,5)
  assert.deepEqual([wide.several,wide.doors.map(d=>[d.door.id,d.by,d.rooms])],[6,[['244066',10,['3.05']]]])
  const first=(from,need)=>measureFirst(edges,rooms,from,need,5).map(d=>[d.door.id,d.rooms.length])
  assert.deepEqual(first('3.06',930),[['244066',6]])
  assert.deepEqual(first('3.05',930),[['249633',2]])
  assert.deepEqual(first('3.05',940.1),[])
  assert.deepEqual(widthLimits(edges),[{upTo:680,doors:7},{upTo:930,doors:6}])
})
test('location readings: a skipped room, a door too narrow and a quick return',()=>{
  const all=checkReadings(edges,[[0,'3.06'],[5,'3.05'],[17,'3.00'],[19,'3.01'],[21,'3.00']],850,0)
  assert.deepEqual(all.map(r=>[r.skipped,r.narrow?.door.id??null,r.back]),[[[],null,false],[['3.03'],null,false],[[],'249851',false],[[],'249851',true]])
  assert.equal(checkReadings(edges,[[0,'3.00'],[2,'3.01']],680,1)[0].unsure.door.id,'249851')
})
test('the stored record: 100 spaces, 205 doors, 21 with both rooms',()=>{
  assert.equal(graph.nodes.length,100)
  assert.equal(new Set([...graph.edges,...graph.unresolved].map(d=>d.id)).size,205)
  assert.equal(graph.unresolved.filter(d=>d.reason==='one-sided').length,31)
  assert.equal(graph.unresolved.filter(d=>d.reason==='no-boundary').length,153)
  assert.deepEqual(findRoute(graph.edges,'276464','278104').map(e=>e.widthMm),[930,930,930,680])
  assert.equal(findRoute(graph.edges,'284324','283028'),null)
  assert.throws(()=>extractGraph('ISO-10303-21;'),/Unexpected units/)
})
// The original file has 47 MB and is not part of this repository:
// MODEL=model.ifc node --test door-check.test.js
test('the original file gives the same record',{skip:!process.env.MODEL&&'set MODEL to the original file'},()=>{
  const text=readFileSync(process.env.MODEL,'utf8'),{nodes,edges:links,unresolved}=graph
  assert.deepEqual(extractGraph(text),{nodes,edges:links,unresolved})
  assert.deepEqual(extractWing(text),edges)
})

test('recorded detours must meet the lower bound and preserve the destination',()=>{
  const {widthOption}=require('./door-check')
  const graph=[{a:'A',b:'B',width:680},{a:'A',b:'C',width:910},{a:'C',b:'B',width:930}]
  const result=widthOption(graph,'A','B',900,5)
  assert.equal(result.room,'B')
  assert.equal(result.trip.worst.low,0)
  assert.equal(result.trip.path.length,2)
  assert.equal(widthOption(graph,'A','B',900.1,5),null)
  assert.equal(widthOption(edges,'3.00','3.01',900,0,'3.06').room,'3.06')
})
