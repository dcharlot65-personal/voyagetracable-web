import {checkPlay} from './play.mjs'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname,resolve} from 'node:path'
import {chromium} from 'playwright'
import {existsSync} from 'node:fs'
const worlds=JSON.parse(await readFile('src/data/worlds.json','utf8'))
assert.equal(worlds.length,38)
assert.equal(new Set(worlds.map(row=>row[3])).size,38)
const featured=['invisible-network','comedy','agntic','playdimension','manna','reader','journal']
let base=process.env.PUBLIC_URL
let server
if(!base){
 const root=resolve('dist')
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  let f=resolve(root,'.'+path)
  if(!f.startsWith(root+'/')&&f!==root){res.writeHead(404);res.end();return}
  if(!extname(f))f+='/index.html'
  try{
   const bytes=await readFile(f)
   res.setHeader('Content-Type',({'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.css':'text/css','.woff2':'font/woff2'})[extname(f)]||'application/octet-stream')
   res.end(bytes)
  }catch{res.writeHead(404);res.end()}
 })
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 base='http://127.0.0.1:'+server.address().port
}
const shell=process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||(existsSync(shell)?shell:undefined)})
try{
 await checkPlay(browser,base)
 const errors=[]
 for(const width of [1440,390,768,1024,320]){
  const height=width===1440?900:width===768?1024:width===320?600:844
  const p=await browser.newPage({viewport:{width,height},reducedMotion:width===768?'reduce':'no-preference',hasTouch:width<1000})
  p.setDefaultTimeout(10000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(/Tamper Guard/.test(m.text())||m.type()==='error')errors.push(m.text().slice(0,175))})
  p.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400)errors.push(r.status()+' '+r.url().slice(0,120))})
  await p.goto(base+'/',{waitUntil:'load'})
  await p.waitForSelector('#motion:visible')
  await p.evaluate(()=>document.fonts.ready)
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.querySelector('#nightfall').naturalWidth>1200))
  assert.equal(await p.locator('#hero a:not(.down)').count(),0)
  assert.deepEqual(await p.locator('.doors a').evaluateAll(as=>as.map(a=>a.hostname)),['inspiredmile.com','steam.voyagetracable.com','mateosgoes.com'])
  for (const href of ['https://publishos.ai/','https://library.publishos.ai/','https://create.publishos.ai/dashboard']) {
    assert.equal(await p.locator('footer a[href="'+href+'"]').count(),1,href)
  }
  assert.equal(await p.locator('#mobile-menu a[href="#dossier-publishos"]').count(),1)
  assert.equal(await p.locator('#ventures > :first-child h2 a[href="https://publishos.ai/"]').count(),1)
  assert.equal(await p.locator('#discover a[href="/play/"]').count(),1)
  assert.equal(await p.locator('a[href*="games.askdavidc.ai"]').count(),0)
  assert.equal(await p.locator('#dossier-voyage-play').getAttribute('href'),'https://voyagetracable.com/play/')
  assert.equal(await p.locator('#dossier-voxelcamp').getAttribute('href'),'https://voxelcamp.inspiredmile.com/')
  const feature=p.locator('#dossier-publishos')
  assert.match(await feature.locator('p').textContent(),/marketplace for independent creators/i)
  assert.deepEqual(await feature.locator('.actions a').evaluateAll(as=>as.map(a=>a.href)),['https://library.publishos.ai/','https://create.publishos.ai/dashboard'])
  assert.deepEqual(await feature.locator('.media a').evaluateAll(as=>as.map(a=>[a.textContent,a.href])),
    [['Books','books'],['Games','games'],['Music','music'],['Film','movies']].map(([label,path])=>[label,'https://library.publishos.ai/'+path]))
  assert(await feature.locator('nav a').evaluateAll(as=>as.every(a=>a.clientHeight>=44)))
  assert.deepEqual(await p.locator('#world-list a').evaluateAll(as=>as.map(a=>a.id)),worlds.map(row=>'dossier-'+row[3]))
  assert.equal(await p.locator('#world-list a:visible').first().getAttribute('href'),'https://invisiblenetwork.tv/')
  assert.equal(await p.locator('#dossier-library').getAttribute('data-category'),'Books Games Listen')
  assert(await p.evaluate(()=>{
    const im=document.querySelector('#nightfall'),{width,height}=im.getBoundingClientRect()
    const s=Math.max(width/im.naturalWidth,height/im.naturalHeight)
    const left=(width-s*im.naturalWidth)*.43
    return left+565*s>0&&left+901*s<width
  }),'both explorers fit')
  const frame=()=>p.evaluate(()=>document.querySelector('canvas#galaxy-canvas').toDataURL().slice(-18000))
  const a=await frame();await p.waitForTimeout(250)
  assert.equal((await frame())!==a,width!==768,'animated and reduced motion')
  await p.screenshot({path:'view-'+width+'.jpg',quality:90})
  if(width!==768)await p.click('#motion')
  const b=await frame();await p.waitForTimeout(150);assert.equal((await frame())===b,true)
  await p.click('#mobile-menu-btn');await p.waitForSelector('#mobile-menu:visible')
  await p.keyboard.press('Escape');assert.equal(await p.locator('#mobile-menu-btn').getAttribute('aria-expanded'),'false')
  await p.click('.down')
  await p.waitForFunction(()=>scrollY>innerHeight*.75)
  if(width===1440||width===390){
   await p.waitForTimeout(3000)
   await p.screenshot({path:'doors-'+width+'.jpg',quality:86})
   assert.equal(await p.locator('#tamper-guard-warning').count(),0)
   await p.locator('#dossier-publishos').scrollIntoViewIfNeeded()
   await p.locator('#dossier-publishos img').evaluate(i=>i.decode())
   if(width===390)await p.screenshot({path:'publish-390.jpg',quality:90})
   await p.locator('.doors').scrollIntoViewIfNeeded()
   await p.evaluate(()=>Promise.all([...document.querySelectorAll('.doors img')].map(i=>i.decode())))
   for(const label of ['Games','Family','Listen','Books','Discover','Featured']){
     await p.locator('.categories').getByRole('button',{name:label,exact:true}).click()
     const active=await p.locator('#world-list a:visible').evaluateAll(as=>as.map(a=>a.id))
     const ids=label==='Featured'?featured:worlds.filter(row=>row[4].split(' ').includes(label)).map(row=>row[3])
     assert.deepEqual(active,ids.map(id=>'dossier-'+id))
     assert.equal(active.includes('dossier-library'),['Books','Games','Listen'].includes(label))
   }
   if(width===1440)await p.screenshot({path:'catalog.jpg',quality:90})
   await p.evaluate(()=>{location.hash='dossier-library'})
   await p.waitForSelector('#dossier-library:visible')
   assert.equal(await p.locator('.categories [aria-pressed=true]').textContent(),'Books')
   await p.evaluate(()=>{location.hash='dossier-invisible-network'})
   await p.waitForSelector('#dossier-invisible-network:visible')
  }
  assert.equal(await p.locator('a[href="https://comedy.voyagetracable.com"]').count(),1)
  console.log('Passed',width)
  await p.close()
 }
 for(const path of ['whitepaper','privacy','terms','oauth/tiktok/callback']){
   const p=await browser.newPage()
   const r=await p.goto(base+'/'+path+'/')
   assert.equal(r.status(),200,path)
   for(const width of [1024,1280,1400,1440]) {
     await p.setViewportSize({width,height:900})
     const n=await p.locator('#main-nav').evaluate(nav=>[nav.scrollWidth,window.innerWidth])
     assert(n[0]<=n[1]+1,'Navigation overflow '+path+' '+n.join('/'))
   }
   await p.waitForTimeout(3300)
   assert.equal(await p.locator('#tamper-guard-warning').count(),0,path)
   await p.close()
 }
 console.log('Console & response checks',errors)
 assert.deepEqual(errors,[])
}finally{await browser.close();server?.close()}
