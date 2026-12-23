import assert from 'node:assert/strict'
import {Hand} from './multi.mjs'

// 10/20. UTG raises to 100, so the last full raise was 80.
function setup(bbStack) {
  const p = [2000,130,bbStack,2000].map((cash,i)=>({cash,name:['BTN','SB','BB','UTG'][i]}))
  const h = new Hand(p,0,20)
  assert.equal(h.turn,3)
  assert(h.move(p[3],'raise',100))
  assert(h.move(p[0],'call'))
  assert(h.move(p[1],'raise',130))
  assert.equal(h.minRaise,80)
  assert.equal(h.limits(p[2]).can,true)
  return {p,h}
}
{
  const {p,h} = setup(2000)
  assert.equal(h.limits(p[2]).min,210)
  assert(h.move(p[2],'call'))
  assert.equal(h.turn,3)
  assert.equal(h.limits(p[3]).can,false)
  assert.equal(h.move(p[3],'raise',210),false)
  assert(h.move(p[3],'call'))
  assert.equal(h.limits(p[0]).can,false)
  assert(h.move(p[0],'call'))
  assert.equal(h.board.length,3)
}
{
  // Two partial all-ins, +30 and +50, together reopen the action.
  const {h,p} = setup(180)
  assert(h.move(p[2],'raise',180))
  assert.equal(h.limits(p[3]).can,true)
  assert.equal(h.limits(p[3]).min,260)
  assert(h.move(p[3],'raise',260))
}
console.log('Short all-in tests passed')
