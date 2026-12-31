// チップとカードの動きで使う寸法と定数。長さは mm、時間は秒、角度はラジアン。
// 値は本人の実装指示(specs/motion/本人の実装指示-原文(2026-12-25).md)の 2 と 3 のとおり。
export const DEG = Math.PI / 180
export const G = 9810                       // 重力 mm/s²
export const CHIP = {R: 19.5, D: 39, H: 3.3, MASS: 10}
export const CARD = {W: 63.5, L: 88.9, T: 0.3, MASS: 1.75}
export const E_FELT = 0.32                  // チップがフェルトで弾む強さ

// 今の卓の単位(table.js の R=.255 がチップの半径)への換算。組み込みのときに掛ける
export const UNIT_PER_MM = 0.255 / 19.5

export const TOSS = {
  y0: 80, vy0: 950,                         // 手を離す高さと上向きの初速
  Ts: 0.28, alpha0: 12 * DEG, pow: 1.8,     // 縁で回りながら止まる(オイラーの円盤型)
  omega0: 2 * Math.PI * 6, k: 0.92,
}
export const PUSH = {
  T: 0.52, accel: 0.35, coast: 0.25,        // 加速・等速・減速の割合(残り 0.40 が一定の減速)
  shear: [1.5, 4.0], decel: [1000, 4500],   // 減速度 mm/s² → いちばん上の前方ずれ mm
  jitter: 0.5, collapseFrom: 12,
}
export const RIFFLE = {
  gap: 2, lift: 0.7, dxPow: 1.3, theta0: 18 * DEG, thetaPow: 1.8,
  delay: [0.015, 0.020], jitter: 0.3, clear: 0.49,
  prep: 0.14, weave: 0.30, hold: 0.09, cut: 0.30, pause: [0.25, 1.1], settle: 0.16,
}
