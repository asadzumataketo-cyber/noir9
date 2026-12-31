// 6桁の番号のメールを送る(Brevo の HTTP の窓口。部品は足さない)。
// 鍵(BREVO_API_KEY)と差出人(MAIL_FROM)はサーバーの環境変数だけに置く。両方ある時だけメールの登録が使える
export const letter = (code, minutes) => ({
  subject: 'NOIR 9 の登録番号',
  text: `NOIR 9 の登録番号は ${code} です。\n\n${minutes}分以内に、NOIR 9 の画面で入れてください。使えるのは1回だけです。\n\nこの番号は、だれにも教えないでください。\n心当たりがないときは、このメールは何もせずに消してください。\n`,
})
export class Mailer {
  constructor({ key, from, call = fetch }) { Object.assign(this, { key, from, call }) }
  async send(to, code, minutes) {
    const { subject, text } = letter(code, minutes)
    const r = await this.call('https://api.brevo.com/v3/smtp/email', { method: 'POST', signal: AbortSignal.timeout(8000), headers: { 'api-key': this.key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'NOIR 9', email: this.from }, to: [{ email: to }], subject, textContent: text, htmlContent: '<p>' + text.trim().replace(/\n\n/g, '</p><p>').replace(/\n/g, '<br>') + '</p>' }) })
    if (!r.ok) throw Error('Brevo ' + r.status + ' ' + ((await r.json().catch(() => ({}))).code || ''))
  }
}
