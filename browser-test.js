const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')

async function verify(){
  const browser=await chromium.launch({channel:'chrome'})
  try {
    for(const width of [390,1440,320,768]){
      const mobile=width<740
      const page=await browser.newPage({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile})
      const errors=[]
      page.on('pageerror',err=>errors.push(err.message))
      await page.goto(pathToFileURL('index.html').href)
      const press=selector=>mobile?page.tap(selector):page.click(selector)
      const capture=async name=>{
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        if(process.env.CAPTURE && [390,1440].includes(width))
          await page.screenshot({path:'.qa/'+width+name+'.png',fullPage:true})
      }
      await press('#fleet summary')
      const fleet=()=>page.locator('#robots output').allInnerTexts()
      const originalFleet=await fleet()
      assert.match(originalFleet[0],/Backup · Studio → Lobby → Lounge → Atrium → Lab/)
      assert.match(originalFleet[1],/Detour [+]2/)
      assert.match(originalFleet[2],/20 mm/)
      const closeDoor=choice=>page.locator('#robots select').first().selectOption(choice)
      const routingStatus=()=>page.locator('#robots [role=status]').first().innerText()
      await closeDoor('0')
      assert.match(await routingStatus(),/Reroute .*Lobby → Lounge → Atrium → Lab/)
      await closeDoor('')
      assert.equal(await routingStatus(),'')
      await page.selectOption('#obstacle','Lounge')
      await closeDoor('1')
      assert.match(await routingStatus(),/No route within robot limits/)
      assert.match((await fleet())[0],/No door-disjoint route/)
      assert.match((await fleet())[1],/No route/)
      await page.selectOption('#obstacle','Off')
      assert.deepEqual(await fleet(),originalFleet)
      await press('#fleet summary')
      await press('#admin')
      const prior=await page.innerHTML('#map')
      assert.match(await page.innerText('#change'),/1 fault/)
      await capture('before')
      await press('#fix')
      assert.match(await page.innerText('#change'),/0 faults/)
      assert.match(await page.innerText('#impact'),/After · 2 crossings/)
      assert.notEqual(await page.innerHTML('#map'),prior)
      await capture('after')
      await press('#fix')
      assert.equal(await page.innerHTML('#map'),prior)
      await press('#visitor')
      assert.match(await page.innerText('#accessible'),/4 crossings/)
      assert.match(await page.innerText('#standard'),/2 crossings/)
      const stepFreeMap=await page.innerHTML('#map')
      await capture('visitor')
      await press('#standard')
      assert.match(await page.innerText('#result'),/^2 crossings/)
      assert.notEqual(await page.innerHTML('#map'),stepFreeMap)
      await page.selectOption('#obstacle','Lounge')
      await press('#accessible')
      assert.match(await page.innerText('#result'),/^No route/)
      assert.equal(await page.locator('polyline').count(),0)
      await page.selectOption('#obstacle','Off')
      assert.equal(await page.innerHTML('#map'),stepFreeMap)
      await press('#inspector')
      for(const [id,flat,all,note] of [
        ['ok',4,2,''],['cut',null,null,'disconnected'],['repeat',4,2,'Duplicate door'],
        ['step',null,2,'requires steps'],['offset',4,4,'Off shared wall']
      ]){
        await press('#'+id)
        for(const [checked,count] of [[true,flat],[false,all]]){
          if(await page.isChecked('#flat')!==checked) await press('#flat')
          const result=await page.innerText('#result')
          assert(result.includes(count===null?'No route':count+' crossings'),result)
          if(checked) assert(result.includes(note),result)
          assert.equal(await page.locator('polyline').count(),Number(count!==null))
          assert.equal(await page.getAttribute('#'+id,'aria-pressed'),'true')
          assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        }
      }
      for(const [id,reason] of [['names','Duplicate room name'],['overlap','overlap'],['coords','Invalid room rectangle']]){
        await press('#'+id)
        assert((await page.innerText('#invalid')).includes(reason))
        assert(await page.isVisible('#invalid'))
        assert.equal(await page.locator('#map *').count(),0)
        assert.match(await page.innerText('#result'),/^Routing paused/)
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        await press('#ok')
        assert(await page.isHidden('#invalid'))
        assert.equal(await page.locator('polyline').count(),1)
      }
      await press("#swap")
      assert.equal(await page.inputValue("#src"),"Lab")
      assert.equal(await page.inputValue("#dst"),"Studio")
      await press("#swap")
      await press("#ok")
      await page.selectOption("#dst","Gallery")
      assert.match(await page.innerText("#result"),/^1 crossing\b/)
      await page.selectOption("#dst","Lab")
      // Probe 1 mm over the door limit without changing the shipped presets.
      await page.evaluate(()=>document.querySelector('#widthLimit').add(new Option('851','851')))
      for(const [min,max,count] of [['850','8',2],['851','8',4],['900','8',4],['850','6',4],['1000','4',4],['1050','8',null],['850','3',null]]){
        await page.selectOption('#widthLimit',min)
        await page.selectOption('#slopeLimit',max)
        const result=await page.innerText('#result')
        assert(result.startsWith(count?count+' crossings':'No route with these filters'),result)
        assert.equal(await page.locator('.excluded').count(),count===2?0:count===4?1:6)
        assert.equal(await page.locator('polyline').count(),Number(Boolean(count)))
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        if(min==='851'||(min==='850'&&max==='8')){
          const names=min==='850'?['Studio','Gallery','Lab']:['Studio','Lobby','Lounge','Atrium','Lab']
          const geometry=await page.locator('#map').evaluate((svg,rooms)=>{
            const labels=[...svg.querySelectorAll('text')]
            const centers=rooms.map(name=>{
              const label=labels.find(t=>t.textContent===name)
              const box=label.previousElementSibling.getBBox()
              const text=label.getBBox()
              if(text.x<box.x||text.y<box.y||text.x+text.width>box.x+box.width||
                 text.y+text.height>box.y+box.height) throw Error(name+' label outside room')
              return [box.x+box.width/2,box.y+box.height/2]
            })
            const points=Array.from(svg.querySelector('polyline').points,p=>[p.x,p.y])
            return {centers,points}
          },names)
          assert.deepEqual(geometry.points.filter((_,i)=>i%2===0),geometry.centers)
          assert.deepEqual(geometry.points.filter((_,i)=>i%2===1),min==='850'
            ?[[380,95],[470,170]]:[[200,95],[110,170],[200,245],[380,245]])
        }
        if(process.env.CAPTURE && min==='900') await page.screenshot({path:'.qa/'+width+'.png',fullPage:true})
      }
      await page.locator('#widthLimit option[value="851"]').evaluate(option=>option.remove())
      await page.selectOption('#widthLimit','850')
      await page.selectOption('#slopeLimit','8')
      for(const [turn,box,expected] of [['1300','Off','2 crossings'],['1500','Off','4 crossings'],['1500','Lounge','No route'],['1300','Lounge','2 crossings']]){
        await page.selectOption('#turn',turn)
        await page.selectOption('#obstacle',box)
        const result=await page.innerText('#result')
        assert(result.startsWith(expected),result)
        assert.equal(await page.locator('.turn').count(),Number(turn==='1500'))
        assert.equal(await page.locator('.obstacle').count(),Number(box==='Lounge'))
        assert.equal(await page.locator('polyline').count(),Number(expected!=='No route'))
        if(turn==='1500') assert(result.includes('Gallery turn'))
        if(box==='Lounge') assert(result.includes('Lounge obstacle'))
        if(expected==='4 crossings') assert(result.includes('Detour'))
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        if(process.env.CAPTURE && turn==='1500')
          await page.screenshot({path:'.qa/'+width+box+'.png',fullPage:true})
      }
      await page.selectOption('#widthLimit','900')
      assert.match(await page.innerText('#result'),/^No route/)
      assert.match(await page.innerText('.bottleneck'),/Studio – Gallery door .*50 mm short/)
      const snapshot=()=>page.evaluate(()=>({
        inputs:Array.from(document.querySelectorAll('select,#flat'),e=>[e.value,e.checked]),
        result:document.querySelector('#result').innerHTML,
        map:document.querySelector('#map').innerHTML
      }))
      const before=await snapshot()
      for(const trial of [849,850,851,900]){
        await page.fill('#trial',String(trial))
        const cards=await page.locator('#comparison output').allInnerTexts()
        assert.match(cards[0],/900 mm[\s\S]*No route[\s\S]*50 mm/)
        assert(cards[1].includes(trial<=850?'Pass · 2 crossings':'Peak gap · '+(trial-850)+' mm'))
        assert.equal(cards[1].includes('Studio – Gallery door'),trial>850)
        assert.deepEqual(await snapshot(),before)
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      }
      await page.fill('#trial','0')
      assert.match(await page.innerText('#comparison'),/positive/)
      await page.fill('#trial','850')
      await page.selectOption('#turn','1500')
      const turnOnly=await page.innerText('#comparison output:last-child')
      assert.match(turnOnly,/No route[\s\S]*Gallery turn diameter · 200 mm short/)
      assert.doesNotMatch(turnOnly,/door/)
      await page.fill('#trial','851')
      const combined=await page.innerText('#comparison output:last-child')
      assert.match(combined,/Studio – Gallery door .*1 mm short/)
      assert.match(combined,/Gallery turn diameter · 200 mm short/)
      await page.fill('#trial','850')
      await page.selectOption('#turn','1300')
      await press('#clearTrial')
      assert.equal(await page.inputValue('#trial'),'')
      assert.equal(await page.innerText('#comparison'),'')
      assert.deepEqual(await snapshot(),before)
      await page.selectOption('#turn','1500')
      assert.match(await page.innerText('.bottleneck'),/Gallery turn diameter · 200 mm short/)
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      await page.selectOption('#turn','1300')
      await page.selectOption('#widthLimit','850')
      await page.selectOption('#slopeLimit','6')
      assert.equal(await page.locator('.bottleneck').count(),0)
      assert.match(await page.innerText('#result'),/^No route/)
      await page.selectOption('#src','Lab')
      assert((await page.innerText('#result')).includes('0 crossings'))
      const original=await page.innerText('#result')
      await press('details:not(#fleet) summary')
      for(const shift of ['+0.1','+1','+5','-0.1','-1','-5','0']){
        await page.selectOption('#shift',shift)
        const text=await page.innerText('#wallResult')
        if(Number(shift)>0) assert(text.includes('No route · Gap '+Number(shift)+' mm between West and East at x = 1000'))
        else if(Number(shift)<0) assert(text.includes('Plan rejected')&&text.includes('Width '+Math.abs(shift)+' mm'))
        else assert(text.includes('1 crossing'))
        assert.equal(await page.innerText('#result'),original)
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      }
      assert.deepEqual(errors,[])
      console.log(width,'passed')
      await page.close()
    }
  } finally {await browser.close()}
}
verify().catch(error=>{console.error(error);process.exitCode=1})
