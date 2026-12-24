const assert=require('node:assert/strict')
const {analyze}=require('./engine')

function check(change){
  const plan={
    rooms:[{name:'A',x:-10,y:0,w:10,h:10},{name:'B',x:0,y:2,w:5,h:4}],
    doors:[{x:0,y:4}]
  }
  change(plan)
  return analyze(plan,'A','B',false)
}
const shared=check(()=>{})
assert.equal(shared.path.length,1)
assert.equal(shared.edges.length,1)
const corner=check(p=>{p.rooms[1].y=10})
assert.equal(corner.path,undefined)
assert.equal(corner.errors.length,1)
for(const name of ['A',' A '])
  assert.throws(()=>check(p=>{p.rooms[1].name=name}),/Duplicate room name/)
for(const name of [null,42,'  '])
  assert.throws(()=>check(p=>{p.rooms[1].name=name}),/Invalid room name/)
for(const x of [-0.001,-4,-9])
  assert.throws(()=>check(p=>{p.rooms[1].x=x}),/overlap/)
assert.throws(()=>check(p=>{p.rooms[1]={...p.rooms[0],name:'B'}}),/overlap/)
for(const field of ['x','y','w','h']){
  for(const value of [NaN,Infinity,-Infinity,null,undefined,'2'])
    assert.throws(()=>check(p=>{p.rooms[1][field]=value}),/Invalid room rectangle/)
}
for(const field of ['w','h']) for(const value of [0,-1])
  assert.throws(()=>check(p=>{p.rooms[1][field]=value}),/Invalid room rectangle/)
assert.throws(()=>check(p=>{p.rooms[1].x=p.rooms[1].w=Number.MAX_VALUE}),/Invalid room rectangle/)
assert.throws(()=>check(p=>{p.rooms[1].x=1e30}),/Invalid room rectangle/)
assert.throws(()=>check(p=>{p.doors[0].y='4'}),/Invalid door coordinates/)
assert.throws(()=>check(p=>{p.obstacles=[{room:'A',x:NaN,y:2,w:1,h:1}]}),/Invalid obstacle rectangle/)
console.log('Plan validation checks passed')
