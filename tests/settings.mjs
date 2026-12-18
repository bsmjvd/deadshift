import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try {
const p=await browser.newPage({viewport:{width:960,height:540}})
p.on('pageerror',e=>{console.error(e);process.exitCode=1})
p.setDefaultTimeout(16000)
await p.goto('http://localhost:5183')
const stored=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('deadshift.profile.v1')))
// A five-slot save keeps its custom keys. Slot 6 takes the key its saved owner vacated.
await p.evaluate(()=>{
  const old=['KeyW','KeyS','KeyA','KeyD','KeyR','KeyE','Space','ShiftLeft','ControlLeft','Digit1','Digit2','Digit3','Digit4','Digit5']
  localStorage.setItem('deadshift.profile.v1',JSON.stringify({bindings:{...Object.fromEntries(old.map(k=>[k,k])),KeyE:'KeyQ',KeyR:'Digit6'}}))
})
await p.reload()
await p.click('[data-id=settings]')
await p.click('[data-id="quality:0"]')
const low=await p.evaluate(()=>view.renderer.getPixelRatio())
await p.click('[data-id="quality:2"]')
assert.ok(await p.evaluate(()=>view.renderer.getPixelRatio())>low)
await p.locator('input[name=volume]').fill('0.3')
await p.locator('input[name=sensitivity]').fill('2.5')
await p.click('[data-id=back]')
await p.click('[data-id=controls]')
await p.click('[data-id="bind:KeyR"]')
await p.keyboard.press('KeyT')
await p.reload()
assert.deepEqual(await stored().then(s=>[s.quality,s.volume,s.sensitivity,s.bindings.KeyR]),[2,.3,2.5,'KeyT'])
assert.deepEqual(await stored().then(s=>[s.bindings.KeyE,s.bindings.Digit6,s.bindings.Digit7,s.bindings.Digit8]),['KeyQ','KeyR','Digit7','Digit8'])
await p.click('[data-id=loadout]')
await p.click('[data-id=start]')
await p.waitForFunction(()=>document.pointerLockElement&&!document.querySelector('main').innerHTML)
await p.mouse.down();await p.mouse.up()
await p.keyboard.press('KeyT')
await p.waitForFunction(()=>debugGame().guns.reload>0)
console.log('PASS')
}finally {await browser.close()}
