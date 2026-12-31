// 卓の上の置き場所(本物の卓と同じ並び)。画面の文字の位置には左右されず、席ごとに決まった場所を返す。
// 番が変わっても、文字が出たり消えたりしても、札とチップは動かない。
// 単位は卓の3D空間(y=0 が卓面)。x は右、z は手前(自分の側)が正。three.js に依存しない計算だけを置く(spottest.mjs で重なりを調べる)。
//
// tableSpots(s) が返すもの(s はサーバーの卓の状態。seats と me があればよい):
//   seats[席番号] = {hand, stack, bet, button, allin, muck, k}
//     hand:   手札2枚の中心 {x,z,yaw}(yaw は持ち主の方を向く角度。札の幅 w と奥行き d も付ける)
//     stack:  持っているチップの基準点と向き {x,z,tan,rad}(rad は卓の中央へ向く単位ベクトル、tan は手札から山へ向かう向き。標準配置では全席で持ち主の左)
//     bet:    賭けたチップ {x,z,tan,rad}(手札より中央寄り)
//     button: ディーラーボタンの中心 {x,z}(持ちチップの前、手札とチップの間の空いた所)
//     allin:  ALL IN の印の中心 {x,z}(持ちチップの場所。オールインの人は持ちが0)
//     muck:   その席の捨て札が向かう先 {x,z}(ディーラーの前の捨て札置き場。全席共通)
//     k:      自分から見た席の並び(0=自分、1〜8 は自分の左隣から時計回り)
//   pot:   ポット {x,z,tan,rad}(場の札の奥、ディーラー側)
//   board: 場の5枚の中心 [{x,z,yaw:0,w,d}…](卓の中央に一列)
//   muck:  捨て札置き場 {x,z}
// columnsAt(kind, frame, cols) は、チップの山の並びを {x,z} の配列で返す(kind は 'S' 持ち、'B' 賭け、'P' ポット)。

// 3Dの人物が座る位置(NOIR-Club の単位)。自分から見て k 番目の席は GUEST_AT[9-k]
export const K_CLUB=6.1/1.92,GUEST_OLD=[null,[2.19,1.91],[3.35,.43],[2.94,-1.25],[1.16,-2.34],[-1.16,-2.34],[-2.94,-1.25],[-3.35,.43],[-2.19,1.91]]
// ディーラーと両どなりの席の間(本人 Dec 26「ディーラーとプレイヤーの距離もっと遠ざけて欲しい」)。
// 席は1つの楕円(半径 3.43 × 2.48)の上に並ぶ。数字はディーラーの位置からの角度(度)で、両どなり→手前の順。右と左は同じ
// 0=前の並び、1=少し離す、2=しっかり離す、3=もっと離す(本人 Dec 26「もっとはなしてもいい」)、4=さらに離す・5=いちばん離す(「まだはなせる」→「横に離す」)。比べるための切り替え localStorage.noirSeats
export const SEAT_GAP=+(globalThis.localStorage?.noirSeats??globalThis.process?.env?.NOIR_SEATS??5)

// 4・5 は、卓そのものも横へ広げる(1.15倍・1.3倍)。席の楕円の横の半径も、卓が広がった分だけ外へ
export const TABLE_W=[1,1,1,1,1.15,1.3][SEAT_GAP]||1
const SEAT_A=3.43+(TABLE_W-1)*2.51
const TURN_AT={1:[26,62,101,139.7],2:[34,66,102,139.7],3:[44,72.4,107.5,140.9],4:[46,72.2,107.7,139],5:[37.4,74.2,118.3,151.8]}[SEAT_GAP]
export const GUEST_AT=TURN_AT?[null,...[3,2,1,0].map(i=>[1,TURN_AT[i]]),...[0,1,2,3].map(i=>[-1,TURN_AT[i]])].map(g=>g&&[g[0]*SEAT_A*Math.sin(g[1]*Math.PI/180),-2.48*Math.cos(g[1]*Math.PI/180)]):GUEST_OLD
// その場所に座った人の向き(Y軸の角度)。卓の中央と、楕円のまっすぐ内側の、ちょうど間を向く(元の8人と同じ決め方)
export const facing=([x,z],a=SEAT_A)=>(Math.atan2(-x,-z)+Math.atan2(-x/a/a,-z/6.15))/2
const SX=1.52
export const A=6.1*SX*.86*TABLE_W,B=6.1*.86            // 卓のふちの楕円(半径)
export const R=.255,GAP=.54                      // チップの半径と、山どうしの間隔
export const CARD={w:.78,d:.78*88/63,gap:.5}    // 相手の手札1枚の幅・奥行き、2枚の中心の間隔
export const BOARD={w:.76,d:.76*88/63,gap:.82,z:1.0}   // 実物大(手札と同寸)に揃え、奥のポットが札の上に見えるようにする
export const PUCK=.4,MARK=.5
export const MUCK={x:0,z:-2.95}   // ディーラーの前、ポットの奥
// 置き場所の比率(楕円のふちを1とした、中央からの距離)
const WIDE=SEAT_GAP>=3   // いちばん離した並びは席どうしが近いので、山は横2本ずつにして細く高く積む
const NEAR={hand:.82,stack:.83,bet:.59,button:.66,g:.08,b:.1},FAR=WIDE?{3:{hand:.847,stack:.837,bet:.605,button:.692,g:.051,b:.15},4:{hand:.843,stack:.813,bet:.6,button:.686,g:.049,b:.021},}[SEAT_GAP]:NEAR   // g: 手札と持ちチップのすき間、b: 賭けと D の印のすき間
export const HERO_BET={x:+(globalThis.localStorage?.noirHeroBetX??1.6),z:+(globalThis.localStorage?.noirHeroBetZ??3.0)}

const ell=(x,z)=>Math.hypot(x/A,z/B)
// 自分から見て k 番目の席の、卓のふちの点(楕円上)
export function edge(k){
 let x,z
 if(!k){x=0;z=1}else{let g=GUEST_AT[9-k];x=g[0];z=g[1]}
 let e=ell(x,z);return {x:x/e,z:z/e}
}
const at=(E,f)=>({x:E.x*f,z:E.z*f})
const add=(p,v,s)=>({x:p.x+v.x*s,z:p.z+v.z*s})
function frame(p){let l=Math.hypot(p.x,p.z)||1,rad={x:-p.x/l,z:-p.z/l};return {rad,tan:{x:rad.z,z:-rad.x}}}   // tan: 中央を向いて座る人の左

export function seatSpots(k){
 const E=edge(k)
 if(SEAT_GAP===5){
  // 卓の法線を正面に、接線方向にチップを並べる。自席に変わっても同じ手の届く位置を保つ。
  const i=Math.min(k,9-k),sign=k<5?-1:1
  const a=Math.atan2(E.x/(A*A),E.z/(B*B))
  const rad={x:-Math.sin(a),z:-Math.cos(a)},tan={x:rad.z,z:-rad.x}
  const local=(u,v)=>add(add(E,tan,u),rad,v)
  const [x,z]=[[1.6,3],[3.5,2.3],[5.3,1.25],[5.4,-1.15],[3.4,-2.35]][i]
  return {k,hand:{...local(0,.94),yaw:a,w:CARD.w+CARD.gap,d:CARD.d},
    stack:{...local(1.06,.89),tan,rad,per:3},bet:{...(k?{x:sign*x,z}:HERO_BET),tan,rad,per:2},
    button:[2,4,6,8].includes(k)?local(-1.28,.94):local(1.24,2.16),allin:local(1.24,1.15),muck:{...MUCK}}
 }
 const f0=frame(E),{rad}=f0,F=k?FAR:NEAR
 // 持ちチップは自分(画面の手前)から遠い側に置く: 左半分の席(1〜4)と自分は持ち主の左、右半分の席(5〜8)は持ち主の右。
 // こうすると右どなりの席のチップが自分の右手の前に来ず、相手のものと分かる
 let side=k>=(SEAT_GAP?5:6)?-1:1,tan={x:f0.tan.x*side,z:f0.tan.z*side}
 let hand=at(E,F.hand),yaw=Math.atan2(hand.x,hand.z)
 // 持っているチップ: 手札の左に並べる。手札と山の間を少し空ける
 let stack=add(at(E,F.stack),tan,(CARD.w+CARD.gap)/2+R+F.g)
 // 自分の賭けは手札の右前に置く(真ん前だと POT の表示と自分の手札に隠れるため)
 let bet=k?at(E,F.bet):{x:HERO_BET.x,z:HERO_BET.z}
 let button=add(at(E,F.button),k===6&&!SEAT_GAP?f0.tan:tan,(WIDE&&k?GAP/2:GAP)+R+PUCK+F.b)   // 持ちチップの前(中央側)。前の並びの6番目の席だけは、隣の5番目の山と重ならないよう反対側
 let allin=add(at(E,F.stack),tan,(CARD.w+CARD.gap)/2+MARK+.08)   // オールインした人は持ちチップが0なので、その場所に置く   // 賭けの山(横は最大3本)の右
 return {k,hand:{...hand,yaw,w:CARD.w+CARD.gap,d:CARD.d},stack:{...stack,tan,rad,per:WIDE&&k?2:0},bet:{...bet,tan,rad,per:WIDE&&k?2:0},button,allin,muck:{...MUCK}}
}
export const POT={x:0,z:-1.75,tan:{x:1,z:0},rad:{x:0,z:1}}
export function boardSpots(){return [0,1,2,3,4].map(i=>({x:(i-2)*BOARD.gap,z:BOARD.z,yaw:0,w:BOARD.w,d:BOARD.d}))}

export function tableSpots(s){
 let seats={},me=s?.me??0
 for(let p of s?.seats||[]){let k=((p.seat-me)%9+9)%9;seats[p.seat]=seatSpots(k)}
 return {seats,pot:{...POT},board:boardSpots(),muck:{...MUCK}}
}

// 山の並び。持ち: 手札の左に横一列(3本ずつ)、増えたらふち側へもう1列。
// 賭け: 3本ずつ、2列目は中央側へ半分ずらす。ポット: 6本ずつ、2列目は手前(場の札の側)。収まらないときは山を高くする
const ROW={S:3,B:3,P:6},TALL={S:8,B:8,P:10},ROWS={S:3,B:2,P:2}
export const tallest=(kind,count)=>{let t=TALL[kind];return t}
export function maxHeight(kind,n,cols,per){
 // 列が置き場所に収まりきらないときだけ、山を高くする
 let t=TALL[kind];while(cols(t).length>(per||ROW[kind])*ROWS[kind]&&cols(t+2).length<cols(t).length&&t<40)t+=2
 return t
}
export function columnsAt(kind,f,count){
 let per=Math.max(f.per||ROW[kind],Math.ceil(count/ROWS[kind])),out=[]   // 額面が多くて収まらないときは1列を長くする
 // 持ち: 列は持ち主の左へ伸ばし(手札から離れる向き)、2列目からはふち側
 // 賭け: 中心を賭けの位置にそろえ、2列目は中央側。ポット: 中心をそろえ、2列目は奥
 let dir=kind==='S'?-1:1
 for(let i=0;i<count;i++){
  let row=Math.floor(i/per),col=i%per,inRow=Math.min(per,count-row*per)
  let t=kind==='S'?col*GAP:(col-(inRow-1)/2)*GAP
  let r=row*GAP*.88*dir,shift=row%2&&kind!=='S'?GAP*.5*(inRow<per?0:1)-GAP*.25:0
  out.push({x:f.x+f.tan.x*(t+shift)+f.rad.x*r,z:f.z+f.tan.z*(t+shift)+f.rad.z*r})
 }
 return out
}
