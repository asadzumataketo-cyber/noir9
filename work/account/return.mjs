// 外部の戻り先は受け取らない。公開IDだけを登録前後で引き継ぐ。
export function friendTag(hash) {
  return /^#friend=(N9[A-HJ-NP-Z2-9]{8})$/.exec(hash)?.[1] || null
}
export function loungeLink(tag, app) {
  return (app ? 'lounge.html' : '/lounge') + (friendTag('#friend='+tag) ? '#friend='+tag : '')
}
export function friendHome(hash, app) {
  return friendTag(hash) ? (app ? 'index.html' : '/') + hash : null
}
