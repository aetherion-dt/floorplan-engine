const assert=require('node:assert/strict')
const {analyze}=require('./engine')

// A second scale checks that only the reported size is converted to mm.
for(const mmPerUnit of [1,10]){
  for(const axis of ['x','y']){
    const cross=axis==='x'?'y':'x'
    for(const delta of [-5,-1,-0.1,0,0.1,1,5]){
      const a={name:'A',x:0,y:0,w:100,h:100}
      const b={...a,name:'B',[axis]:100+delta/mmPerUnit}
      const d={[axis]:100,[cross]:50}
      const plan={rooms:[b,a],doors:[d],mmPerUnit}
      const run=()=>analyze(plan,'A','B',false)
      if(delta<0){
        assert.throws(run,e=>e.message.includes('overlap')&&
          e.message.includes((axis==='x'?'Width ':'height ')+(-delta)+' mm')&&
          e.message.includes(axis+' = '+b[axis]))
      }else if(delta===0){
        assert.equal(run().path.length,1)
      }else{
        const result=run()
        assert.equal(result.edges.length,0)
        assert.equal(result.path,undefined)
        assert.equal(result.isolated[0].name,'B')
        assert.equal(result.errors[0].reason,'Off shared wall')
        assert.equal(result.errors[0].gap,'Gap '+delta+' mm between A and B at '+axis+' = 100 to '+b[axis]+', '+cross+' = 50')
        delete plan.mmPerUnit
        assert.match(run().errors[0].gap,/ units between/)
      }
      assert.equal(b[axis],100+delta/mmPerUnit)
    }
  }
}
console.log('Shared wall offset checks passed')
