// 会員証の1枚。登録の画面(gate.mjs)と、交流の「会員証」(social/panel.mjs)の両方で使う。文字はカードの幅に合わせる(cqw)。効かない古い端末では、前に書いた px のまま
export const esc = x => String(x).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
export const cardCss = (p = '', art = 'art/home/') => `
${p}.card{position:relative;flex:none;width:min(100%,86vh,460px);aspect-ratio:1.62;border-radius:14px;overflow:hidden;container-type:inline-size;background:#07100c url(${art}vip.webp) 100% 50%/cover no-repeat;box-shadow:0 0 0 1px #f0cf88,0 18px 44px #000d,0 2px 0 #fff3 inset;rotate:-2.4deg}
${p}.card:before{content:"";position:absolute;inset:7px;border-radius:9px;border:1px solid #e2b565b0;box-shadow:inset 0 0 0 3px #0000,inset 0 0 0 4px #e2b56540}
${p}.card:after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(112deg,#fff0 34%,#fff2cf26 46%,#fff0 56%)}
${p}.card .face{position:absolute;left:7.5%;top:13%;height:74%;aspect-ratio:.86;object-fit:cover;border-radius:7px;box-shadow:0 0 0 1px #f0cf88,0 6px 16px #0009}
${p}.card .suit{position:absolute;left:34%;bottom:7.5%;width:15%;aspect-ratio:1;object-fit:cover;border-radius:50%;box-shadow:0 0 0 1.5px #f0cf88,0 4px 10px #000a}
${p}.card .t{position:absolute;left:52%;right:6%;top:15%}${p}.card .t b{display:block;font:500 22px/1 Cinzel,Georgia,serif;font-size:7.2cqw;letter-spacing:.1em;color:#f6dfa6;white-space:nowrap}${p}.card .t i{display:block;margin-top:2.2cqw;font:500 8.5px/1 Cinzel,Georgia,serif;font-size:2.6cqw;letter-spacing:.36em;color:#d8c08a}
${p}.card .n{position:absolute;left:52%;right:5%;bottom:14%;text-shadow:0 0 6px #0a1c16,0 0 10px #0a1c16}${p}.card .n span{display:block;font:600 10.5px/1.4 var(--n-ja);font-size:3.2cqw;color:#cdbb94;white-space:nowrap}${p}.card .n b{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;font:600 13px/1.4 var(--n-ja);font-size:calc(4.5cqw*var(--k,1));color:#fff3d6}
`
// 長い名前は字を小さくし、それでも余れば2行にする(全角を1、半角を0.6と数える)
const fit = name => Math.max(.72, Math.min(1, 9.4 / [...String(name)].reduce((n, c) => n + (c > '\u00ff' ? 1 : .6), 0)))
export const card = ({ face, suit, label, name }) => '<div class="card"><img class="face" src="' + esc(face) + '" alt="">' + (suit ? '<img class="suit" src="' + esc(suit) + '" alt="">' : '') + '<div class="t"><b>NOIR 9</b><i>MEMBER</i></div><div class="n"><span>' + esc(label) + '</span><b style="--k:' + fit(name).toFixed(2) + '">' + esc(name) + '</b></div></div>'
