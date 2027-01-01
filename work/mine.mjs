// ホームに出る自分の姿。3Dは動かさず、1枚の絵を置くだけ(描く重さは写真と同じ)。
// 絵は2つ: ラウンジで装備した時に、その姿をそのまま撮って端末に残した物(portrait)。まだ無い時は、仮面×衣装ごとに用意した絵(art/home/me/)。
export const MASK = ['horse', 'jackal', 'owl', 'fox']
export const maskId = look => MASK.includes(look?.mask) ? look.mask : MASK[(look?.face ?? 0) % MASK.length]
export const SUITS = ['charcoal-suit', 'black-suit', 'brown-tweed', 'emerald-velvet', 'ivory-dinner', 'leather-jacket', 'pinstripe', 'garnet-smoking', 'midnight-tux', 'champagne-tux', 'royal-noir']
export const stock = (mask, outfit) => { const s = String(outfit || '').split('.')[1]; return 'art/home/me/' + (MASK.includes(mask) ? mask : 'jackal') + '-' + (SUITS.includes(s) ? s : SUITS[0]) + '.webp?v=2' }
// 姿が変わる部位だけの合言葉。カードやチップを替えても撮り直さない
const BODY = ['avatar', 'outfit', 'hat', 'eyewear', 'watch', 'ring', 'pin', 'gloves', 'cuffs']
export const lookKey = (eq = {}, av = {}) => 'v5' + JSON.stringify([BODY.map(k => eq?.[k] || null), av?.dye || 0])
// 用意した絵だけで同じ姿になる人(仮面と衣装のほかに何も着けていない)は、撮らずに絵を使う。絵の方が、細かい形で大きく撮ってあるぶん鮮明
export const plain = (eq = {}, av = {}) => SUITS.includes(String(eq?.outfit || '').split('.')[1]) && !av?.dye && BODY.slice(2).every(k => !eq?.[k])
const open = () => new Promise((ok, no) => { const r = indexedDB.open('noir-me', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => no(r.error || Error('indexedDB')) })
const run = async (mode, f) => { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('p', mode), r = f(t.objectStore('p')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error) }) } finally { db.close() } }
// 端末に残せない設定でも、ホームは用意した絵で動く
export const savePortrait = (key, blob) => run('readwrite', s => s.put({ key, blob }, 'me')).catch(() => {})
export const readPortrait = () => run('readonly', s => s.get('me')).catch(() => null)
