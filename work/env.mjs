// NOIR 9 高精細クラブ環境マップ(IBL) & 外部 HDRI(.hdr / .exr) 取り込み口。
// 既定では外部ファイル不要で、クラブの頭上シャンデリア・壁面ブラケット灯・夜景窓・卓の緑フェルト照り返しを
// 真の HDR 輝度レンジ(0..14)で合成した正距円筒(Equirectangular)テクスチャを PMREM 化して適用する。
// 外部 HDRI は以下のいずれかで差し替え可能:
//   - URL パラメータ ?hdri=path/to/club.hdr (または .exr)
//   - localStorage.noirHdri = 'path/to/club.hdr'
//   - window.__noirLoadHdri(fileOrUrl)  (File / Blob / URL を直接取り込み)
//   - window.__noirResetHdri()          (高精細クラブ IBL へ戻す)
import * as T from 'three'
import {RGBELoader} from 'three/examples/jsm/loaders/RGBELoader.js'
import {EXRLoader} from 'three/examples/jsm/loaders/EXRLoader.js'

const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t) }
const gauss = (d, s) => Math.exp(-0.5 * (d / s) * (d / s))

/**
 * クラブ空間の HDR 正距円筒ピクセル(RGBA Float32, W x H)を純粋計算で生成する。
 * preset: 'club'(卓用: 暖色シャンデリア + 緑フェルト照り返し) / 'lounge'(更衣室用: ややニュートラルなスタジオ光)
 */
export function buildClubHdrData(W = 1024, H = 512, preset = 'club') {
  const data = new Float32Array(W * H * 4)
  const lounge = preset === 'lounge'
  // 8灯の壁ブラケット灯の方位角
  const sconces = Array.from({length: 8}, (_, i) => (i + 0.5) * (Math.PI * 2 / 8))

  for (let y = 0; y < H; y++) {
    // v=0 が天頂(+Y), v=1 が天底(-Y) (Three.js DataTexture flipY=false 準拠で y=0 は下端なので反転)
    const v = 1 - (y + 0.5) / H
    const theta = v * Math.PI           // 0 = +Y(天井), pi/2 = 水平, pi = -Y(床)
    const sinT = Math.sin(theta), cosT = Math.cos(theta)
    const dy = cosT

    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W
      const phi = (u - 0.5) * Math.PI * 2  // 0 = +Z, ±pi = -Z
      const dx = sinT * Math.sin(phi)
      const dz = sinT * Math.cos(phi)

      // 1. 深い暗部のベース環境(ネガティブフィルで漆・金属のコントラストを引き締める)
      let r = lounge ? 0.055 : 0.038
      let g = lounge ? 0.052 : 0.034
      let b = lounge ? 0.068 : 0.048

      // 2. 頭上シャンデリア(天頂付近のソフトな暖白リング + 中心コア)
      const zenithDist = Math.acos(clamp(dy, -1, 1))
      const core = gauss(zenithDist, lounge ? 0.34 : 0.24) * (lounge ? 5.2 : 6.8)
      const ring = gauss(zenithDist - 0.38, 0.075) * (lounge ? 3.8 : 5.4)
      // シャンデリアの6灯の輝きアクセント
      const bulbs = Math.pow(0.5 + 0.5 * Math.cos(phi * 6), 8) * gauss(zenithDist - 0.36, 0.065) * 6.5
      const topW = core + ring + bulbs
      r += topW * (lounge ? 1.0 : 1.08)
      g += topW * (lounge ? 0.94 : 0.88)
      b += topW * (lounge ? 0.84 : 0.62)

      // 3. 壁面の暖色ブラケット灯(水平より少し上 dy ~ 0.24)
      const sconceY = gauss(dy - 0.24, 0.11)
      if (sconceY > 1e-4) {
        let sSum = 0
        for (let k = 0; k < sconces.length; k++) {
          let dPhi = Math.abs(phi - (sconces[k] - Math.PI))
          if (dPhi > Math.PI) dPhi = Math.PI * 2 - dPhi
          sSum += gauss(dPhi, 0.085)
        }
        const sw = sconceY * sSum * (lounge ? 2.8 : 4.2)
        r += sw * 1.15
        g += sw * 0.72
        b += sw * 0.30
      }

      // 4. 夜景窓のクールなミッドナイトブルー(暖色との補色コントラストで金属エッジを際立たせる)
      const winY = smooth(-0.08, 0.05, dy) * (1 - smooth(0.42, 0.58, dy))
      if (winY > 1e-4) {
        const w1 = gauss(Math.atan2(dx + 0.55, -dz), 0.20)
        const w2 = gauss(Math.atan2(dx - 0.55, -dz), 0.20)
        const ww = winY * (w1 + w2) * (lounge ? 1.4 : 1.15)
        r += ww * 0.22
        g += ww * 0.42
        b += ww * 0.95
      }

      // 5. ラウンジ用の斜めサイドソフトボックス(更衣室で衣装と仮面の輪郭を綺麗に起こす)
      if (lounge) {
        const kL = gauss(Math.hypot(dx + 0.78, dy - 0.35, dz - 0.52), 0.42) * 3.6
        const kR = gauss(Math.hypot(dx - 0.82, dy - 0.15, dz - 0.45), 0.48) * 1.8
        r += kL * 1.05 + kR * 0.72
        g += kL * 0.96 + kR * 0.80
        b += kL * 0.85 + kR * 1.02
      }

      // 6. 下半球: 卓の深い緑フェルトからの照り返しバウンス(dy < 0)
      if (dy < 0.05) {
        const down = smooth(0.05, -0.45, dy)
        const centerPool = gauss(Math.hypot(dx, dz), 0.65)
        if (lounge) {
          r += down * 0.14; g += down * 0.11; b += down * 0.09
        } else {
          r += down * (0.04 + 0.06 * centerPool)
          g += down * (0.14 + 0.28 * centerPool)
          b += down * (0.10 + 0.18 * centerPool)
        }
      }

      const o = (y * W + x) * 4
      data[o] = r
      data[o + 1] = g
      data[o + 2] = b
      data[o + 3] = 1.0
    }
  }
  return {data, width: W, height: H}
}

export function createClubEnvTexture(renderer, preset = 'club') {
  const {data, width, height} = buildClubHdrData(256, 128, preset)
  const tex = new T.DataTexture(data, width, height, T.RGBAFormat, T.FloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.colorSpace = T.LinearSRGBColorSpace
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  const pm = new T.PMREMGenerator(renderer)
  pm.compileEquirectangularShader()
  const rt = pm.fromEquirectangular(tex)
  tex.dispose()
  pm.dispose()
  return rt
}

/**
 * 外部 HDRI (.hdr / .exr) の URL または File/Blob を読み込み、PMREM 環境マップとして scene に適用する。
 */
export async function loadExternalHdri(renderer, source) {
  let url = source, revoke = false, name = ''
  if (typeof Blob !== 'undefined' && source instanceof Blob) {
    url = URL.createObjectURL(source)
    revoke = true
    name = source.name || '.hdr'
  } else {
    name = String(source || '')
  }
  const isExr = /\.exr(\?|$)/i.test(name)
  const loader = isExr ? new EXRLoader() : new RGBELoader()
  try {
    const tex = await loader.loadAsync(url)
    tex.mapping = T.EquirectangularReflectionMapping
    const pm = new T.PMREMGenerator(renderer)
    pm.compileEquirectangularShader()
    const rt = pm.fromEquirectangular(tex)
    tex.dispose()
    pm.dispose()
    return rt
  } finally {
    if (revoke) URL.revokeObjectURL(url)
  }
}

function configuredHdriUrl() {
  try {
    const q = new URLSearchParams(location.search).get('hdri')
    if (q) return q
    return localStorage.noirHdri || ''
  } catch {
    return ''
  }
}

/**
 * シーンに高精細クラブ IBL を設定し、外部 HDRI 取り込み口(URL / localStorage / window.__noirLoadHdri)を登録する。
 */
export function setupClubEnvironment(renderer, scene, {preset = 'club', intensity = 0.65, onUpdate = () => {}} = {}) {
  let currentRT = null
  const gain = (() => {
    try { const v = parseFloat(localStorage.noirEnvGain); return Number.isFinite(v) ? clamp(v, 0.1, 3.0) : intensity } catch { return intensity }
  })()

  const applyRT = (rt, envIntensity = gain) => {
    const prev = currentRT
    currentRT = rt
    scene.environment = rt.texture
    scene.environmentIntensity = envIntensity
    prev?.dispose()
    onUpdate()
  }

  // 1. まず高精細クラブ IBL を即時適用(待ち時間ゼロ)
  applyRT(createClubEnvTexture(renderer, preset), gain)

  // 2. 外部 HDRI の取り込み関数を公開
  const load = async (source, envIntensity = gain) => {
    const rt = await loadExternalHdri(renderer, source)
    applyRT(rt, envIntensity)
    return rt
  }
  const reset = (envIntensity = gain) => {
    applyRT(createClubEnvTexture(renderer, preset), envIntensity)
  }

  if (typeof window !== 'undefined') {
    window.__noirLoadHdri = load
    window.__noirResetHdri = reset
  }

  // 3. ?hdri=... または localStorage.noirHdri が指定されていれば自動ロード
  const extUrl = configuredHdriUrl()
  if (extUrl) {
    load(extUrl).catch(e => console.warn('NOIR HDRI load fallback to club IBL:', e))
  }

  return {load, reset, dispose: () => { currentRT?.dispose(); currentRT = null }}
}
