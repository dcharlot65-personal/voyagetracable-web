import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'

export async function checkPlay(browser,base) {
  const feed=JSON.parse(await readFile('public/play/catalog.json','utf8'))
  const entries=feed.games
  const response=await fetch(base+'/play/catalog.json')
  assert.equal(response.status,200)
  assert.deepEqual(await response.json(),feed)
  assert.equal(feed.inspiredMile.length,4)
  assert.equal(new Set(entries.map(g=>g.id)).size,9)
  const errors=[]
  for(const width of [1440,390]){
    const p=await browser.newPage({viewport:{width,height:900},hasTouch:width===390})
    p.setDefaultTimeout(9000)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(/Tamper Guard/.test(m.text()))errors.push(m.text().slice(0,155))})
    for(const g of feed.originals){
      const src=await fetch(base+new URL(g.source).pathname)
      assert.equal(src.status,200)
      assert.equal(createHash('sha256').update(new Uint8Array(await src.arrayBuffer())).digest('hex'),g.source_sha256)
      const r=await p.goto(base+new URL(g.launch).pathname,{waitUntil:'load'})
      assert.equal(r.status(),200)
      if(g.id==='sunwake'){
        assert.equal(await p.locator('#game-title').innerText(),'Sunwake')
        await p.click('#play')
        await p.waitForTimeout(400)
        assert.notEqual(await p.locator('#result').innerText(),'Ready')
      }else{
        for(const control of ['#chip0','#chip1','#link0']) await p.click(control)
        assert.match(await p.locator('#status').innerText(),/Solved/)
        await p.click('#reset')
        assert.match(await p.locator('#counter').innerText(),/4 moves/i)
      }
      await p.waitForTimeout(3200)
      assert.equal(await p.locator('#tamper-guard-warning').count(),0)
      console.log(g.id,'source and player passed',width)
    }
    await p.close()
  }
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
    assert.equal(await p.locator('.intro .launch').getAttribute('href'),entries[0].launch)
    assert.deepEqual(await p.locator('#mile a:not(.credit)').evaluateAll(as=>as.map(a=>a.href)),feed.inspiredMile.map(g=>g.launch))
    assert.equal(await p.locator('a[href*="games.askdavidc.ai"]').count(),0)
    assert.equal(await p.locator('#places a[href="https://playdimension.ai/forge"]').count(),1)
    if(width===1440||width===390){
      await p.locator('#originals').screenshot({path:'originals-'+width+'.jpg',quality:92})
      await p.locator('#mile').scrollIntoViewIfNeeded()
      await p.locator('#mile img').evaluate(i=>i.decode())
      await p.locator('#mile').screenshot({path:'mile-'+width+'.jpg',quality:90})
      await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
      await p.waitForTimeout(400)
    }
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
        assert.equal(await p.locator('#collection article:visible').count(),entries.filter(g=>view==='All'||g.mood===view).length)
      }
      await p.locator('[data-id=rhythm] .save').click()
      await p.click('[data-filter=Saved]')
      assert.equal(await p.locator('#collection article:visible').count(),1)
      await p.reload()
      await p.waitForSelector('#filters:visible')
      assert.equal(await p.locator('#collection article:visible').count(),1)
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
