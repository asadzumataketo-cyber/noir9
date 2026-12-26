import {deck,score} from './game.mjs'
import {randomInt} from 'node:crypto'
// 精算。dead は BBアンティなど誰の拠出にも数えない額で、メインポットに入る(全員が獲得対象)。
// unit は最小チップ単位。割り切れない分は unit ずつ、ボタンの左隣から順に配る(TDA Rule 21)。
export function split(size,n,unit=1){
 let units=Math.floor(size/unit),rest=size-units*unit,base=Math.floor(units/n)*unit,extra=units%n
 return Array.from({length:n},(_,i)=>base+(i<extra?unit:0)+(i===0?rest:0))
}
export function settle(players,board,dealer,{dead=0,unit=1}={}){
 const live=players.filter(p=>!p.fold),levels=[...new Set(players.map(p=>p.paid))].sort((a,b)=>a-b)
 const pots=[]
 let prev=0
 for(let p of live)if(live.length>1)p.rank=score([...p.cards,...board])
 for(let level of levels){
  let payers=players.filter(p=>p.paid>=level),size=payers.length*(level-prev);prev=level
  if(!size)continue
  let withDead=dead>0;size+=dead;dead=0
  let eligible=payers.filter(p=>!p.fold)
  if(!eligible.length)eligible=live
  let best=Math.max(...eligible.map(p=>p.rank?.n||0))
  let winners=eligible.filter(p=>(p.rank?.n||0)==best)
  const order=p=>(players.indexOf(p)-dealer-1+players.length)%players.length
  winners.sort((a,b)=>order(a)-order(b))
  let shares=split(size,winners.length,unit)
  winners.forEach((p,i)=>{p.cash+=shares[i];p.won+=shares[i]})
  pots.push({size,winners:winners.map(p=>p.name),seats:winners.map(p=>p.seat),refund:payers.length===1&&!withDead})
 }
 return pots
}
// 次のボタン位置(席番号)。seats は今回配る席番号の昇順。
// ヘッズアップでは前のハンドでBBだった人をボタン(SB)にし、同じ人が2回続けてBBにならないようにする(TDA Rule 34)。
export function nextButton(seats,prevButton,prevBB){
 if(seats.length===2&&seats.includes(prevBB))return prevBB
 return seats.find(s=>s>prevButton)??seats[0]
}
export class Hand{
 // opts: sb(既定はBBの半分)、ante(BBアンティ。既定0=なし)、unit(最小チップ単位。既定1)
 constructor(players,dealer,bb=20,{sb=bb/2,ante=0,unit=1}={}){
 this.p=players;this.dealer=dealer;this.bb=bb;this.unit=unit;this.minRaise=bb;this.board=[];this.pots=[];this.logs=[];this.acts=[];this.seq=0;this.dead=0
 this.d=deck()
 for(let i=51;i>0;i--){let j=randomInt(i+1);[this.d[i],this.d[j]]=[this.d[j],this.d[i]]}
 for(let p of players)Object.assign(p,{cards:this.d.splice(0,2),ante:0,bet:0,paid:0,fold:false,won:0,rank:null,acted:null,label:''})
 let small=(dealer+(players.length>2?1:0))%players.length, big=(small+1)%players.length
 this.sbSeat=small;this.bbSeat=big
 this.pay(players[small],sb,'SB');this.pay(players[big],bb,'BB')
 // BBファースト: BBを払ったあとの残りからアンティを払う。アンティは拠出(paid)に数えず、メインポットに入る。
 if(ante>0){
  let p=players[big],n=Math.min(p.cash,ante)
  if(n>0){p.cash-=n;this.dead+=n;p.ante=n;if(!p.cash)p.label='ALL IN';this.logs.push(p.name+'　ANTE '+n)}
 }
 this.high=bb;this.advance(big)
 }
 pay(p,n,label){
 n=Math.min(p.cash,n);p.cash-=n;p.bet+=n;p.paid+=n;p.label=!p.cash?'ALL IN':label
 this.logs.push(p.name+'　'+p.label+' '+p.bet)
 }
 limits(p){
 let call=Math.min(p.cash,Math.max(0,this.high-p.bet))
 let max=p.cash+p.bet,min=Math.min(max,this.high+this.minRaise)
 let can=max>this.high&&(p.acted===null||this.high-p.acted>=this.minRaise)&&this.p.some(q=>q!==p&&!q.fold&&q.cash+q.bet>this.high)
 return {call,min,max,can}
 }
 move(p,a,n){
 if(this.end||this.p[this.turn]!==p)return false
 let {call,min,max,can}=this.limits(p),from=this.board.length,high=this.high
 if(a==='fold'){p.fold=true;p.label='FOLD';this.logs.push(p.name+'　フォールド')}
 else if(a==='call'){
 if(call)this.pay(p,call,'CALL')
 else {p.label='CHECK';this.logs.push(p.name+'　チェック')}
 }else if(a==='raise'&&can&&Number.isInteger(n)&&n>=min&&n<=max){
 this.pay(p,n-p.bet,this.high?'RAISE':'BET');this.minRaise=Math.max(this.minRaise,n-this.high);this.high=n
 }else return false
 // 全員に見えている行動の記録(札は入らない)。i=席の順番、s=場の枚数、k=行動、to=ラウンドの合計、over=それまでの最高額
 this.acts.push({i:this.turn,s:from,k:a==='call'?(call?'call':'check'):a,to:p.bet,over:high,pot:this.p.reduce((t,q)=>t+q.paid,0)+this.dead})
 p.acted=this.high;this.seq++;this.advance(this.turn);return true
 }
 advance(from){
 let live=this.p.filter(p=>!p.fold),able=live.filter(p=>p.cash>0)
 if(live.length===1)return this.finish(false)
 if(able.length===1)this.high=Math.max(...live.map(p=>p.bet))
 for(let i=1;i<=this.p.length;i++){
 let j=(from+i)%this.p.length,p=this.p[j]
 if(!p.fold&&p.cash&&(p.bet<this.high||able.length>1&&p.acted===null)){this.turn=j;return}
 }
 if(able.length<2||this.board.length===5)return this.finish(true)
 this.board.push(...this.d.splice(0,this.board.length?1:3))
 this.logs.push('── '+['','','','FLOP','TURN','RIVER'][this.board.length]+' ──')
 this.minRaise=this.bb;this.high=0
 for(let p of this.p){p.bet=0;p.acted=null;if(p.cash&&!p.fold)p.label=''}
 this.advance(this.dealer)
 }
 finish(show){
 if(show)while(this.board.length<5)this.board.push(this.d.pop())
 this.end=true;this.show=show;this.turn=-1
 this.pots=settle(this.p,this.board,this.dealer,{dead:this.dead,unit:this.unit})
 }
}
