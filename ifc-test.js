const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {pathToFileURL}=require('node:url')
function verifyGraph(){
  const {nodes,edges,unresolved}=require('./ifc-graph.json')
  const {extractGraph,extractWing,findRoute}=require('./ifc-record')
  const ids=new Set(nodes.map(n=>n.id))
  assert.equal(ids.size,100)
  assert.equal(nodes.filter(n=>n.code==='1.02').length,2)
  assert.equal(edges.length,21)
  assert.equal(new Set([...edges,...unresolved].map(d=>d.id)).size,205)
  assert.equal(unresolved.filter(d=>d.reason==='one-sided').length,31)
  assert.equal(unresolved.filter(d=>d.reason==='no-boundary').length,153)
  for(const e of edges) assert(ids.has(e.a)&&ids.has(e.b)&&e.a!==e.b)
  assert.deepEqual(findRoute(edges,'276464','278104').map(e=>e.widthMm),[930,930,930,680])
  assert.equal(findRoute(edges,'284324','283028'),null)
  if(process.argv[2]){
    const text=require('node:fs').readFileSync(process.argv[2],'utf8')
    assert.deepEqual(extractGraph(text),{nodes,edges,unresolved})
    const digest=require('node:crypto').createHash('sha256').update(JSON.stringify(extractWing(text))).digest('hex')
    assert.equal(digest,'f0e6aca7c0b4b9578ca55b06c370fb3291e394e7c116932877ae87802568ebe1')
  }
}
async function verifyRouteMatrix(page){
  // Independent traversal of confirmed STEP IDs, without the demo route finder.
  const {nodes,edges}=require('./ifc-graph.json')
  const codes=new Map(nodes.map(n=>[n.id,n.code]))
  const adjacency=new Map()
  for(const {a,b,id,widthMm} of edges){
    if(![a,b].every(n=>codes.get(n).startsWith('3.'))) continue
    for(const [u,v] of [[a,b],[b,a]]){
      if(!adjacency.has(u)) adjacency.set(u,[])
      adjacency.get(u).push({to:v,id,widthMm})
    }
  }
  assert.equal(adjacency.size,8)
  const cases=[]
  function visit(start,room,seen,doors){
    if(doors.length){
      const minimum=Math.min(...doors.map(d=>d.widthMm))
      for(const delta of [-10,-9.9,0,0.1,10,10.1]){
        const required=minimum+delta
        const state=delta<=-10?'pass':delta<=10?'review':'fail'
        const first=doors.findIndex(d=>d.widthMm<required)
        cases.push({from:codes.get(start),to:codes.get(room),required,
          expected:{state,ids:doors.map(d=>d.id),stop:first<0?null:doors[first].id,
            checked:first<0?doors.length:first+1,pass:first<0}})
      }
    }
    for(const edge of adjacency.get(room)){
      if(!seen.has(edge.to)) visit(start,edge.to,new Set([...seen,edge.to]),[...doors,edge])
    }
  }
  for(const start of adjacency.keys()) visit(start,start,new Set([start]),[])
  assert.equal(cases.length,336)
  const actual=await page.evaluate(rows=>{
    const field=id=>document.getElementById(id)
    field('error').value='5'
    return rows.map(({from,to,required})=>{
      field('start').value=from
      field('end').value=to
      field('width').value=String(required)
      field('play').click()
      const result=field('result').textContent
      return {state:field('range').className,
        ids:Array.from(document.querySelectorAll('#trace li'),li=>li.textContent.match(/#([0-9]+)/)[1]),
        stop:result.match(/Door #([0-9]+)/)?.[1]??null,
        checked:document.querySelectorAll('#trace .checked').length,
        pass:result.startsWith('All design widths meet')}
    })
  },cases)
  cases.forEach(({expected,from,to,required},i)=>
    assert.deepEqual(actual[i],expected,from+' → '+to+' at '+required+' mm'))
  console.log('56 directed routes × 6 width thresholds passed')
}

async function verify(){
  verifyGraph()
  const browser=await chromium.launch({channel:'chrome'})
  try{
    for(const width of [390,820,1440]){
      const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'})
      await page.goto(pathToFileURL('ifc.html').href)
      await page.waitForSelector('#refresh:enabled')
      assert.match(await page.innerText('#source'),/Checksum matched/)
      await page.click('#ble summary')
      const transitions=page.locator('#observations button')
      assert.equal(await transitions.count(),4)
      assert.match(await transitions.nth(0).innerText(),/No modeled conflict/)
      assert.match(await transitions.nth(1).innerText(),/Unobserved via 3.03/)
      assert.match(await transitions.nth(2).innerText(),/Width conflict #249851 .*170 mm/)
      assert.match(await transitions.nth(3).innerText(),/Rapid return/)
      await transitions.nth(2).click()
      assert.equal(await page.inputValue('#start'),'3.00')
      assert.equal(await page.locator('#trace li').count(),1)
      await page.fill('#width','680')
      assert.match(await transitions.nth(2).innerText(),/No modeled conflict/)
      await page.selectOption('#error','1')
      assert.match(await transitions.nth(2).innerText(),/Width uncertain/)
      assert.match(await transitions.nth(3).innerText(),/Rapid return/)
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await page.click('#ble summary')
      await page.selectOption('#error','0')
      await page.selectOption('#start','3.06')
      await page.click('#pin')
      await page.selectOption('#error','5')
      assert.match(await page.innerText('#delta'),/Meets across range → Sensitive/)
      await page.selectOption('#unit','m')
      await page.fill('#width','0.6901')
      assert.match(await page.innerText('#delta'),/0 → -20.1 mm/)
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await page.fill('#width','')
      assert.equal(await page.textContent('#delta'),'')
      await page.click('#pin')
      assert.equal(await page.inputValue('#width'),'0.68')
      assert.equal(await page.inputValue('#error'),'0')
      await page.click('#pin')
      await page.selectOption('#end','3.00')
      assert.equal(await page.textContent('#delta'),'')
      assert.match(await page.innerText('#pin'),/^Pin current/)
      await page.selectOption('#end','3.01')
      await page.selectOption('#unit','mm')
      await page.fill('#width','850')
      const text=()=>page.innerText('#result')
      assert.equal(await page.locator('li').count(),4)
      await page.click('#compare summary')
      assert.equal(await page.locator('#targets .pass').count(),6)
      assert.equal(await page.locator('#targets .fail').count(),1)
      const priority=()=>page.innerText('#priority')
      assert.match(await priority(),/No destinations/)
      const impact=()=>page.innerText('#impact')
      assert.match(await impact(),/#249851 .*170 mm .*6 to 7.*3.01/)
      await page.selectOption('#start','3.01')
      assert.match(await impact(),/170 mm .*0 to 7/)
      await page.fill('#width','680')
      assert.match(await impact(),/No widening/)
      await page.selectOption('#error','5')
      assert.match(await impact(),/10 mm .*0 to 7/)
      assert.match(await priority(),/#249851 .*7 destinations/)
      await page.selectOption('#start','3.06')
      await page.fill('#width','930')
      assert.equal(await page.locator('#targets .review').count(),6)
      assert.match(await impact(),/#244066 .*10 mm .*0 to 1.*3.05/)
      assert.match(await impact(),/6 destinations require/)
      assert.match(await priority(),/#244066 .*6 destinations/)
      assert.doesNotMatch(await priority(),/3[.]01/)
      await page.selectOption('#start','3.05')
      assert.match(await priority(),/#249633 .*2 destinations/)
      await page.fill('#width','940.1')
      assert.match(await priority(),/No destinations/)
      await page.fill('#width','930')
      await page.selectOption('#start','3.00')
      const ranked=await page.locator('#impact p').allTextContents()
      assert.equal(ranked.length,2)
      assert.match(ranked[0],/#294002 .*10 mm/)
      assert.match(ranked[1],/#249851 .*260 mm/)
      await page.selectOption('#start','3.06')
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await page.click('[data-room="3.00"]')
      assert.equal(await page.inputValue('#end'),'3.00')
      assert.equal(await page.inputValue('#width'),'930')
      assert.equal(await page.inputValue('#error'),'5')
      assert.equal(await page.locator('#trace li').count(),3)
      assert(await page.isHidden('#targets'))
      assert(await page.evaluate(()=>document.activeElement.id==='range'))
      await page.selectOption('#start','3.01')
      assert.equal(await page.locator('#targets .fail').count(),7)
      await page.selectOption('#start','3.06')
      await page.selectOption('#end','3.01')
      await page.selectOption('#error','0')
      await page.fill('#width','850')
      await page.click('#next')
      assert.match(await text(),/80 mm margin/)
      for(const [mm,reason] of [[680,'All design'],[681,'1 mm short'],[850,'170 mm short'],[931,'244066']]){
        await page.fill('#width',String(mm))
        await page.click('#play')
        assert((await text()).includes(reason))
      }
      await page.fill('#width','680')
      await page.selectOption('#error','0.1')
      for(const [unit,value] of [['cm','68'],['m','0.68'],['mm','680']]){
        await page.selectOption('#unit',unit)
        assert.equal(await page.inputValue('#width'),value)
        await page.click('#play')
        assert.match(await text(),/All design/)
        assert.match(await page.innerText('#range'),/Sensitive.*#249851[\s\S]*-0.2 to 0.2 mm/)
      }
      await page.selectOption('#error','5')
      for(const [mm,expected] of [[670,'Meets'],[670.1,'Sensitive'],[690,'Sensitive'],[690.1,'Short throughout']]){
        await page.fill('#width',String(mm))
        assert((await page.innerText('#range')).startsWith(expected))
      }
      await page.fill('#width','931')
      await page.click('#play')
      assert.match(await text(),/244066/)
      assert.match(await page.innerText('#summary'),/1 narrowest · #249851 · First at risk #244066/)
      assert.equal(await page.locator('.margin.review').count(),3)
      assert.equal(await page.locator('.margin.fail').count(),1)
      await page.selectOption('#end','3.00')
      assert.match(await page.innerText('#summary'),/3 narrowest · #244066, #249633, #294002/)
      for(const [mm,state] of [[920,'pass'],[920.1,'review'],[940,'review'],[940.1,'fail']]){
        await page.fill('#width',String(mm))
        assert.equal(await page.locator('.margin.'+state).count(),3)
      }
      await page.selectOption('#end','3.01')
      await page.fill('#width','680.01')
      assert.equal(await page.innerText('#summary'),'')
      assert.equal(await page.locator('.margin').count(),0)
      assert(await page.isHidden('#range'))
      assert.equal(await page.locator('#targets button').count(),0)
      assert.equal(await page.textContent('#impact'),'')
      assert.equal(await page.textContent('#priority'),'')
      assert(await page.isDisabled('#play'))
      await page.selectOption('#unit','m')
      await page.fill('#width','0.6801')
      await page.selectOption('#error','0')
      await page.click('#play')
      assert.match(await text(),/0.1 mm short/)
      await page.selectOption('#unit','mm')
      assert.equal(await page.inputValue('#width'),'680.1')
      if(width===390&&process.env.PUBLIC_IFC){
        await page.click('#refresh')
        await page.waitForSelector('#refresh:enabled',{timeout:35000})
        console.log(await page.innerText('#source'))
        assert.match(await page.innerText('#source'),/verified/)
      }
      const active=await page.innerText('#source')
      const priorResult=await text()
      const replies=[{status:503,body:'offline'},{status:200,body:'partial'}]
      await page.route('https://**/*',route=>replies.length?route.fulfill(replies.shift()):route.abort())
      for(const expected of [/HTTP 503/,/IFC checksum mismatch/,/Download failed/]){
        await page.click('#refresh')
        await page.waitForSelector('#refresh:enabled')
        assert.match(await page.innerText('#diagnostic'),expected)
        assert.equal(await page.innerText('#source'),active)
        assert.equal(await text(),priorResult)
      }
      await page.selectOption('#end','3.06')
      assert.match(await text(),/Same room/)
      await page.selectOption('#end','3.00')
      await page.fill('#width','930')
      await page.emulateMedia({reducedMotion:'no-preference'})
      await page.click('#play')
      await page.waitForFunction(()=>document.querySelector('#result').textContent.includes('All design'))
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await page.emulateMedia({reducedMotion:'reduce'})
      await verifyRouteMatrix(page)
      // Intercept all fixture requests locally. Never modify the stored file.
      await page.route('http://localhost/**',route=>{
        const file=new URL(route.request().url()).pathname.slice(1)
        if(!['ifc.html','engine.js','ifc-record.js','ifc-snapshot.js','ifc-ui.js'].includes(file)) return route.abort()
        let body=require('node:fs').readFileSync(file,'utf8')
        if(file==='ifc-snapshot.js') body=body.replace('930','931')
        return route.fulfill({body,contentType:file.endsWith('.js')?'text/javascript':'text/html'})
      })
      await page.goto('http://localhost/ifc.html')
      await page.waitForSelector('#refresh:enabled')
      assert.match(await page.innerText('#source'),/unverifiable/)
      await page.fill('#width','680')
      await page.click('#refresh')
      await page.waitForSelector('#refresh:enabled')
      assert.match(await text(),/Checks paused/)
      assert.match(await page.innerText('#diagnostic'),/Download failed.*Stored checksum mismatch/)
      assert.equal(await page.locator('#trace li').count(),0)
      for(const id of ['play','next']) assert(await page.isDisabled('#'+id))
      for(const id of ['compare','range','ble']) assert(await page.isHidden('#'+id))
      console.log(width,'passed')
      await page.close()
    }
  }finally{await browser.close()}
}
verify().catch(e=>{console.error(e);process.exitCode=1})
