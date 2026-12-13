// Orbital dust, meteors and a small flock follow independent trajectories.
// Positions in the painted sky use the same focal point as CSS object-fit.
export function lightSky(){
 const canvas=document.querySelector<HTMLCanvasElement>('#galaxy-canvas')!
 const hero=canvas.parentElement!
 const control=document.querySelector<HTMLButtonElement>('#motion')!
 const ctx=canvas.getContext('2d')
 if(!ctx)return
 const pen=ctx
 const reduce=matchMedia('(prefers-reduced-motion: reduce)')
 const tau=2*Math.PI
 let seed=4356
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const points=Array.from({length:1100},(_,i)=>{
  const arm=i%3, r=35+random()**1.6*761
  return {r,a:arm*tau/3+1.65*Math.log(r/82)+(random()-.5)*1.07,z:(random()-.5)*(r*.12+30),
   f:random()*tau,k:.5+random()**4*2.1}
 })
 const stars=Array.from({length:140},()=>[random(),random()*.61,random()*tau,random()*2+.24])
 const dust=Array.from({length:62},()=>[random(),random(),random(),random()*tau])
 const flares=['#fff0c2','#acdfff','#ffa168'].map(color=>{
  const b=document.createElement('canvas');b.width=b.height=64
  const c=b.getContext('2d')!,g=c.createRadialGradient(32,32,0,32,32,32)
  g.addColorStop(0,'white');g.addColorStop(.11,color);g.addColorStop(.29,color+'80');g.addColorStop(1,color+'00')
  c.fillStyle=g;c.fillRect(0,0,64,64);return b
 })
 let w=1,h=1,s=1,cx=0,cy=0,frame=0,prev=0,time=0,shown=false,paused=reduce.matches
 let x=0,y=0,px=0,py=0
 const rays:{x:number,y:number,born:number,velocity:number,angle:number}[]=[]
 function glow(x:number,y:number,size:number,alpha:number,tint=0){
  if(x+size<0||x-size>w||y-size>h||y+size<0)return
  pen.globalAlpha=Math.max(0,Math.min(alpha,1))
  pen.drawImage(flares[tint],x-size,y-size,2*size,2*size)
 }
 // Keep the light and birds behind the two explorers, even on a narrow crop.
 function behindExplorers(x:number,y:number){
  const u=(x-cx)/s+823, v=(y-cy)/s+315
  return (v>406&&v<840&&u>563&&u<738)||(v>478&&v<806&&u>733&&u<903)
    ||(v>414&&v<541&&u>=738&&u<812)||(u>408&&u<=563&&v>531&&v<730)
 }
 function draw(){
  const t=time
  pen.clearRect(0,0,w,h)
  pen.globalCompositeOperation='lighter'
  glow(cx,cy,s*(138+23*Math.sin(t*.88)),.18,2)
  for(const p of points){
   const a=p.a+t*25/(p.r+95)
   const u=p.r*Math.cos(a),v=.32*p.r*Math.sin(a)+p.z
   const dx=cx+s*(.936*u+.352*v),dy=cy+s*(-.352*u+.936*v)
   if(dy>h*.64||behindExplorers(dx,dy))continue
   const pulse=Math.sin(p.f+t*1.87)
   glow(dx,dy,(1+p.k)*s*(1.25+pulse*.22),.4+pulse*.27,p.r>340?1:0)
  }
  for(const [sx,sy,a,d] of stars){
   const u=sx*w+px*d*5,v=sy*h+py*d*4
   if(behindExplorers(u,v))continue
   const intensity=Math.pow(Math.max(0,Math.cos(t*(.75+d*.31)+a)),6)
   glow(u,v,2+d*3,intensity*.9,1)
   if(d>1.9&&intensity>.35){
    pen.strokeStyle='#ccdfff';pen.globalAlpha=intensity*.75;pen.lineWidth=.72
    pen.beginPath();pen.moveTo(u-6,v);pen.lineTo(u+6,v);pen.moveTo(u,v-8);pen.lineTo(u,v+8);pen.stroke()
   }
  }
  for(let i=0;i<3;i++){
   const cycle=11.7+i*2.1,age=(t+[.47,6,10][i])%cycle
   if(age>1.95)continue
   const f=age/1.95,vel=Math.min(w*.68,850)
   const x0=[.86,.48,.97][i]*w-f*vel,y0=h*[.024,.085,.26][i]+f*vel*.44
   const len=Math.min(180,vel*.36)*Math.sin(f*Math.PI)**.5
   const g=pen.createLinearGradient(x0,y0,x0+len,y0-len*.44)
   g.addColorStop(0,'#fff9df');g.addColorStop(.18,'#ffefcfa6');g.addColorStop(1,'#a6cdff00')
   pen.globalAlpha=.92*Math.sin(Math.PI*f);pen.strokeStyle=g;pen.lineWidth=1.6
   pen.beginPath();pen.moveTo(x0,y0);pen.lineTo(x0+len,y0-len*.44);pen.stroke()
   glow(x0,y0,9,pen.globalAlpha)
  }
  // Foreground seeds drift up the cliff face, with stronger parallax at close range.
  for(const [u,v,z,a] of dust){
   const f=(v+t*(.035+.052*z))%1
   const dx=((u+t*(.006+z*.009))%1)*w+Math.sin(t*1.3+a)*12+px*25*z
   const dy=h*(1.04-f*.35)+Math.cos(a+2*t)*7+py*z*14
   glow(dx,dy,1.8+z*z*7,Math.sin(Math.PI*f)*(.67+.28*Math.sin(t*3+a)),2)
  }
  for(let i=rays.length-1;i>=0;i--){
   const p=rays[i],age=t-p.born
   if(age>1.7){rays.splice(i,1);continue}
   const r=p.velocity*(1-Math.exp(-age*1.7))
   glow(p.x+r*Math.cos(p.angle),p.y+r*Math.sin(p.angle)+age*age*16,5,1-age/1.7,i%3)
  }
  pen.globalCompositeOperation='source-over'
  // A flock recedes over the valley. Wing timing varies by individual.
  const phase=(t+3)%33/25
  if(phase<1){
   pen.strokeStyle='#1e192f';pen.lineCap='round';pen.globalAlpha=.84*Math.sin(phase*Math.PI)**.42
   for(let i=0;i<9;i++){
    const d=(i%2?1:-1)*Math.ceil(i/2)
    const u=(phase*1.39-.12)*w-Math.abs(d)*20*s,v=h*.65+Math.cos(phase*6)*h*.038+d*5*s+4*Math.cos(i*9+t)
    if(behindExplorers(u,v))continue
    const flap=Math.sin(8*t+i*5)*.58-.17,span=s*(1.25-phase)*(4+i%3)
    pen.lineWidth=Math.max(.68,span*.22)
    pen.beginPath();pen.moveTo(u-span,v+span*flap);pen.quadraticCurveTo(u-span*.34,v-span*.42,u,v)
    pen.quadraticCurveTo(u+span*.5,v-span*.48,u+span,v+span*flap);pen.stroke()
   }
  }
  pen.globalAlpha=1
 }
 function resize(){
  w=hero.clientWidth;h=hero.clientHeight
  const ratio=Math.min(devicePixelRatio||1,1.65,Math.sqrt(3800000/Math.max(w*h,1)))
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);pen.setTransform(ratio,0,0,ratio,0,0)
  s=Math.max(w/1672,h/941);cx=(w-s*1672)*.43+s*823;cy=(h-s*941)*(w/h>2.2?.67:.62)+s*315
  draw()
 }
 function animate(now:number){
  if(now-prev>=1000/45){
   const dt=prev?Math.min(.06,(now-prev)/1000):0
   prev=now;time+=dt;px+=(x-px)*dt*4;py+=(y-py)*dt*4;draw()
  }
  frame=requestAnimationFrame(animate)
 }
 function sync(){
  cancelAnimationFrame(frame);prev=0
  control.setAttribute('aria-label',paused?'Play animation':'Pause animation')
  control.toggleAttribute('data-still',paused)
  control.querySelector('path')!.setAttribute('d',paused?'M6 3l14 9L6 21Z':'M6 4h4v16H6zm8 0h4v16h-4z')
  if(shown&&!document.hidden&&!paused)frame=requestAnimationFrame(animate)
 }
 control.hidden=false
 control.onclick=()=>{paused=!paused;sync()}
 hero.addEventListener('pointermove',e=>{x=e.offsetX/w-.5;y=e.offsetY/h-.5})
 hero.addEventListener('pointerleave',()=>{x=0;y=0})
 hero.addEventListener('click',e=>{
  if(paused||e.target!==hero)return
  for(let i=0;i<24&&rays.length<120;i++)rays.push({x:e.offsetX,y:e.offsetY,born:time,velocity:16+random()*95,angle:random()*tau})
 })
 new IntersectionObserver(([entry])=>{shown=entry.isIntersecting;sync()}).observe(hero)
 new ResizeObserver(resize).observe(hero)
 reduce.addEventListener('change',()=>{paused=reduce.matches;sync()})
 document.addEventListener('visibilitychange',sync)
 resize();sync()
}
