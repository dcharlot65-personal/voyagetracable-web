import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

export async function checkPlay(browser,base) {
  const entries=JSON.parse(await readFile('src/data/plays.json','utf8'))
  assert.equal(new Set(entries.map(g=>g.id)).size,9)
  const errors=[]
  for(const width of [1440,390,768,320,1024]){
    const reduce=width===768
    const p=await browser.newPage({viewport:{width,height:width===1440?900:840},reducedMotion:reduce?'reduce':'no-preference',hasTouch:width<1000})
    p.setDefaultTimeout(12000)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(/Tamper Guard/.test(m.text())||m.type()==='error')errors.push(m.text().slice(0,155))})
    p.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400)errors.push(r.url())})
    const r=await p.goto(base+'/play/',{waitUntil:'load'})
    assert.equal(r.status(),200)
    await p.waitForSelector('#filters:visible')
    await p.evaluate(async()=>{
      await document.fonts.ready
      await Promise.all([...document.querySelectorAll('.shot img,.horizon')].map(i=>{i.loading='eager';return i.decode()}))
    })
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    assert.equal(await p.locator('.launch').getAttribute('href'),entries[0].launch)
    assert.equal(await p.locator('#collection article:visible').count(),9)
    for(const game of entries){
      const item=p.locator('[data-id="'+game.id+'"]')
      assert.equal(await item.locator('.game').getAttribute('href'),game.launch)
      assert.equal(await item.locator('.game').getAttribute('aria-label'),'Play '+game.title+' on '+game.host)
      if(game.author)assert.equal(await item.locator('.author').textContent(),'By '+game.author)
      if(game.listing)assert.equal(await item.locator('.via').getAttribute('href'),game.listing)
    }
    const frame=()=>p.locator('#swifts').evaluate(c=>c.toDataURL())
    const before=await frame()
    await p.waitForTimeout(240)
    assert.equal(before!==await frame(),!reduce)
    if(width===1440||width===390)await p.screenshot({path:'play-'+width+'.jpg',quality:92})
    if(!reduce)await p.click('#pause')
    const still=await frame()
    await p.waitForTimeout(190)
    assert.equal(still,await frame())
    await p.click('#pause')
    await p.waitForTimeout(200)
    assert.notEqual(still,await frame())
    await p.click('.jump')
    await p.waitForFunction(()=>scrollY>280)
    await p.waitForTimeout(1300)
    if(width===1440||width===390)await p.screenshot({path:'shelf-'+width+'.jpg',quality:92})
    if(width===1440||width===390){
      for(const view of ['Explore','Timing','Puzzles','All']){
        await p.click('[data-filter="'+view+'"]')
        assert.equal(await p.locator('article:visible').count(),entries.filter(g=>view==='All'||g.mood===view).length)
      }
      await p.locator('[data-id=rhythm] .save').click()
      await p.click('[data-filter=Saved]')
      assert.equal(await p.locator('article:visible').count(),1)
      await p.reload()
      await p.waitForSelector('#filters:visible')
      assert.equal(await p.locator('article:visible').count(),1)
      await p.locator('[data-id=rhythm] .save').click()
      assert(await p.locator('#empty').isVisible())
      await p.keyboard.press('Enter')
      assert.equal(await p.locator('[data-filter=Saved]').getAttribute('aria-pressed'),'true')
    }
    assert.equal(await p.locator('#tamper-guard-warning').count(),0)
    console.log('Play passed',width)
    await p.close()
  }
  assert.deepEqual(errors,[])
}
