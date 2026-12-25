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
# ---- 2組目(もっと重く、もっとパチンコらしく)。どれも計算だけで作った、このための音 ----
def out_kyuin():                                             # 告知: 一気に駆け上がり、2つの高い音が震えながら残る。下に重い当たり
    a = np.zeros((int(1.7 * SR), 2)); t = T(1.5); up = .13; f = np.where(t < up, 760 * (2960 / 760) ** (np.minimum(t, up) / up) ** .7, 2960)
    for c, d in ((0, 0.0), (1, .011)):
        for k, g, h in ((1, 1, 0), (1.335, .62, .5), (2.003, .22, .9)):
            y = np.sin(sweep(f * k * (1 + .012 * np.sin(TAU * 15.5 * t + h) * (t > up))) + (1.9 * np.exp(-t * 7) + .25) * np.sin(sweep(f * k * 2))) * np.minimum(1, t / .003) * np.exp(-np.maximum(0, t - up) * (2.5 + k)); b = np.zeros((len(t), 2)); b[:, c] = y; put(a, b, d, .3 * g)
    put(a, kick(.6, 190, 47, 24, 6, 3), up - .01, .85); [put(a, bell(f, .5, .22, 7), up + .05 + i * .045, 1, (-.6, .6)[i % 2]) for i, f in enumerate((3520, 4186, 5274, 4186, 5274, 6272))]; return verb(a, 1.1, .2, 300)
def out_puchun(sec=.27):                                     # 暗転: 画面が消えるように、高い所から一気に落ちて、短く重く切れる
    t = T(sec); f = 70 + 2700 * np.exp(-t * 46); p = sweep(f); y = np.tanh(2.2 * np.sin(p + .8 * np.sin(p * 2))) * np.exp(-t * 9); y += .7 * filt(noise(len(t)) * np.exp(-t * 130), 1500, 11000) + .35 * filt(noise(len(t)), 2500, 9000) * (np.sin(TAU * 60 * t) > .2) * np.exp(-t * 20)
    y += excite(np.tanh(3 * np.sin(sweep(52 + 90 * np.exp(-t * 40)))) * np.exp(-t * 8), .9) * .9; y *= np.clip((sec - t) / .02, 0, 1); return np.stack([y, y], 1)
def out_don2(sec=2.7):                                       # 開く瞬間: 太鼓2発ぶんの厚み+どこまでも落ちていく低音
    t = T(sec); fall = np.tanh(3.4 * np.sin(sweep(31 + 26 * np.exp(-t * 1.3) + 130 * np.exp(-t * 24)))) * np.exp(-t * 1.55); a = np.stack([excite(fall, 1.7, 180, 1200, 150, 12)] * 2, 1) * .8
    d = don(sec); put(a, d, 0, .55); put(a, kick(.5, 240, 58, 30, 7, 3.4), 0, .4); put(a, crash(1.6), 0, .16)
    wood = sum(g * np.sin(TAU * f * t * (1 + .06 * np.exp(-t * 40))) * np.exp(-t * k) for f, g, k in ((176, 1, 9), (263, .8, 12), (351, .6, 15), (529, .4, 22))); put(a, wood, 0, .42); return verb(a, 1.9, .2, 80, 3200)
def out_rumble2(sec=2.86):                                   # 地鳴り: 今の地鳴りに、だんだん速くなる「ドッ、ドッ」を重ねる
    a = out_rumble(sec) * .8; t = 0.0; gap = .46
    while t < sec - .12: u = t / sec; put(a, kick(.34, 150 + 60 * u, 42 + 14 * u, 25, 8, 3), t, .42 + .5 * u); t += gap; gap = max(.09, gap * .84)
    n = int(.03 * SR); a[-n:] *= np.linspace(1, 0, n)[:, None]; return a
def out_jara2(sec=2.5):                                      # 獲得: 玉が受け皿へなだれ込む。金属の粒+皿が鳴る低めの音
    a = balls(sec, 45, 150, 21) * .9; r = np.random.default_rng(5); t = 0.0
    while t < sec - .1: x = T(.07); f = r.uniform(620, 1500); put(a, (np.sin(TAU * f * x) + .5 * np.sin(TAU * f * 2.32 * x)) * np.exp(-x * r.uniform(60, 110)), t, r.uniform(.1, .32), r.uniform(-.7, .7)); t += r.exponential(1 / 55)
    x = T(sec); tray = filt(noise(len(x)), 220, 700) * .28 * (.6 + .4 * np.sin(TAU * 11 * x + np.sin(TAU * 3 * x))); put(a, tray, 0, 1); return a * np.minimum(1, x / .05)[:, None] * (np.clip((sec - x) / .7, 0, 1) ** 1.3)[:, None]
def out_fanb(tier):                                          # 大当たり: 今の曲の下に、頭の「ドドン」と太い低音を足す
    a = out_fan(tier); beat = 60 / 168; L = {2: 4, 3: 6, 4: 8}[tier] * beat; p = np.abs(a).max(); a = a / p * .8; k = kick(.7, 210, 45, 22, 5, 3.4)
    for t0, g in ((0, .8), (beat * .33, .5), (L, 1)): put(a, k, t0, .6 * g)
    x = T(1.1); put(a, excite(np.tanh(3 * np.sin(sweep(34 + 40 * np.exp(-x * 2.2)))) * np.exp(-x * 2.4), 1.5, 180, 1100), L, .5); return a
# ---- 3組目: 曲のようにつながる土台(bed)、いちばん大きい don3、長い大当たり(fan0c〜4c)。節・伴奏はこのために作ったもの ----
B3 = .35                                                     # 土台の1拍。演出の色が上がる間隔(REACH.gap)と同じ
def duck(n, hits, depth=.6, back=.16):                        # 太鼓の瞬間だけ、ほかの音を引っこめる
    g = np.ones(n); t = np.arange(n) / SR
    for h in hits: g = np.minimum(g, 1 - depth * np.exp(-np.maximum(0, t - h) / back) * (t >= h - .004))
    return g[:, None]
def wide(f, sec, g=1.0, bright=6000, a=.006, rel=.08):        # 厚い電子の和音の1音: 少しずつ高さをずらした7本を左右に広げる
    t = T(sec + rel); out = np.zeros((len(t), 2)); e = np.minimum(1, t / a) * np.clip((sec + rel - t) / rel, 0, 1)
    for i, d in enumerate((-.011, -.007, -.003, 0, .003, .007, .011)): ph = (f * (1 + d) * t + i * .37) % 1; put(out, (2 * ph - 1) * e, 0, .16 * g, (i - 3) / 3.4 * (-1) ** i)
    return np.stack([filt(out[:, c], 110, bright) for c in range(2)], 1)
def clap(): x = T(.22); return filt(noise(len(x)) * (np.exp(-x * 26) + sum(np.exp(-np.maximum(0, x - d) * 300) * (x >= d) for d in (0, .011, .021))), 900, 6500) * .5
def hat(sec=.05): x = T(sec); return filt(noise(len(x)) * np.exp(-x * 90), 6500)
def taiko(f=78, g=1.0, sec=.9):                                # 大太鼓: 皮の重なり+胴+ばちの当たり
    t = T(sec); y = sum(k * np.sin(sweep(f * m * (1 + .5 * np.exp(-t * 34)))) * np.exp(-t * d) for m, k, d in ((1, 1, 4.6), (1.59, .6, 7), (2.14, .45, 9), (2.65, .3, 12), (3.6, .22, 16))); y = np.tanh(2.6 * y) + .8 * filt(noise(len(t)) * np.exp(-t * 70), 500, 4500); return excite(y, .8) * g
def out_bed0(sec=4.3):                                        # オールインの一撃のあと: 低い刻みと、じわじわ開いていく和音
    n = int(sec * SR); d = np.zeros((n, 2)); m = np.zeros((n, 2)); hits = np.arange(0, sec - .1, B3)
    for i, h in enumerate(hits):
        put(d, kick(.32, 175, 50, 26, 8, 3), h, .8); u = i / len(hits); r = 40 + (0, 0, 0, 1, 3, 3, 1, 1, 0, 0, 3, 5, 6)[i % 13]
        for k in range(4): put(m, bass(N[r + (12 if k == 2 else 0)], B3 * .24), h + k * B3 / 4, (.5, .28, .42, .3)[k]); put(d, hat(), h + k * B3 / 4, .16 + .16 * u, (-.4, .4)[k % 2])
        if i % 2: put(d, clap(), h, .35 + .35 * u)
        for q in (52, 59, 64, 67): put(m, wide(N[q + (r - 40)], B3 * .42, .5, 700 + 3600 * u), h + B3 / 2, .5)
    a = d + m * duck(n, hits); a *= np.minimum(1, .55 + .45 * np.arange(n) / n)[:, None]; e = np.clip((sec - np.arange(n) / SR) / .5, 0, 1); return verb(a, .8, .1) [:n] * e[:, None]
def out_bed1(sec=3.0):                                        # 最後の1枚: 1拍ごとに高くなり、最後は連打。プチュンの直前でぴたっと切れる
    n = int(sec * SR); d = np.zeros((n, 2)); m = np.zeros((n, 2)); t0 = 1.18 - 3 * B3; roots = (40, 40, 40, 40, 43, 45, 47, 50, 52); hits = [t0 + i * B3 for i in range(9)]; fast = [h + B3 / 2 for h in hits[5:8]] + [hits[8] - B3 / 4]
    for i, h in enumerate(hits):
        u = i / 8; r = roots[i]; put(d, kick(.32, 185, 50, 26, 8, 3.2), h, .85); put(d, taiko(74 + 5 * i, .5), h, .3 + .5 * u)
        for k in range(4):
            x = h + k * B3 / 4
            if x < sec - .03: put(m, bass(N[r + (12 if k % 2 else 0)], B3 * .23), x, .5); put(d, hat(), x, .2 + .15 * u, (-.5, .5)[k % 2]); put(m, bell(N[r + 24 + (0, 7, 12, 15)[k]], .25, .34, 12), x, .25 + .5 * u, (-.6, .6)[k % 2])
        for q in (12, 19, 24, 27): put(m, wide(N[r + q], B3 * .8, .5, 900 + 5200 * u), h, .3 + .3 * u)
        if i % 2: put(d, clap(), h, .55)
    for h in fast: put(d, kick(.2, 190, 54, 28, 11, 3), h, .7)
    x, i = hits[5], 0
    while x < sec - .03: u = (x - hits[5]) / (sec - hits[5]); put(d, snare(.11), x, .2 + .6 * u); x += B3 / (4 if u < .55 else 6 if u < .8 else 8)
    t = T(sec); u = t / sec; f = 82.4 * 2 ** (u ** 1.6 * 2.6); rise = sum(np.sin(sweep(f * h)) / h ** .8 for h in (1, 1.5, 2, 3, 4)) * u ** 2.4 * .2 + filt(noise(n), 900, 9000) * u ** 3 * .34; put(m, rise, 0, 1); sub = excite(np.tanh(2.4 * np.sin(sweep(38 * 2 ** (u * .5)))) * (.3 + .5 * u), .8); put(m, sub, 0, .34)
    a = d + m * duck(n, hits + fast, .55, .1); a *= (.5 + .5 * np.minimum(1, t / 2.6) ** 1.1)[:, None]; return a * np.clip((sec - t) / .008, 0, 1)[:, None]
def out_puchun3(): a = out_puchun(.12); return a
def out_don3(sec=3.4):                                        # いちばん大きい一発: 大太鼓3つ+落ちていく低音+金属の長い余韻
    t = T(sec); a = np.zeros((len(t), 2)); low = np.tanh(3.8 * np.sin(sweep(30 + 30 * np.exp(-t * 1.5) + 140 * np.exp(-t * 26)))) * np.exp(-t * 1.25); put(a, excite(low, 1.7, 170, 1300, 150, 13), 0, 1.5)
    for f, d, g, p in ((62, 0, 1, 0), (84, .006, .8, -.5), (107, .011, .7, .5)): put(a, taiko(f, 1, 1.4), d, .5 * g, p)
    r = np.random.default_rng(12); gong = sum(np.sin(TAU * f * t * (1 + .0006 * np.sin(TAU * 1.3 * t + i))) * np.exp(-t * (.9 + f / 900)) * g for i, (f, g) in enumerate(((131, .9), (196, .8), (278, .8), (359, .7), (466, .7), (587, .6), (742, .55), (913, .5), (1180, .4), (1490, .34), (1931, .26), (2570, .2))))
    put(a, gong * np.minimum(1, t / .004), 0, .16, -.25); put(a, np.roll(gong, 60) * np.minimum(1, t / .02), 0, .14, .3); put(a, crash(2.6), 0, .34); put(a, filt(noise(len(t)) * np.exp(-t * 48), 300, 7000), 0, .5); return verb(a, 2.2, .24, 90, 4200)[:len(t)]
def out_kyuins(k=4):                                          # キュインの連打: だんだん高く、最後だけ長く
    a = np.zeros((int((k * .105 + 1.1) * SR), 2))
    for i in range(k):
        end = i == k - 1; t = T(.95 if end else .15); up = .06; hi = 2200 * 2 ** (i * 2 / 12); f = np.where(t < up, 700 * (hi / 700) ** (np.minimum(t, up) / up) ** .7, hi); y = (np.sin(sweep(f * (1 + .012 * np.sin(TAU * 16 * t) * (t > up))) + (1.6 * np.exp(-t * 9) + .3) * np.sin(sweep(f * 2))) + .6 * np.sin(sweep(f * 1.335))) * np.minimum(1, t / .002) * np.exp(-np.maximum(0, t - up) * (3.2 if end else 9)) * np.clip((t[-1] - t) / .02, 0, 1)
        put(a, y, i * .105, .42 + .06 * i, 0 if end else (-.5, .5)[i % 2]); put(a, kick(.2 if not end else .5, 210, 55, 28, 10 if not end else 6, 3), i * .105, .4 + .12 * i)
    return verb(a, 1.0, .18, 300)
BARS = {1: ((0, .5, 76), (.5, .5, 76), (1, .5, 80), (1.5, 1, 83), (2.5, .5, 81), (3, .5, 80), (3.5, .5, 78)), 2: ((0, .5, 80), (.5, .5, 78), (1, .5, 76), (1.5, 1, 73), (2.5, .5, 76), (3, 1, 78)), 3: ((0, .5, 81), (.5, .5, 81), (1, .5, 85), (1.5, 1, 88), (2.5, .5, 85), (3, .5, 83), (3.5, .5, 81)), 4: ((0, .5, 83), (.5, .5, 85), (1, .5, 87), (1.5, 1.5, 88), (3, .5, 87), (3.5, .5, 90))}
CH = {1: (40, (64, 68, 71)), 2: (37, (61, 64, 68)), 3: (45, (61, 64, 69)), 4: (47, (63, 66, 71))}
def out_fanc(tier):                                           # 大当たりの曲。強いほど長く、厚く。終わりは和音を伸ばして玉が流れ続ける
    beat = 60 / 178; plan = {0: (4,), 1: (1, 4), 2: (1, 4), 3: (1, 3, 4), 4: (1, 2, 3, 4)}[tier]; tail = (.95, 1.1, 1.6, 1.8, 2.3)[tier]; L = len(plan) * 4 * beat; n = int((L + tail) * SR); d = np.zeros((n, 2)); m = np.zeros((n, 2)); hits = [i * beat for i in range(len(plan) * 4 + 1)]; F = (.7, .8, .9, 1, 1)[tier]
    for b, k in enumerate(plan):
        o = b * 4 * beat; r, ch = CH[k]
        for q in range(4):
            h = o + q * beat; put(d, kick(.3, 190, 52, 26, 8, 3.2), h, .8)
            if q % 2: put(d, clap(), h, .75); put(d, snare(.18), h, .35)
            for e in (0, .25, .5, .75): put(d, hat(.09 if e == .5 else .04), h + e * beat, .34 if e == .5 else .16, (-.4, .4)[int(e * 4) % 2]); put(m, bell(N[ch[(q * 4 + int(e * 4)) % 3] + 12 + 12 * ((q * 4 + int(e * 4)) // 3 % 2)], .22, .3, 12), h + e * beat, .42 * F, (-.7, .7)[int(e * 4) % 2])
            put(m, bass(N[r], beat * .4), h, .34); put(m, bass(N[r + 12], beat * .4), h + beat / 2, .46)
            for c in ch: put(m, wide(N[c], beat * .42, .5 * F, 5200), h + (beat / 2 if q % 2 == 0 else 0), .55)
        for t, l, v in BARS[k]: put(m, brass(N[v], l * beat * .9, .5), o + t * beat, 1); put(m, wide(N[v], l * beat * .85, .5 * F, 7000), o + t * beat, .7); put(m, brass(N[v - (4 if v in (80, 85, 90, 83) else 3 if v != 76 else 5)], l * beat * .9, .24), o + t * beat, 1); put(m, bell(N[v + 12], .4, .3, 7), o + t * beat, .7)
        put(d, crash(1.4), o, .4 if b else .6)
    for i in range(6 if tier else 4): put(d, snare(.1), L - beat + i * beat / (6 if tier else 4), .25 + .08 * i)
    put(d, taiko(70, 1, 1.2), L, .8); put(d, kick(.6, 200, 46, 22, 5, 3.4), L, .8); put(d, crash(2.4), L, .8)
    for c in (40, 52, 64, 68, 71, 76, 80, 83, 88)[: 7 + (tier > 1) * 2]: put(m, wide(N[c], tail - .35, .5, 6000, .004, .3), L, .5); put(m, brass(N[c], (tail - .3) * .8, .3), L, .7)
    x = T(tail); put(m, excite(np.tanh(3 * np.sin(sweep(36 + 34 * np.exp(-x * 2.6)))) * np.exp(-x * 1.8), 1.4, 180, 1100), L, .5)
    for i in range(int((tail - .25) / .05)): put(m, bell(N[88 + (0, 4, 7, 12, 16, 19, 16, 12, 7, 4)[i % 10]], .35, .3, 9), L + i * .05, .55 * np.exp(-i * .03), (-.8, .8)[i % 2])
    a = d * .9 + m * duck(n, hits, .5, .09)
    if tier: put(a, out_jara2(L + tail), 0, (.0, .35, .6, .75, .85)[tier])
    if tier > 1: put(a, out_kyuins(3), max(0, L - .32), .3)
    e = np.clip((L + tail - np.arange(n) / SR) / .35, 0, 1); return verb(a, 1.2, .13)[:n] * e[:, None]
def loud(a, target, ceil=.94, mid=.45):                                # 小さなスピーカーで聞こえる帯をそろえて大きくする。山だけを先読みで抑えるので割れない
    for c in range(2): a[:, c] += mid * filt(a[:, c], 450, 3400, 1)
    a = a / (np.abs(a).max() + 1e-9); w = int(.004 * SR); act = np.abs(a).max(1) > .02
    for _ in range(3):
        g = 10 ** (target / 20) / (np.sqrt((a[act] ** 2).mean()) + 1e-9); y = np.tanh(a * g * .7) / .7; env = np.abs(y).max(1); pk = np.array([env[max(0, i - w):i + w].max() for i in range(0, len(env), w)]); pk = np.repeat(pk, w)[:len(env)]; red = np.minimum(1, ceil / (pk + 1e-9)); k = np.ones(w) / w; red = np.minimum(red, np.convolve(np.pad(red, (w, w), 'edge'), k, 'same')[w:-w]); red = np.convolve(np.pad(red, (w, w), 'edge'), k, 'same')[w:-w]; a = y * red[:, None]
    return np.clip(a, -ceil, ceil)
LOUD = dict(bed0=-14.5, bed1=-11.5, don3=-7, kyuins=-11, fan0c=-10.5, fan1c=-10.5, fan2c=-10, fan3c=-10, fan4c=-10, puchun3=-9)
SOUNDS = dict(rumble=out_rumble, don=out_don, heart2=out_heart, zing=out_zing, **{f'up{i}': (lambda i=i: out_up(i)) for i in range(5)}, jingle=out_jingle, fan2x=lambda: out_fan(2), fan3x=lambda: out_fan(3), fan4x=lambda: out_fan(4), roll=out_roll, charge=out_charge, fall=out_fall, jara=lambda: balls(1.6, 25, 95, 8),
    kyuin=out_kyuin, puchun=out_puchun, don2=out_don2, rumble2=out_rumble2, jara2=out_jara2, **{f'fan{i}b': (lambda i=i: out_fanb(i)) for i in (2, 3, 4)},
    bed0=out_bed0, bed1=out_bed1, puchun3=out_puchun3, don3=out_don3, kyuins=out_kyuins, **{f'fan{i}c': (lambda i=i: out_fanc(i)) for i in range(5)})
PEAK = dict(rumble=.8, heart2=.75, roll=.8, charge=.7, fall=.45, jara=.5, rumble2=.85, jara2=.55, puchun=.85)
DRIVE = dict(don2=4.2, rumble2=2.8, kyuin=2, puchun=2.4, fan2b=2.7, fan3b=2.7, fan4b=2.7)   # 詰める強さ(大きいほど、同じ頭の大きさでも太く聞こえる)
if __name__ == '__main__':
    d = sys.argv[1]
    for k, f in SOUNDS.items():                              # 2つ目からの引数で、作る音をしぼれる
        if sys.argv[2:] and k not in sys.argv[2:]: continue
        a = f(); a = np.stack([filt(a[:, c], 32) for c in range(2)], 1); p = np.abs(a).max(); g = DRIVE.get(k, 1.5); a = loud(a, LOUD[k], mid=.12 if k == 'don3' else .45) if k in LOUD else np.tanh(a / p * g) / np.tanh(g) * PEAK.get(k, .92); n = min(len(a), 480); a[-n:] *= np.linspace(1, 0, n)[:, None]
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'pcm_s16le', f'{d}/{k}.wav'], input=a.astype('<f4').tobytes(), check=True)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', f'{d}/{k}.wav', '-c:a', 'libmp3lame', '-b:a', '112k', f'{d}/{k}.mp3'], check=True)
        m = a.mean(1); rms = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9); print(f'{k:8s} {len(a) / SR:.2f}秒 全体 {rms(m):6.1f}dB  低音(〜120Hz) {rms(filt(m, None, 120, 4)):6.1f}  iPhoneのスピーカーを想定(250Hz〜) {rms(filt(m, 250, None, 2)):6.1f}')
