// 登録にかかわる画面の見た目「会員証」(本人の選択 2026-12-28)。中身の動きは entry.mjs と lounge/main.js。
// 画面いっぱいの1枚にし、左は自分の会員証、右は押す所だけにする。絵は今あるもの(noir-salon・lg-*)だけを使う
import { LABEL } from './session.mjs'
const esc = x => String(x).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')

const css = `
@font-face{font-family:Cinzel;src:url(art/font-cinzel.woff2) format('woff2');font-weight:400 900;font-display:swap}
body:has(dialog.gate[open]) :is(header,aside,#stations,#offline){visibility:hidden}
dialog.gate{--in:#d9ab5a;--col:min(47vw,430px);width:100vw;max-width:none;height:100dvh;max-height:none;margin:0;padding:0;border:0;border-radius:0;box-shadow:none;background:#070605;overflow:hidden;color:#f7ecd8}
dialog.gate::backdrop{background:none}
.gate .g-bg{position:absolute;inset:0;background-size:cover;background-repeat:no-repeat;pointer-events:none}
.gate .g-l{position:absolute;left:var(--sl);top:0;bottom:0;right:calc(var(--col) + var(--sr) + 3vw);pointer-events:none}
.gate .g-r{position:absolute;right:var(--sr);top:0;bottom:0;width:var(--col);overflow-y:auto;scrollbar-width:none;display:flex;flex-direction:column;justify-content:safe center;gap:10px;padding:max(10px,env(safe-area-inset-top)) 4px max(10px,env(safe-area-inset-bottom))}
.gate h2{all:unset;display:block;font:600 clamp(20px,6.2vh,26px)/1.3 var(--n-ja);letter-spacing:.06em;color:#fff3d6;font-feature-settings:"palt"}
.gate p{margin:0;font-size:13px;line-height:1.6;color:#d9caa8;text-wrap:balance}.gate p b{color:#fff0cf}.gate .g-r{outline:0}.gate .g-r>*{flex-shrink:0}.gate .links button{white-space:nowrap}
.gate button{margin:0;border-radius:12px;min-height:46px;font-size:15px;transition:filter .15s,scale .15s}.gate button:active{scale:.98;filter:brightness(1.15)}
.gate .cta{border:1px solid #ffe7b1;background:linear-gradient(115deg,#f6dfaa,#d1a35c);color:#22170b;font-weight:800;letter-spacing:.08em;box-shadow:inset 0 0 0 3px #deba7a,inset 0 0 0 4px #7c4b2466,0 4px 16px #0007}
.gate .ways{display:flex;flex-direction:column;gap:9px}
.gate .way{display:grid;grid-template-columns:22px 1fr 22px;align-items:center;gap:10px;flex:none;min-height:48px;padding:0 14px;font-size:16px;font-weight:600}
.gate .way .lg{width:20px;height:20px;display:grid;place-items:center}.gate .way .lg img{width:18px;height:18px}
.gate .way.apple,.gate .way.google{background:#fff;color:#1f1f1f;border:1px solid #747775}.gate .way.apple{color:#000;border-color:#fff}
.gate .way.apple .lg{font:21px/1 -apple-system,sans-serif}
.gate .way.email{background:linear-gradient(#1b2b25,#0c1512);color:#f6e6c0;border:1px solid #d9ab5a99}.gate .way.email svg{width:20px;height:20px;color:#ecc987}
.gate .links{display:flex;gap:0;justify-content:space-between}.gate .links button{border:0;background:none;color:#ecd9ae;font-size:14px;font-weight:600;padding:0 6px;min-height:44px}.gate .links button span{border-bottom:1px solid #d9ab5a80;padding-bottom:3px}
.gate input{width:100%;height:52px;border-radius:12px;border:1px solid #d9ab5a80;background:#050807c0;padding:0 16px;font-size:17px;letter-spacing:.02em}
.gate input:focus{outline:2px solid #f3d795;outline-offset:1px}
.gate form{all:unset;display:flex;flex-direction:column;gap:10px}
.gate .code{height:62px;padding:0 0 0 calc(50% - 5.5ch);font:600 28px/58px Inter,var(--n-ja);font-variant-numeric:lining-nums tabular-nums;letter-spacing:1ch;color:#fff0cf;text-align:left;background:repeating-linear-gradient(90deg,#d9ab5a 0 1.4ch,#0000 1.4ch 2ch) calc(50% + .1ch) calc(100% - 11px)/11.4ch 2px no-repeat,#050807c0}
.gate .code::placeholder{color:#0000}
.gate #account-note{padding:9px 12px;border-radius:9px;background:#2b0d12e6;border:1px solid #c4566366;color:#ffe3da}.gate #account-note.ok{background:#10261ee6;border-color:#6fae8d66;color:#dff4e6}
/* 仮面と衣装。押せる広さは44px、絵はその中 */
.gate .faces{display:flex;flex-wrap:wrap;justify-content:center;width:min(100%,400px)}.gate .faces button{all:unset;box-sizing:border-box;cursor:pointer;display:block;width:14.28%;min-width:44px;padding:3px}
.gate .faces img{display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:50%;box-shadow:0 0 0 1px #d9ab5a55;filter:brightness(.72)}.gate .faces .on img{filter:none;box-shadow:0 0 0 2px #f3d795,0 0 16px #d9ab5a73}.gate .faces button:focus-visible img{outline:2px solid #fff;outline-offset:3px}
/* アカウント */
.gate .top{display:flex;align-items:center;justify-content:space-between}.gate .top button{border:0;background:none;font-size:14px;color:#ecd9ae;padding:0 4px;min-height:44px}
.gate .g-r>.rows{animation:none}.gate .rows{border-radius:12px;border:1px solid #d9ab5a40;background:#070b09b8;overflow:hidden}
.gate .rows .r{display:grid;grid-template-columns:24px 1fr auto;gap:10px;align-items:center;min-height:46px;padding:0 8px 0 14px;font-size:15px;font-weight:600}.gate .rows .r+.r{border-top:1px solid #d9ab5a2e}
.gate .rows .lg{width:22px;height:22px;display:grid;place-items:center;border-radius:5px}.gate .rows .google .lg,.gate .rows .apple .lg{background:#fff;color:#000}.gate .rows .lg img{width:16px;height:16px}.gate .rows .lg svg{width:20px;color:#ecc987}
.gate .rows .r em{font-style:normal;font-size:13px;color:#a9d3b6;padding-right:8px}.gate .rows .r button{min-height:44px;border:0;background:none;color:#f3d795;font-size:14px;padding:0 10px}
.gate .move{display:grid;grid-template-columns:auto 1fr auto;gap:8px}.gate .move button{border:1px solid #d9ab5a66;background:#0d1512;font-size:13px;padding:0 12px;min-height:44px}.gate .move input{height:44px;font-size:16px;padding:0 12px;min-width:0}
.gate #code:empty{display:none}.gate #code b{font:600 22px/1.4 Cinzel,Georgia,serif;letter-spacing:.2em;color:#f3d795}
/* 会員証。文字はカードの幅に合わせる(cqw)。効かない古い端末では、前に書いた px のまま */
.gate .g-bg{background-image:radial-gradient(ellipse 70% 90% at 27% 46%,#05040300,#050403d1 78%),linear-gradient(90deg,#05040326 40%,#050403e6 60%),url(art/noir-salon.webp);background-size:auto,auto,auto 128%;background-position:0 0,0 0,27% 40%}
.gate .g-l{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:14px;pointer-events:auto}
.gate .card{position:relative;flex:none;width:min(100%,86vh,460px);aspect-ratio:1.62;border-radius:14px;overflow:hidden;container-type:inline-size;background:radial-gradient(ellipse at 28% 38%,#1b4a38,#0a1c16 62%,#050d0a);box-shadow:0 0 0 1px #f0cf88,0 18px 44px #000d,0 2px 0 #fff3 inset;rotate:-2.4deg}
.gate .card:before{content:"";position:absolute;inset:7px;border-radius:9px;border:1px solid #e2b565b0;box-shadow:inset 0 0 0 3px #0000,inset 0 0 0 4px #e2b56540}
.gate .card:after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(112deg,#fff0 34%,#fff2cf26 46%,#fff0 56%)}
.gate .card .ray{position:absolute;right:-24%;bottom:-62%;width:92%;aspect-ratio:1;border-radius:50%;background:repeating-conic-gradient(from -90deg,#e2b5654d 0 .5deg,#0000 .5deg 9deg);-webkit-mask:radial-gradient(#0000 24%,#000 25% 66%,#0000 70%);mask:radial-gradient(#0000 24%,#000 25% 66%,#0000 70%)}
.gate .card .face{position:absolute;left:7.5%;top:13%;height:74%;aspect-ratio:.86;object-fit:cover;border-radius:7px;box-shadow:0 0 0 1px #f0cf88,0 6px 16px #0009}
.gate .card .suit{position:absolute;left:34%;bottom:7.5%;width:15%;aspect-ratio:1;object-fit:cover;border-radius:50%;box-shadow:0 0 0 1.5px #f0cf88,0 4px 10px #000a}
.gate .card .t{position:absolute;left:52%;right:6%;top:15%}.gate .card .t b{display:block;font:500 22px/1 Cinzel,Georgia,serif;font-size:7.2cqw;letter-spacing:.1em;color:#f6dfa6;white-space:nowrap}.gate .card .t i{display:block;margin-top:2.2cqw;font:500 8.5px/1 Cinzel,Georgia,serif;font-size:2.6cqw;letter-spacing:.36em;color:#d8c08a}
.gate .card .n{position:absolute;left:52%;right:5%;bottom:14%;text-shadow:0 0 6px #0a1c16,0 0 10px #0a1c16}.gate .card .n span{display:block;font:600 10.5px/1.4 var(--n-ja);font-size:3.2cqw;color:#cdbb94;white-space:nowrap}.gate .card .n b{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;font:600 13px/1.4 var(--n-ja);font-size:calc(4.5cqw*var(--k,1));color:#fff3d6}
.gate #facts{display:grid;grid-auto-flow:column;justify-content:space-between;margin:4px 0 0;width:min(100%,86vh,460px)}.gate #facts:empty{display:none}.gate #facts div+div{border-left:1px solid #d9ab5a40;padding-left:10px}.gate #facts dt{font-size:11px;color:#cdbb94;white-space:nowrap}.gate #facts dd{margin:2px 0 0;font:600 14px/1.2 Inter,var(--n-ja);font-variant-numeric:tabular-nums;color:#fff0cf;white-space:nowrap}
/* タブレット: 間が空きすぎないよう真ん中に寄せ、字と押す所を大きくする */
@media(min-height:600px){dialog.gate{--col:min(44vw,500px);--in-x:max(var(--sl),calc(50vw - 610px))}.gate .g-l{left:var(--in-x);right:calc(var(--col) + var(--in-x) + 4vw)}.gate .g-r{right:var(--in-x);gap:14px}.gate .card,.gate #facts{width:min(100%,560px)}.gate h2{font-size:32px}.gate p{font-size:16px}.gate .way{min-height:58px;font-size:19px}.gate .ways{gap:12px}.gate .way .lg img{width:22px;height:22px}.gate .cta{min-height:56px;font-size:17px}.gate .links button{font-size:16px}.gate .rows .r{min-height:58px;font-size:18px}.gate .rows .r em,.gate .rows .r button,.gate .move button{font-size:16px}.gate #facts dt{font-size:13px}.gate #facts dd{font-size:18px}.gate .faces{width:min(100%,500px)}}
/* 退会・止まった画面・お試し */
.gate .danger{border:1px solid #c4566399;background:#2b0d12b3;color:#ffd9d0}.gate[data-page=note] p{text-wrap:wrap}
/* 使える登録の方法がまだ届いていない間は、右側を出さない(ゲストのボタンが一瞬出て入れ替わらないように) */
.gate .g-r.wait>*{visibility:hidden}
/* 低い画面で字を打つ時: キーボードに隠れないよう、上に寄せる */
@media(max-height:500px){.gate:is([data-page=mail],[data-page=code]) .g-r{justify-content:flex-start;padding-top:max(9vh,env(safe-area-inset-top))}}
@media(max-height:350px){.gate .g-r{gap:7px;padding-block:6px}.gate .way{min-height:44px}.gate button{min-height:44px}.gate[data-page=account] .g-r{gap:3px}.gate .rows .r{min-height:44px}}
@media(max-width:700px){.gate .move input{font-size:16px;padding:0 9px}.gate .move input::placeholder{font-size:12px}.gate[data-page=enter] .card{width:min(100%,70vh)}.gate p{font-size:11.5px;letter-spacing:0}.gate .links button{font-size:12px;letter-spacing:0;padding:0 2px}.gate #facts div+div{padding-left:6px}.gate #facts dt{font-size:10px}.gate #facts dd{font-size:11.5px}.gate .faces{width:200px}.gate .faces button{width:25%;min-width:0;padding:0 5px;height:44px;display:grid;place-items:center}.gate .g-l{gap:8px}}
@media(max-width:600px){.gate .move input{padding:0 7px}.gate .move input::placeholder{font-size:10.5px;letter-spacing:0}}
@media(prefers-reduced-motion:no-preference){.gate .g-r>*{animation:g-in .42s cubic-bezier(.2,.65,.3,1) both}.gate .g-r>:nth-child(2){animation-delay:.05s}.gate .g-r>:nth-child(3){animation-delay:.1s}.gate .g-r>:nth-child(n+4){animation-delay:.15s}@keyframes g-in{from{opacity:0;translate:14px 0}}}
`
document.head.append(Object.assign(document.createElement('style'), { textContent: css }))

const LETTER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M3 5.5h18v13H3zM3.4 6l8.6 7 8.6-7"/></svg>'
// Apple の印は、iPhone に入っている Apple の書体の字を使う(描いた物は置かない)。Apple のボタンは iPhone のアプリでしか出ない。
// 申請の前に、本人が Apple のサイトから落とした公式の絵に替える。Google の印は、Google が配っている絵
const ICON = { apple: '\uf8ff', google: '<img src="art/home/google-g.png" alt="">', email: LETTER }
export const wayButtons = (list, tail) => list.map(w => '<button type="button" class="way ' + w + '" data-way="' + w + '"><span class="lg" aria-hidden="true">' + ICON[w] + '</span><span>' + LABEL[w] + tail + '</span></button>').join('')
export const wayRows = (list, mine) => ['apple', 'google', 'email'].filter(w => list.includes(w) || mine.includes(w)).map(w => '<div class="r ' + w + '"><span class="lg" aria-hidden="true">' + ICON[w] + '</span><span>' + LABEL[w] + '</span>' + (mine.includes(w) ? '<em>登録済み</em>' : '<button type="button" data-way="' + w + '">登録する　›</button>') + '</div>').join('')

// 長い名前は字を小さくし、それでも余れば2行にする(全角を1、半角を0.6と数える)
const fit = name => Math.max(.72, Math.min(1, 9.4 / [...String(name)].reduce((n, c) => n + (c > '\u00ff' ? 1 : .6), 0)))
export const card = ({ face, suit, label, name }) => '<div class="card"><span class="ray"></span><img class="face" src="' + esc(face) + '" alt="">' + (suit ? '<img class="suit" src="' + esc(suit) + '" alt="">' : '') + '<div class="t"><b>NOIR 9</b><i>MEMBER</i></div><div class="n"><span>' + esc(label) + '</span><b style="--k:' + fit(name).toFixed(2) + '">' + esc(name) + '</b></div></div>'
export const page = (left, right) => '<div class="g-bg"></div><section class="g-l">' + left + '</section><section class="g-r">' + right + '</section>'
export const link = (id, text, attr = '') => '<button id="' + id + '"' + attr + '><span>' + text + '</span></button>'
