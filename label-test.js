const assert=require('node:assert/strict')
const {roomLabelPoint}=require('./engine')
const ring=coords=>coords.map(([x,y])=>({x,y}))
const u=(w,t)=>ring([[0,0],[w,0],[w,6],[w-t,6],[w-t,2],[t,2],[t,6],[0,6]])
// Independent membership checks for synthetic outlines, excluding walls.
for(const [w,t] of [[6,2],[8,1]]){
  const cy=(2*w+32*t)/(2*w+8*t)
  assert.equal(cy>2,w===6) // first centroid in notch, second exactly on its wall
  if(w===8) assert.equal(cy,2)
  const outline=u(w,t)
  for(const form of [outline,outline.slice().reverse(),[...outline,outline[0]]]){
    for(const shift of [0,1e9]){
      const input=form.map(p=>({x:p.x+shift,y:p.y-shift}))
      const point=roomLabelPoint(input)
      const x=point.x-shift,y=point.y+shift
      assert(x>0&&x<w&&y>0&&y<6&&(y<2||x<t||x>w-t))
    }
  }
}
// Rotate the notch so it opens to the left.
const rotated=u(6,2).map(({x,y})=>({x:-y,y:x}))
const p=roomLabelPoint(rotated)
assert(p.x<0&&p.x>-6&&p.y>0&&p.y<6&&(p.x>-2||p.y<2||p.y>4))
// A non-axis-aligned notch needs sloped edge intersections. Check in
// local coordinates without assuming the chosen interior anchor is unique.
const angle=37*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
const tilted=u(6,2).map(({x,y})=>({x:100+x*c-y*s,y:200+x*s+y*c}))
const anchor=roomLabelPoint(tilted)
const localX=(anchor.x-100)*c+(anchor.y-200)*s
const localY=(anchor.y-200)*c-(anchor.x-100)*s
assert(localX>0&&localX<6&&localY>0&&localY<6&&(localY<2||localX<2||localX>4))
assert.deepEqual(roomLabelPoint(ring([[0,0],[6,0],[0,3]])),{x:2,y:1})
assert.throws(()=>roomLabelPoint(ring([[0,0],[1,1],[2,2]])),/area/)
assert.throws(()=>roomLabelPoint(ring([[0,0],[1,0],[NaN,2]])),/outline/)
console.log('Interior label checks passed')
