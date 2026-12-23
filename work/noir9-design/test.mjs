import assert from 'node:assert/strict'
import {monthJST,standings,progress} from './Season.ts'
import {AppBootDirector} from './AppBootDirector.ts'
import {ShowdownDirector,cues} from './ShowdownDirector.ts'
const t=Date.parse('2026-12-31T15:00:00Z')
assert.equal(monthJST(t-1).id,'2026-12')
assert.equal(monthJST(t).id,'2027-01')
assert.equal(monthJST(t-1).end,monthJST(t).start)
const feb=monthJST(Date.parse('2028-02-10'))
assert.equal(feb.end-feb.start,29*86400000)
assert.equal(progress(100,[])[0].state,'受け取る')
assert.equal(progress(101,['chip-onyx'])[0].state,'受取済み')
assert.throws(()=>progress(-1,[]))
const a=[900,1550,1550].map((points,i)=>({points,name:'A',id:String(i)}))
assert.deepEqual(standings(a).map(x=>x.place),[1,1,3])
assert.throws(()=>standings([...a,a[0]]))
for(const full of [true,false]){
 let count=0;const b=new AppBootDirector({onReady:()=>count++})
 b.start(full);b.update(10);b.skip();assert.equal(count,0)
 b.markAssetsLoaded();b.update(full?2.2:.88);b.skip();assert.equal(count,1)
 b.start(full);b.markAssetsLoaded();b.skip();b.update(5);assert.equal(count,2)
}
let events=[];const s=new ShowdownDirector((p,se)=>events.push([p,se]))
s.start();s.update(12);s.update(2);assert.deepEqual(events,cues.map(c=>c.slice(1)))
s.start();s.stop();s.update(10);assert.equal(events.length,cues.length+1)
console.log('PASS season, boot, showdown')
