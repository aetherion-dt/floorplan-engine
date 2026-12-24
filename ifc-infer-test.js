const assert=require('node:assert/strict')
const base=require('./ifc-graph.json')
const graph=require('./ifc-augmented.json')
const proof=require('./ifc-evidence.json')
assert.deepEqual(graph.edges,base.edges)
assert.deepEqual(graph.nodes,base.nodes)
assert.deepEqual(proof.source,base.source)
const all=[...graph.edges,...graph.inferred,...graph.unresolved]
assert.equal(all.length,205)
assert.equal(new Set(all.map(d=>d.id)).size,205)
assert.deepEqual(proof.counts,{match:19,abstain:2,inferred:50,unresolved:134})
const ids=new Set(base.nodes.map(n=>n.id))
const pairs=new Set()
for(const edge of [...graph.edges,...graph.inferred]){
  const evidence=proof.doors.find(d=>d.id===edge.id)
  assert(ids.has(edge.a)&&ids.has(edge.b)&&edge.a!==edge.b)
  pairs.add([edge.a,edge.b].sort().join('/'))
  if(edge.status==='inferred'){
    const old=base.unresolved.find(d=>d.id===edge.id)
    assert.equal(old.widthMm,edge.widthMm)
    assert.equal(evidence.status,'inferred')
    assert(old.rooms.every(r=>r===edge.a||r===edge.b))
  }else if(evidence.status==='abstain') continue
  else assert.equal(evidence.status,'match')
  const floor=evidence.floorCheck
  assert.deepEqual(floor.ids,[edge.id,...evidence.pair])
  const level=floor.storeys[0][0]
  assert(level&&proof.storeyFrames[level])
  assert.deepEqual(floor.storeys,[[level],[level],[level]])
  assert.deepEqual(floor.frames,Array(3).fill(proof.storeyFrames[level]))
  assert(floor.localZmm.length===3&&floor.localZmm.every(z=>Math.abs(z-floor.localZmm[0])<=150))
  assert.deepEqual(new Set(evidence.pair),new Set([edge.a,edge.b]))
  assert.equal(evidence.hits.length,2)
  evidence.hits.forEach((side,i)=>{
    const room=evidence.pair[i]
    assert.deepEqual(side[0],[room])
    assert.deepEqual(side[3],[room])
    assert.equal(side.length,6)
    for(const start of [0,3]) assert(side.slice(start+1,start+3).some(h=>h.length===1))
    assert(side.every(h=>!h.length||(h.length===1&&h[0]===room)))
  })
}
assert.equal(pairs.size,71)
console.log('71 unique pairs, 21 confirmed, 50 inferred, 134 unresolved')
