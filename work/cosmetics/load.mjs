// マニフェストのフォルダを読み込んで台帳を作る(サーバー用)。
// dir の下の *.json をすべて読む。アイテムを足すときは JSON を足すか書き足すだけでよい。
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildCatalog } from './catalog.mjs'

export function loadCatalog(dir) {
  let files = []
  try { files = readdirSync(dir).filter(f => f.endsWith('.json')).sort() } catch { return buildCatalog([]) }
  const manifests = files.map(f => JSON.parse(readFileSync(join(dir, f), 'utf8')))
  const cat = buildCatalog(manifests)
  if (cat.errors.length) console.warn('NOIR 台帳: 読めないアイテム', cat.errors.length, '件', cat.errors.slice(0, 3))
  return cat
}
