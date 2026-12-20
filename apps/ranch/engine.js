const tempo = 127.13
const lengthBeats = 174
const scenes = ['Groove','Break','Rientro','Vocal','Roll','Drop','Finale']
const cues = [0,11,43,59,67,79,123,lengthBeats]
const sceneAt = beat => cues.findLastIndex(start => start <= beat)
const cuts = {pad:[6.38,4], stab:[9.53,1], voice:[31.69,2], hook:[28,2]}

// Each event is [sound, mixer channel, offset in beats, length, gain].
function pattern(beat, roll = 0) {
 const section = sceneAt(beat)
 const pos = beat - cues[section]
 const events = []
 const hit = (...args) => events.push(args)
 if (section !== 1) {
  hit('kick',0,0,1,.92)
  hit('bass',1,.47,.49,.5)
  if (pos%4 === 3) hit('bass',1,.21,.21,.26)
  hit('hat',2,.5,.4,.32)
  if (pos%2) hit('clap',2,0,.4,.29)
  if (section >= 5) hit('hat',2,.75,.19,.12)
 } else if (pos >= 24) {
  hit('hat',2,.5,.4,.03*(pos-23))
 }
 if (section < 5 && pos%4 === 0) hit('pad',3,0,4,section === 1 ? .62 : .28)
 if (section < 3 && pos%4 === 1) hit('stab',3,0,1,.56)
 const repeat = roll || (section === 4 ? (pos < 6 ? 1 : pos < 10 ? .5 : .25) : 0)
 if (repeat) {
  for (let i=0;i<1;i+=repeat) hit('voice',4,i,repeat,.55)
 } else if ((section === 0 && pos === 4) || (section === 3 && pos%4 === 0) ||
            (section === 5 && pos%8 === 0) || (section === 6 && pos%4 === 0)) {
  hit(pos%8 ? 'voice' : 'hook',4,0,2,.56)
 }
 return events
}

function synth(ctx) {
 const bank = {}
 const tau = 2*Math.PI
 let seed = 12
 function make(name,beats,fn) {
  const b = ctx.createBuffer(1,Math.ceil(beats*60/tempo*ctx.sampleRate),ctx.sampleRate)
  const data = b.getChannelData(0)
  for (let i=0;i<data.length;i++) {
   seed = (Math.imul(seed,1664525)+1013904223)>>>0
   data[i] = fn(i/ctx.sampleRate,seed/2147483648-1)
  }
  bank[name] = b
 }
 const {sin,exp,tanh} = Math
 make('kick',1,(t,n)=>tanh(2.6*sin(tau*(49*t+2.55*(1-exp(-46*t))))+n*.6*exp(-190*t))*exp(-6*t))
 make('bass',.5,t=>tanh(2*sin(tau*73.42*t)+.55*sin(tau*146.84*t))*exp(-5*t))
 let prev = 0
 make('hat',.4,(t,n)=>{
  const high = (n-prev)*.55
  prev = n
  return high*exp(-27*t)
 })
 make('clap',.4,(t,n)=>n*exp(-18*t)*(.68+.32*sin(440*t)))
 make('pad',4,t=>{
  let sum = 0
  for (const f of [146.83,192,246,325.25,381.25,977,1211])
   sum += (sin(tau*f*t)+sin(tau*(f+1.4)*t))*(f>500?.025:.086)
  return sum*(.78-.22*Math.cos(tau*t*tempo/60))
 })
 make('stab',1,t=>tanh(3*sin(tau*(96*t+1.4*(1-exp(-24*t))))+sin(tau*384*t))*exp(-8*t))
 for (const name of ['voice','hook']) make(name,2,t=>{
  const syllable = Math.floor(t*tempo/30)
  const f = (name==='voice'?[147,131,123,147]:[165,147,123,131])[syllable]
  const u = t%(30/tempo)
  let sum = 0
  for (let h=1;h<=18;h++) {
   const formant = (center,width)=>exp(-(((f*h-center)/width)**2))
   sum += sin(tau*h*f*u)*(.4/h+.23*formant([360,600,760,480][syllable],150)+.12*formant(syllable?1100:2100,180))
  }
  return tanh(sum)*Math.min(1,u*70,(30/tempo-u)*40)
 })
 return bank
}

function mixer(ctx,bank,levels) {
 const master = ctx.createGain()
 master.gain.value = .56
 const compressor = ctx.createDynamicsCompressor()
 compressor.threshold.value = -9
 compressor.ratio.value = 10
 compressor.attack.value = .002
 master.connect(compressor).connect(ctx.destination)
 const filter = ctx.createBiquadFilter()
 filter.Q.value = .8
 filter.connect(master)
 const delay = ctx.createDelay(1)
 const feedback = ctx.createGain()
 feedback.gain.value = .43
 delay.connect(feedback).connect(delay)
 delay.connect(filter)
 const send = ctx.createGain()
 send.connect(delay)
 const channels = levels.slice(0,5).map((_,i)=>{
  const g = ctx.createGain()
  g.connect(i<2 ? master : filter)
  if (i>=3) g.connect(send)
  return g
 })
 function update(values) {
  channels.forEach((g,i)=>g.gain.setTargetAtTime(values[i]/100,ctx.currentTime,.01))
  send.gain.setTargetAtTime(values[5]/125,ctx.currentTime,.01)
 }
 update(levels)
 function schedule(beat,time,bpm,roll,tone) {
  const unit = 60/bpm
  delay.delayTime.setValueAtTime(.75*unit,time)
  const rise = sceneAt(beat) === 4 ? .12+.08*(beat-67) : 1
  filter.frequency.setTargetAtTime(180*100**(tone/100)*rise,time,.055)
  for (const [name,ch,offset,size,volume] of pattern(beat,roll)) {
   const source = ctx.createBufferSource()
   source.buffer = bank[name]
   source.playbackRate.value = bpm/tempo
   const start = time+offset*unit
   const end = start+size*unit
   const env = ctx.createGain()
   const fade = name==='pad'?.055:.003
   env.gain.setValueAtTime(0,start)
   env.gain.linearRampToValueAtTime(volume,start+fade)
   env.gain.setValueAtTime(volume,end-3*fade)
   env.gain.linearRampToValueAtTime(0,end)
   source.connect(env).connect(channels[ch])
   source.start(start)
   source.stop(end)
  }
 }
 return {schedule,update,master}
}

if (typeof module !== 'undefined') module.exports = {pattern,sceneAt,cues}
