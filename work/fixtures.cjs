// 比較撮影用の固定状態。サーバーから届く卓の状態と同じ形で、変更前後に同じものを送る。
const names=['リゲル','ゼノ','ベガ','ノヴァ','シリウス','ポラリス','アレス','ソル','アトラス']
const seat=(i,o)=>({seat:i,name:names[i],cash:0,online:true,active:true,bet:0,fold:false,label:'',won:0,rank:null,cards:null,...o})
// A: reference/NOIR9-Table.png と同じ場面。フロップで8人が1,980のオールイン、自分がコールするか決める番。
const flopAllIn={id:'NOIRTEST',priv:false,no:1,ms:24400,phase:'play',turn:0,button:0,board:['Q♦','8♣','K♣'],pot:16020,logs:[],pots:[],seq:30,me:0,
 limits:{call:1980,min:1980,max:1980,can:false},
 seats:[seat(0,{cash:1980,cards:['7♣','6♥']}),...[1,2,3,4,5,6,7,8].map(i=>seat(i,{bet:1980,label:'ALL IN'}))]}
// B: プリフロップ。席ごとに残高が違い、ブラインドとレイズが前に出ている場面。
const st=[[2340,0,''],[1460,0,''],[2890,0,''],[1720,0,''],[1990,10,'SB'],[2480,20,'BB'],[1140,60,'RAISE'],[3010,60,'CALL'],[1950,0,'FOLD']]
const preflop={id:'NOIRTEST',priv:false,no:2,ms:24400,phase:'play',turn:0,button:3,board:[],pot:150,logs:[],pots:[],seq:5,me:0,
 limits:{call:60,min:100,max:2340,can:true},
 seats:st.map(([cash,bet,label],i)=>seat(i,{cash,bet,label,fold:label==='FOLD',cards:i?null:['A♠','J♥']}))}
// C: ショーダウン後。全員オールインの結果、アトラスが18,000を獲得した場面(勝者へ押し出す演出の到着後)。
const hands=[['A♣','Q♥'],['K♠','J♦'],['7♦','7♣'],['Q♣','T♦'],['3♥','4♥'],['J♣','5♦'],['K♥','T♠'],['5♣','3♠'],['9♦','8♣']]
const showdown={id:'NOIRTEST',priv:false,no:3,ms:8000,phase:'end',turn:-1,button:5,board:['A♦','6♠','2♣','8♥','9♥'],pot:18000,logs:[],seq:40,me:0,limits:null,
 pots:[{size:18000,winners:['アトラス'],refund:false}],
 seats:hands.map((h,i)=>seat(i,{cash:i===8?18000:0,bet:1980,label:'ALL IN',won:i===8?18000:0,cards:h,rank:i===8?'ツーペア':i===0?'ワンペア':'ハイカード'}))}
// D: プリフロップでアレス(右上)の番。カメラがその席へ少し寄る場面(変更後のみの動き)
const oppTurn={...preflop,turn:6,limits:null,seq:6}
// E: フロップで自分の番(ディーラーは自分)。操作バーのポット割合の選択を撮る場面
const flopTurn={...preflop,no:4,seq:12,button:0,board:['K♦','7♣','2♥'],pot:420,limits:{call:40,min:80,max:2140,can:true},
 seats:preflop.seats.map(p=>p.seat===0?{...p,cash:2140,bet:0,label:''}:p.seat===5?{...p,cash:2300,bet:40,label:'BET'}:p.seat===6||p.seat===7?{...p,bet:0,label:''}:{...p,fold:true,label:'FOLD',bet:0,cards:null})}
const river={...flopTurn,no:5,seq:20,board:['K♦','7♣','2♥','9♠','Q♥'],pot:500,seats:flopTurn.seats.map(p=>p.seat===5?{...p,bet:80,cash:2220}:p)}
// F: 全員が賭けた場面(場の札5枚)。2人・6人・9人で同じ形
const allBet=n=>({id:'NOIRTEST',priv:false,no:7,ms:24400,phase:'play',turn:0,button:Math.min(3,n-1),board:['K♦','7♣','2♥','9♠','Q♥'],pot:0,logs:[],pots:[],seq:50,me:0,
 limits:{call:120,min:240,max:3000,can:true},
 seats:[...Array(n)].map((_,k)=>{let i=n===2?[0,4][k]:n===6?[0,1,3,4,5,7][k]:k;return seat(i,{cash:[3120,1460,2890,1720,980,2480,1140,3010,1950][i],bet:i?[0,60,120,240,120,360,120,240,120][i]:0,label:i?'BET':'',cards:i?null:['A♠','J♥']})})})
const pot=s=>({...s,pot:1500+s.seats.reduce((t,p)=>t+p.bet,0)})
// G: オールインが複数(場の札5枚、9人)
const multiAllIn={...pot(allBet(9)),seq:51,seats:allBet(9).seats.map(p=>p.seat%3===1?{...p,cash:0,bet:p.bet+1400,label:'ALL IN'}:p)}
const two=pot(allBet(2)),six=pot(allBet(6)),nine=pot(allBet(9))
module.exports={flopAllIn,preflop,showdown,oppTurn,flopTurn,river,two,six,nine,multiAllIn}
