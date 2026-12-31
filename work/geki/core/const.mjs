// チップとカードの動きで使う寸法と定数。長さは mm、時間は秒、角度はラジアン。
// 値は本人の実装指示(specs/motion/本人の実装指示-原文(2026-12-25).md)の 2 と 3 のとおり。
export const DEG = Math.PI / 180
export const G = 9810                       // 重力 mm/s²
// WSOP 公式規格: Paulson クレイチップ (直径 39mm / 厚さ 3.3mm / 質量 10g)
const CHIP_R = 19.5, CHIP_H = 3.3, CHIP_M = 10
export const CHIP = {
  R: CHIP_R, D: 39, H: CHIP_H, MASS: CHIP_M,
  AREA: Math.PI * CHIP_R * CHIP_R,                                   // 面の面積 mm² (約 1194.6)
  IZ: 0.5 * CHIP_M * CHIP_R * CHIP_R,                                // 軸まわり慣性モーメント g·mm²
  IXY: CHIP_M * (3 * CHIP_R * CHIP_R + CHIP_H * CHIP_H) / 12,        // 傾き軸の慣性モーメント g·mm²
  SPEC: 'WSOP',
}
// WSOP 公式規格: 100% プラスチック ポーカーサイズ札 (63.5×88.9×0.3mm / 質量 1.75g)
export const CARD = {W: 63.5, L: 88.9, T: 0.3, MASS: 1.75, AREA: 63.5 * 88.9}
export const AIR = {RHO: 1.225e-6}          // 空気密度 g/mm³ (1.225 kg/m³)
export const E_FELT = 0.27                  // 10g クレイチップのフェルト反発係数 (重厚な沈み込み)
export const FELT = {
  eChip: E_FELT, eCard: 0.08,               // フェルト反発係数 (チップ / カード)
  muChip: 0.39, muChipRoll: 0.035,          // クレイチップの滑り摩擦・転がり抵抗
  muCard: 0.36, cushionH: 14,               // カードの滑り摩擦・地面効果エアクッション高さ mm
}

// 今の卓の単位(table.js の R=.255 がチップの半径)への換算。組み込みのときに掛ける
export const UNIT_PER_MM = 0.255 / 19.5

export const TOSS = {
  y0: 80, vy0: 920,                         // 手を離す高さと上向きの初速 (10g クレイの重み)
  Ts: 0.30, alpha0: 10.5 * DEG, pow: 1.85,  // 縁で回りながら止まる(オイラーの円盤型)
  omega0: 2 * Math.PI * 6.5, k: 0.90,
}
export const PUSH = {
  T: 0.52, accel: 0.35, coast: 0.25,        // 加速・等速・減速の割合(残り 0.40 が一定の減速)
  shear: [1.5, 4.0], decel: [1000, 4500],   // 減速度 mm/s² → いちばん上の前方ずれ mm
  jitter: 0.5, collapseMin: 8, collapseFrom: 12, collapseChance: 0.32,
}
export const RIFFLE = {
  gap: 2, lift: 0.7, dxPow: 1.3, theta0: 18 * DEG, thetaPow: 1.8,
  delay: [0.015, 0.020], jitter: 0.3, clear: 0.49,
  prep: 0.14, weave: 0.30, hold: 0.09, cut: 0.30, pause: [0.25, 1.1], settle: 0.16,
}
