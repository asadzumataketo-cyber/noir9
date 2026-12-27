// 止まっているアカウントの人に見せる案内。サーバーの返事と、ホームとラウンジの画面で同じ文を使う
import { CONTACT, OPERATOR } from './tourrules.mjs'
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
export const day = at => { const d = new Date(at + 9 * 3600e3); return d.getUTCFullYear() + '年' + (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日' }
export const contact = () => CONTACT || '準備中です'
export const stopText = st => 'このアカウントは、運営が止めています。理由: ' + (st.reason || '記録を確かめてください') + '　問い合わせ先: ' + contact()
export const stopHTML = st => '<h2>アカウントが止まっています</h2><p>' + OPERATOR + 'がこのアカウントを止めました。対戦、大会、くじ、受け取りはできません。</p><p>理由: <b>' + esc(st.reason) + '</b>' + (st.at ? '<br>止めた日: ' + day(st.at) : '') + '</p><p>持ち物、買ったパス、進み、チップは消えていません。間違いだった時は、元のとおりに戻します。</p><p>問い合わせ先: <b>' + esc(contact()) + '</b></p>'
