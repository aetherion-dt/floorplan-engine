const assert=require('node:assert/strict')
const {analyze,widthToMm}=require('./engine')
const units=[['mm',1],['cm',10],['m',1000]]
let checks=0
for(const [unit,scale] of units){
  // Rotate a pair of rectangular rooms around the shared door.
  for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]){
    const w=4000/scale,h=3000/scale
    const rooms=[-1,1].map(side=>({
      name:side<0?'A':'B',x:(side*dx*w-(dx?w:h))/2,y:(side*dy*w-(dy?w:h))/2,
      w:dx?w:h,h:dy?w:h
    }))
    const door={x:0,y:0,widthMm:widthToMm(1001/scale,unit)}
    assert.equal(door.widthMm,1001)
    const plan={rooms,doors:[door],mmPerUnit:scale}
    for(const [robotUnit,factor] of units) for(const mm of [1000,1001,1002]){
      const minWidthMm=widthToMm(mm/factor,robotUnit)
      assert.equal(minWidthMm,mm)
      const result=analyze(plan,'A','B',false,{minWidthMm})
      assert.equal(result.edges.length,1)
      assert.equal(result.path?.length,mm<=1001?1:undefined)
      assert.equal(result.bottleneck?.mm,mm<=1001?undefined:1)
      checks++
    }
  }
}
assert.equal(widthToMm(1e-7,'m'),0.0001)
assert(widthToMm(1.000999999,'m')<1001)
assert.throws(()=>widthToMm(1,'unknown'),RangeError)
assert.throws(()=>widthToMm(Infinity,'cm'),RangeError)
assert.throws(()=>widthToMm(Number.MAX_VALUE,'m'),RangeError)
console.log(checks,'width and orientation checks passed')
