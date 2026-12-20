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
      await press("#swap")
      assert.equal(await page.inputValue("#src"),"Lab")
      assert.equal(await page.inputValue("#dst"),"Studio")
      await press("#swap")
      await press("#ok")
      await page.selectOption("#dst","Gallery")
      assert.match(await page.innerText("#result"),/^1 crossing\b/)
      await page.selectOption("#dst","Lab")
      await page.selectOption('#src','Lab')
      assert((await page.innerText('#result')).includes('0 crossings'))
      assert.deepEqual(errors,[])
      console.log(width,'passed')
      await page.close()
    }
  } finally {await browser.close()}
}
verify().catch(error=>{console.error(error);process.exitCode=1})
