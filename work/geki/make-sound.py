# 「激アツ」版の音を計算だけで作る。使い方: python3 make.py 出力フォルダ   (numpy と ffmpeg を使う)
# 節・音色・組み立てはすべてこのために作ったもの。録音・素材集・実在の遊技機の音は使っていない。
# 低音は 40〜60Hz の芯に、その倍音(90〜500Hz)を重ねる。小さなスピーカーでは倍音から低い音を感じられる。
import sys, subprocess, numpy as np
SR = 48000; TAU = 2 * np.pi; R = np.random.default_rng(9)
T = lambda s: np.arange(int(s * SR)) / SR
def filt(x, lo=None, hi=None, order=2):                      # なだらかな帯域フィルター(FFT、位相ずれなし)
    n = len(x); X = np.fft.rfft(x, n * 2); f = np.fft.rfftfreq(n * 2, 1 / SR) + 1e-9; g = np.ones_like(f)
    if lo: g /= np.sqrt(1 + (lo / f) ** (2 * order))
    if hi: g /= np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(X * g)[:n]
noise = lambda n: R.standard_normal(n)
def put(a, b, t=0, g=1.0, pan=0.0):                          # a は左右2列
    i = int(t * SR); m = min(len(b), len(a) - i)
    if m <= 0: return
    b = b[:m]; b = np.stack([b, b], 1) * [np.sqrt((1 - pan) / 2) * 1.414, np.sqrt((1 + pan) / 2) * 1.414] if b.ndim == 1 else b
    a[i:i + m] += b * g
def sweep(f): return TAU * np.cumsum(f) / SR
def verb(a, sec=1.4, mix=0.18, lo=180, hi=6500):             # 広い部屋の響き
    n = int(sec * SR); t = np.arange(n) / SR; out = a.copy()
    for c in range(2):
        ir = filt(noise(n), lo, hi) * np.exp(-t * 6.9 / sec) * np.minimum(1, t / 0.012); ir /= np.sqrt((ir ** 2).sum()); N = len(a) + n
        out[:, c] += mix * np.fft.irfft(np.fft.rfft(a[:, c], N) * np.fft.rfft(ir, N))[:len(a)]
    return out
def excite(x, g=1.0, lo=230, hi=1300, cut=170, drive=9):      # 低い音から倍音を作って足す。小さなスピーカー用
    l = filt(x, None, cut, 3); l = l / (np.abs(l).max() + 1e-9) * drive; return x + g * filt(np.tanh(l + .35) - np.tanh(.35), lo, hi, 2)
# ---- 部品 ----
def kick(sec=0.5, top=190, low=44, fall=26, d=6, drive=2.2):
    t = T(sec); s = np.sin(sweep(low + (top - low) * np.exp(-t * fall))) * np.exp(-t * d) * np.minimum(1, t / 0.0008)
    s = excite(np.tanh(s * drive) / np.tanh(drive), .55); return s + 0.5 * filt(noise(len(t)) * np.exp(-t * 260), 1200, 9000)
def don(sec=1.9):                                            # 開く瞬間の「ドン」: 低い芯+太鼓の皮+部屋
    t = T(sec); core = np.tanh(3.0 * np.sin(sweep(41 + 120 * np.exp(-t * 21))) * np.exp(-t * 2.7)); skin = sum(g * np.sin(TAU * f * t * (1 + 0.05 * np.exp(-t * 30))) * np.exp(-t * d) for f, g, d in [(92, 1, 6), (147, .8, 8), (211, .6, 11), (289, .4, 15), (388, .3, 20)])
    hit = filt(noise(len(t)) * np.exp(-t * 55), 250, 5200); low = filt(noise(len(t)) * np.exp(-t * 5), 40, 190) * 2.2
    m = excite(0.85 * core + 0.55 * skin + 0.4 * low, 1.5, 230, 1500) + 0.75 * hit + .5 * filt(noise(len(t)) * np.exp(-t * 11), 220, 1100); a = np.stack([m, m], 1); return verb(a, 1.8, 0.24, 90, 3800)
def saw(f, t, H=24, br=1.0): return sum(np.sin(TAU * f * h * t + h * .7) / h * br ** (h - 1) for h in range(1, max(2, min(H, int(9000 / f)) + 1)))
def brass(f, sec, g=1.0):                                    # 金管の1音: 3本を少しずらす。出だしが明るい
    t = T(sec + 0.14); e = np.minimum(1, t / 0.012) * np.where(t < sec, 1 - 0.25 * t / max(sec, .01), 0.75 * np.clip(1 - (t - sec) / 0.14, 0, 1)); vib = 1 + 0.003 * np.sin(TAU * 5.6 * t) * np.clip((t - .2) * 3, 0, 1); out = np.zeros((len(t), 2))
    for d, pan in [(0.994, -.7), (1, 0), (1.006, .7)]:
        ph = sweep(f * d * vib); y = np.zeros(len(t))
        for h in range(1, min(18, int(9000 / f)) + 1): y += np.sin(ph * h) / h * np.exp(-(h - 1) * (0.10 + 0.35 * (1 - np.exp(-t * 7))))
        put(out, y * e, 0, 0.34 * g, pan)
    return out
def bell(f, sec=0.5, g=1.0, d=9):                            # きらきらした電子音のベル
    t = T(sec); return g * np.exp(-t * d) * np.minimum(1, t / 0.0012) * (np.sin(TAU * f * t + 1.6 * np.exp(-t * 18) * np.sin(TAU * f * 3.01 * t)) + 0.28 * np.sin(TAU * f * 2 * t) * np.exp(-t * 10))
def bass(f, sec):                                            # 低音の線: 倍音つき
    t = T(sec); e = np.minimum(1, t / 0.004) * np.clip((sec - t) / 0.02, 0, 1); return np.tanh(1.7 * (np.sin(TAU * f * t) + 0.55 * saw(f, t, 10, .82))) * e * (0.7 + 0.3 * np.exp(-t * 14))
def snare(sec=0.2): t = T(sec); return filt(noise(len(t)) * np.exp(-t * 24), 900, 9500) * 0.8 + 0.5 * np.sin(sweep(190 + 90 * np.exp(-t * 60))) * np.exp(-t * 26)
def crash(sec=2.2):
    t = T(sec); a = np.stack([filt(noise(len(t)), 3200, 15000) for _ in range(2)], 1) * (np.exp(-t * 2.6) * np.minimum(1, t / .001))[:, None]; m = sum(np.sin(TAU * f * t + f) for f in (3170, 4213, 5630, 7351, 9120)) * np.exp(-t * 4) * .1; return a * .42 + m[:, None]
def kyuin(sec=0.46, f0=520, f1=3300, g=1.0):                 # 「キュイーン」と駆け上がる音
    t = T(sec); u = t / sec; f = f0 * (f1 / f0) ** (u ** 0.75); p = sweep(f); y = np.sin(p + 2.4 * (1 - u) * np.sin(p * 2)) + 0.45 * np.sin(p * 1.5) + 0.3 * np.sin(p * 2.005); return y * np.minimum(1, t / .006) * np.clip((1 - u) / .12, 0, 1) * (0.75 + 0.25 * np.sin(TAU * 34 * t)) * g
def balls(sec, rate0, rate1, seed=3):                        # 玉が流れる「ジャラジャラ」: 小さな金属の当たりをたくさん
    r = np.random.default_rng(seed); a = np.zeros((int(sec * SR), 2)); t = 0.0
    while t < sec - .06:
        f = r.uniform(2600, 5200); x = T(.05); y = (np.sin(TAU * f * x) + .6 * np.sin(TAU * f * 1.63 * x) + .35 * np.sin(TAU * f * 2.41 * x)) * np.exp(-x * r.uniform(70, 130)); put(a, y, t, r.uniform(.25, 1) * .3, r.uniform(-.8, .8)); u = t / sec; t += r.exponential(1 / (rate0 + (rate1 - rate0) * u))
    return a
N = {k: 440 * 2 ** ((m - 69) / 12) for m in range(24, 109) for k in [m]}
# ---- 鳴らす音 ----
def out_rumble(sec=2.86):                                    # 地鳴り: だんだん大きく高くなり、暗転でぴたっと止まる
    t = T(sec); u = t / sec; f = 38 * 2 ** (u * 0.55); trem = 0.72 + 0.28 * np.sin(sweep(5 + 11 * u ** 1.5)); sub = np.tanh(2.6 * np.sin(sweep(f)) * trem); grow = sum(np.sin(sweep(f * h * (1 + .004 * np.sin(TAU * (.7 + .3 * h) * t)))) / h ** .55 for h in range(2, 11))
    rock = filt(noise(len(t)), 45, 260) * trem; hiss = filt(noise(len(t)), 700, 3200) * u ** 2.5
    m = (0.62 * sub + 0.24 * grow * trem + 0.5 * rock * 1.6 + 0.2 * hiss); m = excite(m, .85) * (0.16 + 0.84 * u ** 1.4) * np.minimum(1, t / .15) * np.clip((sec - t) / .03, 0, 1); a = np.stack([m, m], 1); a[:, 0] += .1 * filt(noise(len(t)), 60, 400) * u; a[:, 1] += .1 * filt(noise(len(t)), 60, 400) * u; return a
def out_don(): return don()
def out_heart():                                             # 心臓: 芯と、スピーカーで聞こえる 90〜250Hz
    a = np.zeros((int(.5 * SR), 2))
    for t0, g in ((0, 1), (.17, .7)): t = T(.3); put(a, excite(np.tanh(2.4 * np.sin(sweep(48 + 60 * np.exp(-t * 34))) * np.exp(-t * 13)), 1.1, 200, 800) + .35 * np.sin(TAU * 126 * t) * np.exp(-t * 24), t0, g)
    return a
def out_zing():                                              # カットイン: 刃が抜けるような音+低い当たり
    a = np.zeros((int(1.3 * SR), 2)); t = T(.17); w = filt(noise(len(t)), 1200, 9000) * (t / .17) ** 2.2; put(a, w, 0, .5, -.4); put(a, kick(.7, 170, 46, 24, 5, 2.8), .165, .95)
    t = T(1.1); m = sum(g * np.sin(TAU * f * t + f) * np.exp(-t * d) for f, g, d in ((1870, .5, 5), (2793, .6, 6), (4021, .5, 7), (5877, .4, 9), (8130, .25, 12))); put(a, m, .165, .3, .25); put(a, crash(1.1), .165, .35); return verb(a, 1.0, .15)
def out_up(i):                                               # 色が上がる音(青→虹): 和音が1段ずつ高く、低い当たりも強くなる
    a = np.zeros((int(.95 * SR), 2)); root = [52, 55, 57, 59, 64][i]; g = .62 + .09 * i
    for k, n in enumerate((0, 7, 12, 16 if i > 1 else 15)): put(a, brass(N[root + n], .16, .42), 0, g * .8); put(a, bell(N[root + n + 12], .7, .3, 6), .006 * k, g, (-.5, .5)[k % 2])
    put(a, kick(.4, 170, 50, 26, 8, 2.4), 0, .55 + .08 * i); put(a, kyuin(.2 + .05 * i, 500 + 90 * i, 1500 + 520 * i, .16 + .035 * i), .02, 1); 
    if i > 2: put(a, crash(.8), 0, .3 + .15 * (i - 3))
    return verb(a, .9, .14)
def seq(a, notes, t0, beat, f): [f(a, t0 + b * beat, n, l * beat) for b, l, n in notes]
def groove(a, t0, bars, beat, roots, g=1.0):                 # 太鼓と低音。16分のきらきらも
    for b in range(int(bars * 4)):
        put(a, kick(.3, 165, 50, 26, 9, 2.6), t0 + b * beat, .72 * g); r = roots[min(len(roots) - 1, b // 2)]
        for k in (0, .5): put(a, bass(N[r + (12 if k else 0)], beat * .46), t0 + (b + k) * beat, .30 * g)
        if b % 2: put(a, snare(), t0 + b * beat, .5 * g)
        for k in range(4): put(a, filt(noise(1500) * np.exp(-np.arange(1500) / 260), 6000), t0 + (b + k / 4) * beat, .13 * g, .3); arp = (0, 7, 12, 16, 19, 24, 19, 16); put(a, bell(N[r + 36 + arp[(b * 4 + k) % 8]], .22, .3, 13), t0 + (b + k / 4) * beat, .5 * g, -.6 if k % 2 else .6)
def lead(a, t, n, l): put(a, brass(N[n], l * .9, .5), t); put(a, brass(N[n - 5], l * .9, .26), t); put(a, bell(N[n + 12], .5, .22, 6), t)
def chord(a, t, ns, l, g=.5): [put(a, brass(N[n], l, g), t) for n in ns]
def out_jingle():                                            # 段階1: 短い上がり
    a = np.zeros((int(1.5 * SR), 2)); b = .1
    for k, n in enumerate((64, 68, 71, 76)): put(a, bell(N[n + 12], .5, .5, 6), k * b, .8, (-.4, .4)[k % 2]); put(a, brass(N[n], b * .9, .45), k * b)
    chord(a, 4 * b, (52, 64, 68, 71, 76), .42, .4); put(a, kick(.5), 4 * b, .8); put(a, crash(1), 4 * b, .4); return verb(a, 1, .16)
def out_fan(tier):                                           # 段階2・3・4。同じ主題を、強いほど長く厚く
    beat = 60 / 168; bars, tail = {2: (1, 1.0), 3: (1.5, 1.2), 4: (2, 1.6)}[tier]; L = bars * 4 * beat; a = np.zeros((int((L + tail) * SR), 2)); roots = {2: [40, 45], 3: [40, 45, 47], 4: [40, 48, 45, 47]}[tier]
    groove(a, 0, bars, beat, roots, .85 + .08 * (tier - 2)); put(a, crash(), 0, .55)
    m = {2: [(0, .33, 71), (.33, .33, 71), (.67, .33, 71), (1, 1, 76), (2, .5, 73), (2.5, .5, 76), (3, 1, 80)], 3: [(0, .33, 71), (.33, .33, 71), (.67, .33, 71), (1, 1, 76), (2, .5, 73), (2.5, .5, 76), (3, 1, 80), (4, .5, 78), (4.5, .5, 80), (5, .5, 83), (5.5, .5, 85)], 4: [(0, .33, 71), (.33, .33, 71), (.67, .33, 71), (1, 1, 76), (2, .5, 76), (2.5, .5, 79), (3, 1, 84), (4, .5, 81), (4.5, .5, 85), (5, 1, 81), (6, .33, 83), (6.33, .33, 83), (6.67, .33, 83), (7, .5, 85), (7.5, .5, 87)]}[tier]
    seq(a, m, 0, beat, lead); [put(a, snare(.12), L - beat + k * beat / 6, .22 + .06 * k) for k in range(6)]
    chord(a, L, (40, 52, 59, 64, 68, 71, 76, 80, 83, 88), tail - .35, .3); d = don(tail); put(a, d, L, .6); put(a, crash(tail), L, .7); [put(a, bell(N[88 + (0, 4, 7, 12, 16, 12, 7, 4)[k % 8]], .4, .3, 8), L + k * .055, .5, (-.7, .7)[k % 2]) for k in range(int((tail - .4) / .055))]
    if tier > 2: put(a, balls(L + tail - .3, 20, 70), 0, .42)
    return verb(a, 1.5, .16)
def out_roll(sec=1.4):                                       # 「奇跡」の前: 太鼓の連打+駆け上がり。役名の瞬間で切れる
    a = np.zeros((int(sec * SR), 2)); t = 0
    while t < sec - .04: u = t / sec; put(a, kick(.22, 230, 74, 40, 15, 2), t, .2 + .42 * u, .25 * np.sin(t * 40)); put(a, snare(.1), t, .08 + .3 * u * u); t += .085 - .04 * u
    x = T(sec); u = x / sec; m = sum(np.sin(sweep(110 * 2 ** (u * 2) * d)) for d in (1, 1.5, 2.01, 3.02, 4)) * u ** 1.6 * .13; put(a, m * np.clip((sec - x) / .02, 0, 1), 0, 1); put(a, kyuin(.5, 420, 3600, .34), sec - .52, 1); return a
def out_charge(sec=0.52):                                    # オールイン: 一気にためる
    x = T(sec); u = x / sec; f = 46 * 2 ** (u * 1.6); m = np.tanh(2 * np.sin(sweep(f))) * .5 + .3 * sum(np.sin(sweep(f * h)) / h ** .6 for h in range(2, 9)) + .4 * filt(noise(len(x)), 300, 5000) * u; m *= u ** 1.5 * np.clip((sec - x) / .015, 0, 1); return np.stack([m, m], 1)
def out_fall():                                              # 負け: 低く静かに落ちて終わる
    t = T(1.0); f = 98 * 2 ** (-t * .9); m = sum(np.sin(sweep(f * h)) / h for h in (1, 2, 3, 4)) * np.exp(-t * 3.4) * np.minimum(1, t / .03); return verb(np.stack([m, m], 1) * .5, 1, .2)
SOUNDS = dict(rumble=out_rumble, don=out_don, heart2=out_heart, zing=out_zing, **{f'up{i}': (lambda i=i: out_up(i)) for i in range(5)}, jingle=out_jingle, fan2x=lambda: out_fan(2), fan3x=lambda: out_fan(3), fan4x=lambda: out_fan(4), roll=out_roll, charge=out_charge, fall=out_fall, jara=lambda: balls(1.6, 25, 95, 8))
PEAK = dict(rumble=.8, heart2=.75, roll=.8, charge=.7, fall=.45, jara=.5)
if __name__ == '__main__':
    d = sys.argv[1]
    for k, f in SOUNDS.items():
        a = f(); a = np.stack([filt(a[:, c], 32) for c in range(2)], 1); p = np.abs(a).max(); a = np.tanh(a / p * 1.5) / np.tanh(1.5) * PEAK.get(k, .92); n = min(len(a), 480); a[-n:] *= np.linspace(1, 0, n)[:, None]
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'pcm_s16le', f'{d}/{k}.wav'], input=a.astype('<f4').tobytes(), check=True)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f'{d}/{k}.wav', '-c:a', 'libmp3lame', '-b:a', '112k', f'{d}/{k}.mp3'], check=True)
        m = a.mean(1); rms = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9); print(f'{k:8s} {len(a) / SR:.2f}秒 全体 {rms(m):6.1f}dB  低音(〜120Hz) {rms(filt(m, None, 120, 4)):6.1f}  iPhoneのスピーカーを想定(250Hz〜) {rms(filt(m, 250, None, 2)):6.1f}')
