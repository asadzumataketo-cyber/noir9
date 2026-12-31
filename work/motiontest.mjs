// 座り姿勢(poses.mjs)とトランプ投げ・チップ投げのスタイル(flight.mjs / thrower.mjs / hands.mjs)の自動検証。
// Three.js なしで Node 単体から実行可能。
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PROFILES, profileOf, aimAt, fly} from './geki/core/flight.mjs'

// 1. 飛行プロファイルと狙い着地の検証(カード3種・チップ3種)
const CASES = [
  ['card', null,    {x: -165, y: 160, z: -200, yaw: 0, tx: 0, tz: 0}, [0, 350],  8],
  ['card', 'spin',  {x: -165, y: 160, z: -200, yaw: 0, tx: 0, tz: 0}, [0, 350],  8],
  ['card', 'slide', {x: -175, y: 110, z: -170, yaw: 0, tx: 0, tz: 0}, [0, 350],  6],
  ['card', 'muck2', {x: -165, y: 150, z: -180, yaw: 0, tx: 0, tz: 0}, [0, 350],  8],
  ['chip', null,    {x: -170, y: 205, z: -195, yaw: 0, tx: 0, tz: 0}, [0, 260],  5],
  ['chip', 'toss',  {x: -170, y: 205, z: -195, yaw: 0, tx: 0, tz: 0}, [0, 260],  5],
  ['chip', 'flick', {x: -170, y: 215, z: -185, yaw: 0, tx: 0, tz: 0}, [0, 260],  5],
  ['chip', 'drop',  {x: -170, y: 195, z: -180, yaw: 0, tx: 0, tz: 0}, [0, 260],  5],
]

for (const [kind, style, start, target, maxMiss] of CASES) {
  const p = profileOf(PROFILES, kind, style)
  assert.equal(p.kind, kind, `profile kind mismatch for ${kind}:${style}`)
  for (const seed of [1, 7, 42]) {
    const f = aimAt(p, start, target, [0, 0, 800], seed, 0)
    assert.ok(Number.isFinite(f.miss) && f.miss <= maxMiss, `${kind}:${style} seed=${seed} miss=${f.miss} > ${maxMiss}`)
    assert.ok(f.dur > 0.2 && f.dur < 2.5, `${kind}:${style} unexpected dur=${f.dur}`)
    assert.ok(f.hits.length >= 1, `${kind}:${style} should touch felt`)
    const end = f.at(f.dur)
    assert.ok(Number.isFinite(end.x) && Number.isFinite(end.y) && Number.isFinite(end.z), `${kind}:${style} finite end`)
  }
}

// スタイル間の物理特性の違いを検証
assert.ok(PROFILES.card_slide.upwardAngleDeg < PROFILES.card.upwardAngleDeg, 'slide should launch lower than spin')
assert.ok(PROFILES.card_slide.spinSpeedRad < PROFILES.card.spinSpeedRad, 'slide should spin less than spin')
assert.ok(PROFILES.chip_flick.upwardAngleDeg > PROFILES.chip.upwardAngleDeg, 'flick should arc higher than toss')
assert.ok(PROFILES.chip_drop.upwardAngleDeg < PROFILES.chip.upwardAngleDeg, 'drop should arc lower than toss')
assert.ok(PROFILES.chip_drop.bounce < PROFILES.chip_flick.bounce, 'drop should bounce less than flick')

// 2. 新規座り姿勢5種と既存6種が poses.mjs に定義され、LIKE 癖テーブルに全11種が含まれることを検証
const posesSrc = readFileSync(new URL('./avatar/poses.mjs', import.meta.url), 'utf8')
const expectedPoses = ['back', 'one', 'fold', 'cheek', 'clasp', 'side', 'chin', 'prowl', 'regal', 'lounge', 'steeple']
for (const name of expectedPoses) {
  assert.match(posesSrc, new RegExp(`\\b${name}:\\s*\\{`), `POSES missing ${name}`)
  assert.match(posesSrc, new RegExp(`'${name}'`), `LIKE/LEAN missing ${name}`)
}
assert.match(posesSrc, /\bthink:\s*\[/, 'CURL missing think finger pose')

// 3. thrower.mjs / hands.mjs / table-rigs.mjs のスタイル配線を確認
const throwerSrc = readFileSync(new URL('./geki/three/thrower.mjs', import.meta.url), 'utf8')
for (const st of ['slide', 'muck2', 'flick', 'drop']) {
  assert.match(throwerSrc, new RegExp(`style === '${st}'`), `thrower.mjs missing style ${st}`)
}
const rigsSrc = readFileSync(new URL('./avatar/table-rigs.mjs', import.meta.url), 'utf8')
assert.match(rigsSrc, /function throwStyle\(/, 'table-rigs.mjs missing throwStyle()')

console.log('モーション・座り姿勢テスト: 合格 (姿勢11種 / 投げ6スタイル / 24軌道)')
