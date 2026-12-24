const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
async function test(){
  const browser=await chromium.launch({channel:'chrome'})
  try{
    for(const width of [390,820,1440]){
      const context=await browser.newContext({viewport:{width,height:900},isMobile:width<1000,hasTouch:width<1000})
      for(const role of ['desk','field','owner','staff','guest']){
        const p=await context.newPage()
        const errors=[]
        p.on('pageerror',e=>errors.push(e.message))
        await p.goto(pathToFileURL('index.html').href+'?role='+role)
        const press=id=>width<1000?p.tap(id):p.click(id)
        assert.equal(await p.getAttribute('body','data-role'),role)
        if(role==='owner'||role==='guest'){
          assert.equal(await p.locator('button,input,select,summary').count(),0)
          if(role==='owner') assert.match(await p.innerText('main'),/Open issue/)
          else{
            assert.deepEqual(await p.locator('li').allTextContents(),['Lobby','Lounge','Atrium','Lab'])
            assert.doesNotMatch(await p.innerText('body'),/D02|fault|admin|inspector|round/i)
          }
        }
        if(role==='desk'||role==='owner') assert.deepEqual(await p.locator('.bars strong').allTextContents(),['3','2','2','1'])
        if(role==='desk'||role==='field'){
          const initial=await p.innerHTML('#map')
          await press('#fix')
          assert.match(await p.innerText('#impact'),/After · 2/)
          await press(role==='field'?'#cancel':'#fix')
          assert.equal(await p.innerHTML('#map'),initial)
          if(role==='field') assert.match(await p.innerText('#change'),/cancelled/)
        }
        if(role==='staff'){
          await press('#swap')
          await press('#standard')
          await press('#saved')
          await p.reload()
          assert.equal(await p.inputValue('#src'),'Lab')
          assert.equal(await p.getAttribute('#standard','aria-pressed'),'true')
        }
        assert.deepEqual(errors,[])
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
        if(process.env.CAPTURE) await p.screenshot({path:'.qa/'+role+width+'.png',fullPage:true})
        await p.close()
      }
      await context.close()
      console.log(width,'role checks passed')
    }
  }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
