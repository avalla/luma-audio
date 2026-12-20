const assert = require('node:assert/strict')
const {pattern,sceneAt,cues} = require('./engine.js')
const {test} = require('bun:test')
test('kick cuts for exactly 32 beats and returns on beat 43',()=>{
 for(let beat=0;beat<174;beat++)
  assert.equal(pattern(beat).some(([name])=>name==='kick'),beat<11 || beat>=43)
})
test('voice accelerates before drop and live override wins',()=>{
 const count = (beat,roll)=>pattern(beat,roll).filter(e=>e[1]===4).length
 assert.deepEqual([67,73,77,79].map(b=>count(b)),[1,2,4,1])
 assert.equal(count(12,.25),4)
 cues.forEach((b,i)=>assert.equal(sceneAt(b),i))
})
