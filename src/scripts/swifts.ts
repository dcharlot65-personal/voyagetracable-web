// A deterministic flock of distant swifts. Each bird has its own turn radius,
// wingbeat, glide phase and depth. Time excludes offscreen and paused frames.
export function swifts(canvas: HTMLCanvasElement, button: HTMLButtonElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const host = canvas.parentElement!
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const {sin,cos,PI} = Math
  let width=1, height=1, visible=false, paused=media.matches
  let t=0, last=0, frame=0, dx=0, dy=0, pointerAt=-10, aimX=0, aimY=0
  let seed=27
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  const flock=Array.from({length:69},()=>({
    depth: random(), angle:random()*PI*2, reach:Math.sqrt(random()),
    phase: random()*PI*2, speed:0.85+random()*.32,
  })).sort((a,b)=>a.depth-b.depth)

  function draw() {
    if (!ctx) return
    ctx.clearRect(0,0,width,height)
    const narrow=width<680
    const scale=Math.min(height*.87,width*.48)
    const middleX=width*(narrow?.52:.697), middleY=height*(narrow?.27:.435)
    ctx.fillStyle='#161729'
    for(const b of flock) {
      const d=b.depth, q=b.angle+t*.14*b.speed
      const lane=b.reach*cos(q)
      const loop=t*.55-lane*.97
      const x=middleX+scale*(lane*.39+.145*sin(loop)+dx*(.65+d*.35))
      const y=middleY+scale*(sin(q)*b.reach*.19+.109*sin(loop*1.56)+dy*(.65+d*.35))
      const size=scale*(.006+.023*d**4)*(1+.16*sin(q))
      const stroke=sin(t*22*b.speed+b.phase)*Math.max(0,cos(t*1.35+b.phase))
      const bank=.5*cos(loop*1.56)+.13*sin(q)
      const wrist=-.18+.49*stroke, tip=.08+.79*stroke
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(bank)
      ctx.scale(size,size)
      ctx.globalAlpha=.56+.43*d
      ctx.beginPath()
      ctx.moveTo(0,-.24)
      ctx.quadraticCurveTo(.1,-.2,.105,-.07)
      // Curved primaries swept behind the wrist, tapering to narrow tips.
      for(const side of [1,-1]){
        ctx.save()
        ctx.scale(side,1)
        ctx.moveTo(0,-.12)
        ctx.quadraticCurveTo(.43,wrist-.37,1,tip)
        ctx.quadraticCurveTo(.48,wrist-.035,0,.146)
        ctx.restore()
      }
      ctx.moveTo(0,-.24)
      ctx.bezierCurveTo(.17,-.2,.055,.1,.14,.42)
      ctx.lineTo(0,.29)
      ctx.lineTo(-.14,.42)
      ctx.bezierCurveTo(-.055,.1,-.17,-.2,0,-.24)
      ctx.fill()
      ctx.restore()
    }
  }
  function tick(now:number){
    const dt=last?Math.min(.06,(now-last)/1000):0
    last=now
    t+=dt
    if(t-pointerAt>2.8)aimX=aimY=0
    dx+=(aimX-dx)*(1-Math.exp(-dt*2.4))
    dy+=(aimY-dy)*(1-Math.exp(-dt*2.4))
    draw()
    frame=requestAnimationFrame(tick)
  }
  function update(){
    cancelAnimationFrame(frame)
    last=0
    if(!paused&&visible&&!document.hidden)frame=requestAnimationFrame(tick)
    button.hidden=false
    button.setAttribute('aria-label',paused?'Animate the flock':'Pause the flock')
    button.dataset.paused=String(paused)
  }
  function resize(){
    if(!ctx)return
    const ratio=Math.min(window.devicePixelRatio||1,2)
    width=host.clientWidth
    height=host.clientHeight
    canvas.width=Math.round(width*ratio)
    canvas.height=Math.round(height*ratio)
    ctx.setTransform(ratio,0,0,ratio,0,0)
    draw()
  }
  function steer(e:PointerEvent) {
    if(paused||e.target!==canvas)return
    aimX=(e.offsetX/width-.5)*.23
    aimY=(e.offsetY/height-.5)*.29
    pointerAt=t
  }
  canvas.addEventListener('pointermove',steer)
  canvas.addEventListener('pointerdown',steer)
  new ResizeObserver(resize).observe(host)
  new IntersectionObserver(([e])=>{visible=e.isIntersecting;update()}).observe(host)
  document.addEventListener('visibilitychange',update)
  button.onclick=()=>{paused=!paused;update()}
  media.addEventListener('change',()=>{paused=media.matches;update()})
  resize()
  update()
}
