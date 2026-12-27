// シーズンの状態を読む(ホームとシーズンの画面で共通)。着けている物は端末に控えて、卓がすぐ使えるようにする
import { server } from '../mobile.mjs'
export const seasonToken = () => localStorage.noirToken || localStorage.noirTrial || null
export async function seasonView() {
  const get = async () => { const t = seasonToken(), r = await fetch(server().http + '/api/season', { cache: 'no-store', headers: t ? { Authorization: 'Bearer ' + t } : {} }); if (!r.ok) throw Error(r.status === 403 && (await r.json().catch(() => ({}))).error || 'つながりませんでした。もう一度お試しください'); return r.json() }
  let v = await get()
  // 保存先のないお試し用: この端末だけの合言葉を作って、そのまま始める
  if (v.trial && !v.me) { localStorage.noirTrial = 'trial.' + [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16).padStart(2, '0')).join(''); v = await get() }
  if (v.me) keepGear(v.me.gear)
  return v
}
export const keepGear = eq => { const s = JSON.stringify(Object.fromEntries(['cards', 'chips', 'table', 'gloves', 'cuffs', 'winfx', 'frame', 'watch', 'pin'].map(k => [k, eq?.[k] || null]))); if (localStorage.noirGear !== s) localStorage.noirGear = s }
