const $ = id=>document.getElementById(id)
const levels = [85,58,65,68,76,38,92]
let bank,ctx,mix,timer,next,beat=0,manual=false,queued=null,roll=0
let timeline=[], position=0
const bpm = ()=>Math.min(165,Math.max(90,Number($('bpm').value)||tempo))
const stamp = sec=>[Math.floor(sec/60),Math.floor(sec%60)].map(n=>String(n).padStart(2,'0')).join(':')

function controls(parent,items,action) {
 return items.map((name,i)=>{
  const button = document.createElement('button')
  button.textContent = name
  button.dataset.key = '0'+(i+1)
  button.onclick = ()=>action(i)
  $(parent).append(button)
  return button
 })
}
const pads = controls('pads',scenes,i=>{
 manual = true
 if (timer) queued = i
 else position = beat = cues[i]
 refresh()
})
const rolls = controls('roll',['1','1/2','1/4','1/8'],i=>{
 roll = roll===2**-i ? 0 : 2**-i
 refresh()
})
$('auto').onclick = ()=>{manual=false;queued=null;refresh()}
;['Cassa','Basso','Perc.','Accordi','Voce','Echo','Filtro'].forEach((name,i)=>{
 const label = document.createElement('label')
 label.innerHTML = name+'<input type="range" min="0" max="100"><output></output>'
 const slider = label.querySelector('input')
 slider.value = levels[i]
 slider.oninput = ()=>{
  levels[i] = +slider.value
  label.lastChild.value = slider.value+'%'
  mix?.update(levels)
 }
 slider.oninput()
 $(i<5?'mix':'fx').append(label)
})

const canvas = document.querySelector('canvas')
const pen = canvas.getContext('2d')
const peaks = Array.from({length:lengthBeats},(_,i)=>pattern(i).reduce((a,e)=>a+e[4],0))
function refresh() {
 const current = sceneAt(position)
 $('scene').textContent = scenes[current]
 $('clock').textContent = stamp(position*60/bpm())
 $('status').textContent = queued!==null ? 'Segue · '+scenes[queued] : (timer?'Play':'Pronto')+' · '+(manual?'Loop':'Auto')
 $('auto').setAttribute('aria-pressed',!manual)
 pads.forEach((b,i)=>b.setAttribute('aria-pressed',i===current))
 rolls.forEach((b,i)=>b.setAttribute('aria-pressed',roll===2**-i))
 canvas.width = canvas.clientWidth*2
 canvas.height = 272
 const dx = canvas.width/lengthBeats
 peaks.forEach((v,i)=>{
  const h = 10+v*25
  pen.fillStyle = sceneAt(i)===current?'#bfee58':i<position?'#818873':'#52574b'
  pen.fillRect(i*dx,135-h,dx*.74,h*2)
 })
 cues.slice(0,-1).forEach((b,i)=>{
  pen.fillStyle='#cccdbf'
  pen.font='22px monospace'
  if (canvas.clientWidth>600 || i%2===0) pen.fillText(stamp(b*60/bpm()),b*dx+5,29)
  pen.fillRect(b*dx,40,1,218)
 })
 pen.fillStyle='#ffae70'
 pen.fillRect(position*dx,0,4,272)
}
window.onresize = refresh
$('bpm').onchange = ()=>{$('bpm').value=bpm();refresh()}

function tick() {
 const now = ctx.currentTime
 if(next<now) next=now+.01
 while(next<now+.12) {
  if(queued!==null) {beat=cues[queued];queued=null}
  timeline.push([next,beat])
  mix.schedule(beat,next,bpm(),roll,levels[6])
  next+=60/bpm()
  const i=sceneAt(beat)
  beat = manual && beat+1===cues[i+1] ? cues[i] : (beat+1)%lengthBeats
 }
 while(timeline.length && timeline[0][0]<=now) {
  position=timeline.shift()[1]
  refresh()
 }
}
function stop() {
 clearInterval(timer)
 timer=null
 ctx?.close()
 ctx=mix=null
 timeline=[]
 queued=null
 position=beat=manual?cues[sceneAt(position)]:0
 $('play').textContent='▶ Avvia'
 refresh()
}
$('stop').onclick = stop
$('play').onclick = ()=>{
 if(ctx) return stop()
 ctx=new AudioContext()
 ctx.resume()
 bank ??= synth(ctx)
 mix=mixer(ctx,bank,levels)
 next=ctx.currentTime+.05
 timer=setInterval(tick,25)
 $('play').textContent='■ Ferma'
 tick()
}
document.addEventListener('keydown',e=>{
 if(e.repeat || e.target.matches('input') || e.ctrlKey || e.metaKey || e.altKey) return
 if(e.code==='Space'){e.preventDefault();$('play').click()}
 if(/^[1-7]$/.test(e.key)) pads[+e.key-1].click()
})

function loadCuts(samples,rate) {
 const scratch=new OfflineAudioContext(1,1,rate)
 const sounds=synth(scratch)
 for(const [name,data] of Object.entries(samples)) {
  const b=scratch.createBuffer(1,data.length,rate)
  // Remove low-end bleed from the room recording before layering the drums.
  const filtered=b.getChannelData(0)
  const pole=Math.exp(-2*Math.PI*(name==='pad'?85:175)/rate)
  let peak=0
  for(let i=1;i<data.length;i++) {
   filtered[i]=pole*(filtered[i-1]+data[i]-data[i-1])
   peak=Math.max(peak,Math.abs(filtered[i]))
  }
  if(peak>0) for(let i=0;i<filtered.length;i++) filtered[i]/=peak
  sounds[name]=b
 }
 stop()
 bank=sounds
 $('source').textContent='Ranch · 4 campioni locali'
 $('info').textContent='Accordi, accento e due frammenti vocali dalla registrazione. Cassa, basso e percussioni sintetici.'
}
$('load').onclick=()=>$('file').click()
$('file').onchange=async e=>{
 const file=e.target.files[0]
 if(!file) return
 try {
  const decoder = new OfflineAudioContext(1,1,44100)
  const audio = await decoder.decodeAudioData(await file.arrayBuffer())
  const samples={}
  for(const [name,[start,size]] of Object.entries(cuts)) {
   if(audio.duration<start+size*60/tempo) throw Error()
   samples[name]=audio.getChannelData(0).slice(Math.round(start*44100),Math.ceil((start+size*60/tempo)*44100))
  }
  loadCuts(samples,44100)
 } catch {
  $('info').textContent='File troppo breve o non leggibile. Prova la registrazione originale in WAV.'
 }
 e.target.value=''
}

function wave(buffer) {
 const bytes=new ArrayBuffer(44+buffer.length*2)
 const view=new DataView(bytes)
 for(const [index,str] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])
  Array.from(str).forEach((c,i)=>view.setUint8(index+i,c.charCodeAt(0)))
 for(const [i,n] of [[4,bytes.byteLength-8],[16,16],[24,buffer.sampleRate],[28,buffer.sampleRate*2],[40,buffer.length*2]])
  view.setUint32(i,n,true)
 for(const [i,n] of [[20,1],[22,1],[32,2],[34,16]]) view.setUint16(i,n,true)
 buffer.getChannelData(0).forEach((v,i)=>view.setInt16(44+2*i,32767*Math.max(-1,Math.min(1,v)),true))
 return new Blob([bytes],{type:'audio/wav'})
}
$('wav').onclick=async()=>{
 $('wav').disabled=true
 $('wav').textContent='Rendering…'
 try {
  const speed=bpm()
  const offline=new OfflineAudioContext(1,Math.ceil((lengthBeats*60/speed+2)*44100),44100)
  const bus=mixer(offline,bank??synth(offline),levels)
  for(let i=0;i<lengthBeats;i++) bus.schedule(i,i*60/speed,speed,0,levels[6])
  const link=document.createElement('a')
  link.download='Ranch-'+speed+'.wav'
  link.href=URL.createObjectURL(wave(await offline.startRendering()))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 } catch {
  $('info').textContent='Esportazione fallita. Riprova dopo aver fermato la riproduzione.'
 } finally {
  $('wav').disabled=false
  $('wav').textContent='↓ WAV'
 }
}
refresh()
