// 計算で作る効果音。**仮の音**: 本物の録音(各5種ほど)が届いたら BANK の中身を差し替える(use(name, [AudioBuffer…]))。
// チップの3つの高さと長さは本人の指示と Gemini版のページの値(2812/4725/6529Hz、28/18/12ms)。乱数はすべて種つき。
import {clamp, rng} from './core/math.mjs'
const TAU = Math.PI * 2
const MODES = [[2812, 0.28, 0.028], [4725, 0.16, 0.018], [6529, 0.09, 0.012]]
const lp = (a, f, sr) => { const k = 1 - Math.exp(-TAU * f / sr); let y = 0; return a.map(v => y += (v - y) * k) }
const hp = (a, f, sr) => { const b = lp(a, f, sr); return a.map((v, i) => v - b[i]) }
const noise = (n, r, env) => Float32Array.from({length: n}, (_, i) => (r() * 2 - 1) * env(i))
// 金管のような音: 倍音の多い波を少しずらして重ね、出だしだけ明るくする
function brass(a, sr, notes) {
  for (const [t0, len, fs] of notes) for (const f of fs) for (const d of [0.9965, 1.0035]) { const n = Math.min(a.length - (t0 * sr | 0), (len + 0.12) * sr | 0), H = Math.min(9, 7000 / f | 0)
    for (let i = 0; i < n; i++) { const t = i / sr, e = Math.min(1, t / 0.018) * (t < len ? 1 - 0.35 * t / len : 0.65 * Math.max(0, 1 - (t - len) / 0.12)) * Math.exp(-t * 0.5), br = 0.55 + 0.75 * Math.exp(-t * 7); let y = 0, g = 1; for (let h = 1; h <= H; h++) { y += g / h * Math.sin(TAU * f * d * h * (1 + 0.0016 * Math.sin(TAU * 5.4 * t) * Math.min(1, t)) * t); g *= br } a[(t0 * sr | 0) + i] += y * e * 0.085 / fs.length ** 0.35 } }
}
// 1つの音を Float32Array で作る。Node でも動くので、高さと長さを試験できる
export function render(name, sr, seed) {
  const r = rng(seed), make = (sec, f) => { const n = Math.ceil(sec * sr), a = new Float32Array(n); f(a, n); const tail = Math.min(n, sr * 0.004 | 0); for (let i = 0; i < tail; i++) a[n - 1 - i] *= i / tail; return a }
  // decay は 60dB ではなく 0.0005 まで落ちる時間(Gemini版の exponentialRamp と同じ)
  const ring = (a, at, g, cut = 1, long = 1, j = 0.97 + r() * 0.06) => { for (const [f, k, d] of MODES) { const w = TAU * f * j * (1 + (r() - 0.5) * 0.006) / sr, q = Math.log(0.0005 / k) / (d * long * sr), ph = r() * 0.6, m = f > 4000 ? cut : 1; for (let i = at; i < a.length; i++) a[i] += g * k * m * Math.sin(w * (i - at) + ph) * Math.exp(q * (i - at)) } }
  const add = (a, b, g = 1, at = 0) => { for (let i = 0; i < b.length && i + at < a.length; i++) a[i + at] += b[i] * g }
  const thud = (a, f, g, d) => { for (let i = 0; i < a.length; i++) a[i] += g * Math.sin(TAU * f * (i / sr) * (1 - 0.15 * Math.min(1, i / sr / d))) * Math.exp(-i / sr / d * 3) * Math.min(1, i / (sr * 0.0012)) }
  switch (name) {
    case 'chip': return make(0.07, (a, n) => { ring(a, 0, 1, 1, 1.35); ring(a, (0.003 + r() * 0.005) * sr | 0, 0.35 + r() * 0.2, 0.8, 1.1); add(a, hp(noise(sr * 0.003 | 0, r, i => Math.exp(-i / sr / 0.0006)), 1500, sr), 0.35); thud(a, 620 + r() * 120, 0.13, 0.012) })
    case 'felt': return make(0.09, a => { ring(a, 0, 0.55, 0.6); add(a, lp(lp(noise(sr * 0.05 | 0, r, i => Math.exp(-i / sr / 0.009)), 900, sr), 900, sr), 1.5); thud(a, 150 + r() * 25, 0.4, 0.05) })
    case 'tick': return make(0.035, a => { ring(a, 0, 0.9, 1.25, 0.8); add(a, hp(noise(sr * 0.0015 | 0, r, i => Math.exp(-i / sr / 0.0004)), 2500, sr), 0.2) })
    case 'flick': return make(0.05, (a, n) => { add(a, hp(lp(noise(n, r, i => Math.min(1, i / sr / 0.004) * Math.exp(-i / sr / 0.011)), 6500, sr), 1800, sr), 0.9); thud(a, 900 + r() * 200, 0.08, 0.012) })
    case 'slap': return make(0.1, (a, n) => { add(a, hp(lp(noise(n, r, i => Math.min(1, i / sr / 0.0015) * Math.exp(-i / sr / 0.012)), 3200, sr), 350, sr), 1.0); thud(a, 190 + r() * 30, 0.35, 0.03) })
    case 'snap': return make(0.07, (a, n) => { add(a, hp(noise(n, r, i => Math.exp(-i / sr / 0.0025)), 2200, sr), 0.8); add(a, lp(noise(n, r, i => Math.exp(-i / sr / 0.014)), 2600, sr), 0.6); thud(a, 1350 + r() * 150, 0.22, 0.012); thud(a, 240, 0.2, 0.03) })
    case 'boom': return make(0.9, (a, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (34 + 38 * Math.exp(-t * 9)) / sr; a[i] += 0.8 * Math.sin(ph) * Math.exp(-t * 4.2) * Math.min(1, t / 0.004) } add(a, lp(lp(noise(sr * 0.25 | 0, r, i => Math.exp(-i / sr / 0.05)), 240, sr), 240, sr), 1.6) })
    case 'shimmer': return make(2.6, (a, n) => { for (const [k, f] of [1174.7, 1480, 1760, 2349.3, 2960, 3520].entries()) for (const d of [-0.6, 0.6]) { const t0 = k * 0.07, w = TAU * (f + d) / sr; for (let i = t0 * sr | 0; i < n; i++) { const t = i / sr - t0; a[i] += 0.05 * Math.sin(w * i) * Math.min(1, t / 0.03) * Math.exp(-t * 1.7) } } })
    // ここから「激アツ」版の音。節も音色もこのために作ったもの
    case 'step': return make(0.7, (a, n) => { for (const [k, g, d] of [[1, 0.42, 5], [2.004, 0.2, 8], [3.01, 0.1, 13], [5.43, 0.06, 22]]) for (let i = 0; i < n; i++) { const t = i / sr; a[i] += g * Math.sin(TAU * 659.3 * k * t) * Math.exp(-t * d) * Math.min(1, t / 0.002) } })
    case 'swish': return make(0.42, (a, n) => { const w = noise(n, r, () => 1); let lo = 0, bd = 0; for (let i = 0; i < n; i++) { const u = i / n, f = 2 * Math.sin(Math.PI * Math.min(0.2, (500 + 5200 * Math.sin(Math.PI * u) ** 2) / sr)); lo += f * bd; const h = w[i] - lo - 0.5 * bd; bd += f * h; a[i] = bd * 0.3 * Math.sin(Math.PI * u) ** 1.5 } })
    case 'slam': return make(0.7, (a, n) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (62 + 110 * Math.exp(-t * 38)) / sr; a[i] += 0.7 * Math.sin(ph) * Math.exp(-t * 7) * Math.min(1, t / 0.0015) } add(a, lp(noise(sr * 0.09 | 0, r, i => Math.exp(-i / sr / 0.016)), 1900, sr), 1.1) })
    case 'crash': return make(1.5, (a, n) => { add(a, hp(noise(n, r, i => Math.exp(-i / sr * 3.6)), 4200, sr), 0.34); for (const f of [3170, 4210, 5630, 7350]) for (let i = 0; i < n; i++) a[i] += 0.025 * Math.sin(TAU * f * i / sr + f) * Math.exp(-i / sr * 4.5) })
    case 'riser': return make(1.62, (a, n) => { const w = noise(n, r, () => 1); let ph = 0, lo = 0, bd = 0; for (let i = 0; i < n; i++) { const u = i / n, f = 2 * Math.sin(Math.PI * Math.min(0.2, (300 + 5000 * u ** 2.2) / sr)); lo += f * bd; const h = w[i] - lo - 0.45 * bd; bd += f * h; ph += (140 * 2 ** (u * 2.6)) / sr; const x = ph % 1; a[i] = (bd * 0.26 + (x * 2 - 1) * 0.07 * (0.6 + 0.4 * Math.sin(TAU * (6 + 14 * u) * i / sr))) * u ** 1.6 * 1.4 } })
    case 'heart': return make(0.42, (a, n) => { for (const [t0, g] of [[0, 0.95], [0.16, 0.6]]) { let ph = 0; for (let i = t0 * sr | 0; i < n; i++) { const t = i / sr - t0; ph += TAU * (44 + 30 * Math.exp(-t * 30)) / sr; a[i] += g * Math.sin(ph) * Math.exp(-t * 17) * Math.min(1, t / 0.006) } } })
    case 'coin': return make(0.16, (a, n) => { for (const [f, g, d] of [[3951, 0.26, 32], [5274, 0.2, 40], [7902, 0.08, 60]]) for (let i = 0; i < n; i++) { const t = i / sr; a[i] += g * Math.sin(TAU * f * 1 * t) * Math.exp(-t * d) * Math.min(1, t / 0.0008) } })
    case 'fan1': return make(1.7, a => brass(a, sr, [[0, 0.13, [293.7, 440]], [0.13, 0.13, [370, 554.4]], [0.26, 0.13, [440, 659.3]], [0.39, 1.25, [293.7, 440, 587.3, 740, 880]]]))
    case 'fan2': return make(3.9, a => brass(a, sr, [[0, 0.14, [293.7, 440]], [0.14, 0.14, [370, 554.4]], [0.28, 0.14, [440, 659.3]], [0.42, 0.62, [293.7, 587.3, 740, 880]], [1.04, 0.42, [392, 493.9, 784, 987.8]], [1.46, 0.42, [440, 554.4, 880, 1108.7]], [1.88, 1.95, [293.7, 440, 587.3, 740, 880, 1174.7]]]))
    case 'cloth': return make(2, (a, n) => { const w = noise(n, r, () => 1), f = sr * 0.05 | 0; a.set(w); for (let i = 0; i < f; i++) a[n - 1 - i] = a[n - 1 - i] * (i / f) + w[f - 1 - i] * (1 - i / f) })
  }
}
// 「激アツ」版のために作った音(sound/make.py)。ファイルで渡す: use(name, [AudioBuffer])。数字は大きさ
export const MADE = {rumble: 0.33, don: 1.25, heart2: 0.6, zing: 0.55, up0: 0.38, up1: 0.42, up2: 0.48, up3: 0.55, up4: 0.65, jingle: 0.8, fan2x: 0.95, fan3x: 1, fan4x: 1.05, roll: 0.75, charge: 0.7, fall: 0.6, jara: 0.35,
  kyuin: 0.6, puchun: 0.7, don2: 1.15, rumble2: 0.32, jara2: 0.5, fan2b: 1, fan3b: 1.1, fan4b: 1.2,
  bed0: 0.4, bed1: 0.42, puchun3: 0.7, don3: 1.6, kyuins: 0.6, fan0c: 0.85, fan1c: 0.9, fan2c: 0.95, fan3c: 1, fan4c: 1}
// 土台と曲は1つだけ鳴らす。次が始まるか、プチュンで切れる
const ONE = new Set(['bed0', 'bed1', 'fan0c', 'fan1c', 'fan2c', 'fan3c', 'fan4c']), CUTS = new Set([...ONE, 'puchun3'])   // 2段目は2組目の音
export const LEVELS_OF = () => LEVEL
export const VOICES = {chip: 7, felt: 6, tick: 6, flick: 5, slap: 5, snap: 5, boom: 1, shimmer: 1, step: 1, swish: 1, slam: 2, crash: 1, riser: 1, heart: 1, coin: 2, fan1: 1, fan2: 1}
const LEVEL = {chip: 0.75, felt: 0.8, tick: 0.55, flick: 0.35, slap: 0.45, snap: 0.6, boom: 0.8, shimmer: 0.5, step: 0.6, swish: 0.7, slam: 0.85, crash: 0.6, riser: 0.6, heart: 0.55, coin: 0.5, fan1: 1.5, fan2: 1.6}
const COOL = {chip: 0.009, felt: 0.012, tick: 0.02, flick: 0.04, slap: 0.02, snap: 0.08, boom: 0.2, shimmer: 0.5, step: 0.05, swish: 0.1, slam: 0.08, crash: 0.2, riser: 0.2, heart: 0.1, coin: 0.018, fan1: 0.5, fan2: 0.5}      // 同じ音を続けて鳴らすまでの間
const LONG = new Set(['step', 'riser', 'fan1', 'fan2', 'shimmer', 'boom', 'heart'])
for (const n in MADE) { LEVEL[n] = MADE[n]; COOL[n] = 0.1; LONG.add(n) }
export const SOFT = x => { const a = Math.min(1, Math.abs(x)); return Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35)) }
export const MAX_VOICES = 24
export class Synth {
  // out を渡すと、その先(ゲームの効果音の音量)につなぐ
  // only に名前を並べると、その音だけを作る(卓では演出の音だけを使う)
  constructor(ctx, out = ctx.destination, seed = 51, only = null) {
    this.ctx = ctx; this.r = rng(seed); this.live = 0; this.last = {}; this.bank = {}; this.turn = {}
    this.bus = ctx.createGain(); this.bus.gain.value = 1.5; this.comp = ctx.createDynamicsCompressor()
    for (const [k, v] of [['threshold', -11], ['knee', 10], ['ratio', 5], ['attack', 0.002], ['release', 0.12]]) this.comp[k].value = v
    this.bus.connect(this.comp); let last = this.comp
    if (ctx.createWaveShaper) { const w = ctx.createWaveShaper(); w.curve = Float32Array.from({length: 2049}, (_, i) => SOFT(i / 1024 - 1)); this.comp.connect(w); last = w }   // 大きい音の頭が割れないように丸める
    last.connect(out)
    this.longs = []; this.lead = new Map()
    const buf = (n, s) => { const d = render(n, ctx.sampleRate, s), b = ctx.createBuffer(1, d.length, ctx.sampleRate); b.getChannelData(0).set(d); return b }
    for (const n of only || Object.keys(VOICES)) this.bank[n] = Array.from({length: VOICES[n]}, (_, i) => buf(n, 1000 + i * 77 + n.length * 13))
    if (only) return
    const src = ctx.createBufferSource(); src.buffer = buf('cloth', 0x51a7); src.loop = true
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'bandpass'; this.filter.frequency.value = 1200; this.filter.Q.value = 1.4
    this.rub = ctx.createGain(); this.rub.gain.value = 0; src.connect(this.filter); this.filter.connect(this.rub); this.rub.connect(this.bus); src.start()
  }
  use(name, buffers) { this.bank[name] = buffers; for (const b of buffers) { const d = b.getChannelData?.(0); let i = 0; while (d && i < d.length && Math.abs(d[i]) < 0.003) i++; this.lead.set(b, Math.max(0, (d ? i : 0) / b.sampleRate - 0.002)) } }   // 圧縮で頭に付いた無音は飛ばす
                              // 録音した音に差し替える
  volume(v) { this.bus.gain.setTargetAtTime(v * 1.5, this.ctx.currentTime, 0.02) }
  // v 強さ 0〜1、pan -1〜1。同時に鳴る数は24まで。小さい音から省く
  play(name, {v = 1, pan = 0, delay = 0, rate = 1} = {}) {
    const c = this.ctx, t = c.currentTime + delay, list = this.bank[name]
    if (!list || v < 0.004 || this.live >= MAX_VOICES || this.live >= MAX_VOICES * 0.75 && v < 0.12 || Math.abs(t - (this.last[name] ?? -9)) < COOL[name]) return false
    this.last[name] = t; if (CUTS.has(name)) this.hush(t, name === 'puchun3' ? 0.01 : 0.12)
    // 同じ録音が続かないように順に回す
    const k = this.turn[name] = ((this.turn[name] ?? 0) + 1 + (this.r() * (list.length - 1) | 0)) % list.length
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = list[k]; s.playbackRate.value = rate * (LONG.has(name) ? 1 : 0.97 + this.r() * 0.06); g.gain.value = LEVEL[name] * v ** 0.8
    let end = g; if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); end = p }
    s.connect(g); end.connect(this.bus); this.live++; s.onended = () => { this.live--; end.disconnect() }; s.start(t, this.lead.get(list[k]) || 0); if (ONE.has(name)) this.one = {s, g}; if (LONG.has(name)) { this.longs.push(s); if (this.longs.length > 8) this.longs.shift() } return true
  }
  hush(t, sec) { const o = this.one; if (!o) return; this.one = null; o.g.gain.setTargetAtTime(0, t, sec / 3); try { o.s.stop(t + sec * 2) } catch {} }
  // 布をこする音。速さ mm/s に合わせて大きさと高さをなめらかに変える(0 で静か)
  slide(kind, speed) {
    const n = clamp(speed / 1800), t = this.ctx.currentTime, card = kind === 'card'
    this.rub.gain.setTargetAtTime(n < 0.006 ? 0 : (card ? 0.16 : 0.22) * n, t, 0.02)
    this.filter.frequency.setTargetAtTime(card ? 900 + 2200 * n : 420 + 1100 * n, t, 0.02)
  }
  // 演出を飛ばしたとき、長い音を止める
  cut() { for (const s of this.longs) try { s.stop() } catch {} ; this.longs = [] }
  quiet() { this.rub?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02) }
}
