// 運営メニューの「人を止める・戻す」。できるかどうかはサーバー(stops.mjs)が決める。ここは画面だけ
import { CONTACT } from './tourrules.mjs'
import { chips } from './money.mjs'
const ACT = { stop: '停止', restore: '停止を解除', void: '賞金を取り消し', unvoid: '賞金を戻した' }
const when = at => { const d = new Date(at + 9 * 3600e3), z = n => String(n).padStart(2, '0'); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' + z(d.getUTCHours()) + ':' + z(d.getUTCMinutes()) }
export function stopAdmin({ dialog, $, esc, call, back }) {
  const ask = body => call(body).catch(() => ({ error: '通信できませんでした。' })), err = e => e ? '<p class="tmiss"><b>' + esc(e) + '</b></p>' : ''
  async function find(q = '', e = '') {
    dialog('<h2>人を止める・戻す</h2><p>読み込み中…</p>')
    const r = await ask({ op: 'find', q }), list = r.list || []
    dialog('<h2>人を止める・戻す</h2>' + err(e || r.error) + '<div class="row fh"><input id="sq" maxlength="40" placeholder="公開ID(N9…)か名前" value="' + esc(q) + '"><button id="sgo" class="gold">探す</button></div><p><small>' + (q ? '見つかった人' : '今止まっている人') + '　' + list.length + '人' + (list.length === 30 ? '(30人まで)' : '') + '</small></p>'
      + (list.map(p => '<button data-man="' + p.id + '">' + esc(p.name) + '　<small>' + esc(p.tag || '公開IDなし') + (p.stopped ? '　停止中' : '') + '</small></button>').join('') || '<p>いません。</p>') + '<button id="sback">運営メニューへ</button>')
    $('sgo').onclick = () => find($('sq').value.trim()); $('sq').onkeydown = k => { if (k.key === 'Enter') { k.preventDefault(); find($('sq').value.trim()) } }
    $('sback').onclick = back
    document.querySelectorAll('[data-man]').forEach(b => b.onclick = async () => { const x = await ask({ op: 'person', id: b.dataset.man }); x.person ? person(x, q) : find(q, x.error) })
  }
  function person(x, q, e = '') {
    const p = x.person
    dialog('<h2>' + esc(p.name) + '　<small>' + esc(p.tag || '公開IDなし') + (p.stopped ? '　停止中' : '') + '</small></h2>' + err(e) + '<p><small>保有チップ ' + chips(p.chips) + '　始めた日 ' + when(p.joined).split(' ')[0] + '</small></p>'
      + (p.admin ? '<p>運営のアカウントは止められません。</p>' : '<button id="sact" class="' + (p.stopped ? 'gold' : '') + '">' + (p.stopped ? '停止を解除する' : 'このアカウントを止める') + '</button>')
      + '<h3>出た大会</h3>' + (x.runs.map((r, i) => '<div class="row fh"><span>' + when(r.at) + '　' + (r.size ? r.size + '人卓' : '') + '　' + (r.place ? r.place + '位' : r.state === 'started' ? '対戦中' : r.state === 'stopped' ? '途中で終了' : '') + '　賞金 ' + chips(r.prize) + (r.void === null ? '' : r.back ? '(取り消したあと、戻した)' : '(' + chips(r.void) + 'を取り消し済み)') + '<br><small>' + r.names.map(n => n.place + '位 ' + esc(n.name)).join('、') + '</small></span>'
        + (r.prize && !r.back ? '<button data-void="' + i + '">' + (r.void === null ? '賞金を取り消す' : '賞金を戻す') + '</button>' : '') + '</div>').join('') || '<p>まだありません。</p>')
      + '<h3>運営がした事</h3>' + (x.log.map(l => '<p><small>' + when(l.at) + '　' + ACT[l.act] + (l.amount ? ' ' + chips(l.amount) : '') + '　' + esc(l.by) + '<br>理由: ' + esc(l.reason) + '</small></p>').join('') || '<p>まだありません。</p>') + '<button id="sback">戻る</button>')
    $('sback').onclick = () => find(q)
    if ($('sact')) $('sact').onclick = () => reason(x, q, { op: p.stopped ? 'restore' : 'stop', id: p.id })
    document.querySelectorAll('[data-void]').forEach(b => b.onclick = () => { const r = x.runs[+b.dataset.void]; reason(x, q, { op: r.void === null ? 'void' : 'unvoid', id: p.id, event: r.event }, r) })
  }
  // 理由を書いてから実行する
  function reason(x, q, d, r) {
    const name = esc(x.person.name), T = { stop: ['アカウントを止める', name + ' さんは、対戦、大会、くじ、受け取りができなくなります。今の席からも外れます。何も消えず、あとで元に戻せます。', '止める'], restore: ['停止を解除する', name + ' さんは、前と同じ持ち物と進みで遊べるようになります。', '解除する'], void: ['賞金を取り消す', r && name + ' さんの残高から ' + chips(Math.min(r.prize, x.person.chips)) + ' チップを引きます。1つの大会につき1回だけです。' + (r.prize > x.person.chips ? '残高が賞金より少ないので、残高の分だけです。' : ''), '取り消す'], unvoid: ['賞金を戻す', r && name + ' さんに ' + chips(r.void) + ' チップを戻します。戻したあとは、もう一度取り消せません。', '戻す'] }[d.op]
    dialog('<h2>' + T[0] + '</h2><p>' + T[1] + '</p>' + (d.op === 'stop' && !CONTACT ? '<p class="tmiss">問い合わせ先がまだ決まっていないので、本人の画面には「準備中です」と出ます。</p>' : '') + '<label>理由(200文字まで)' + (d.op === 'stop' ? '。本人にも見えます' : '。運営の記録に残ります') + '<br><textarea id="swhy" maxlength="200" rows="2" style="width:100%;box-sizing:border-box;font:inherit;color:#f3dcaa;background:#0a130f;border:1px solid #d9ab5a66;border-radius:6px;padding:8px 10px"></textarea></label><button id="sok" class="gold" disabled>' + T[2] + '</button><button id="sno">やめる</button>')
    $('swhy').oninput = () => { $('sok').disabled = !$('swhy').value.trim() }
    $('sno').onclick = () => person(x, q)
    $('sok').onclick = async () => { $('sok').disabled = true; const y = await ask({ ...d, reason: $('swhy').value }); y.person ? person(y, q) : person(x, q, y.error) }
  }
  return find
}
