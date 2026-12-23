export const ranks='23456789TJQKA', suits='♠♥♦♣', names=['ハイカード','ワンペア','ツーペア','スリーカード','ストレート','フラッシュ','フルハウス','フォーカード','ストレートフラッシュ']
export const deck=()=>Array.from({length:52},(_,i)=>ranks[i%13]+suits[i/13|0])
export function shuffle(d){
 // 暗号の乱数で Fisher–Yates。割り算の余りの偏りが出ないよう、端数の範囲に入った乱数は引き直す
 const r=new Uint32Array(1),uniform=n=>{const lim=4294967296-4294967296%n;let x;do{crypto.getRandomValues(r);x=r[0]}while(x>=lim);return x%n}
 for(let i=d.length-1;i>0;i--){let j=uniform(i+1);[d[i],d[j]]=[d[j],d[i]]}return d
}
export function score(cards){
 let count=Array(15).fill(0),colors={},vals=[]
 for(let c of cards){let v=ranks.indexOf(c[0])+2;if(!count[v]++)vals.push(v);(colors[c[1]]??=[]).push(v)}
 let desc=(a,b)=>b-a,straight=a=>{a=[...a].sort(desc);if(a[0]==14)a.push(1);return a.find((x,i)=>x-a[i+4]==4)}
 let flush=Object.values(colors).find(a=>a.length>=5),run=straight(vals),sf=flush&&straight(flush)
 vals.sort((a,b)=>count[b]-count[a]||b-a)
 let [x,y]=vals,cat=sf?8:count[x]==4?7:count[x]==3&&count[y]>=2?6:flush?5:run?4:count[x]==3?3:count[y]==2?2:count[x]==2?1:0
 let v=sf?[sf]:cat==7?[x,Math.max(...vals.slice(1))]:cat==6?[x,y]:flush?flush.sort(desc):run?[run]:cat==2?[x,y,Math.max(...vals.slice(2))]:vals.slice(0,5-(cat==3?2:cat==1?1:0))
 return {n:cat*16**5+v.slice(0,5).reduce((s,x,i)=>s+x*16**(4-i),0),name:sf==14?'ロイヤルフラッシュ':names[cat]}
}
export class Game{
 constructor(){this.no=0;this.cash=[2000,2000];this.start()}
 start(){
 if(Math.min(...this.cash)==0){this.no=0;this.cash=[2000,2000]}
 let b=this.no++%2,d=shuffle(deck())
 Object.assign(this,{b,d,h:[d.splice(0,2),d.splice(0,2)],board:[],pot:0,bet:[0,0],last:20,turn:b,acted:false,end:false,show:false,msg:'',win:null,seq:0})
 let cap=Math.min(...this.cash)
 this.pay(b,Math.min(10,cap));this.pay(1-b,Math.min(20,cap))
 if(cap<=10)this.finish()
 }
 pay(i,n){this.cash[i]-=n;this.bet[i]+=n;this.pot+=n}
 limits(i){let j=1-i,call=Math.max(0,this.bet[j]-this.bet[i]),max=Math.min(...this.cash.map((c,k)=>c+this.bet[k])),min=Math.min(max,Math.max(...this.bet)+this.last);return {call,max,min,can:max>Math.max(...this.bet)}}
 move(i,a,n){
 if(this.end||i!==this.turn)return false
 let {call,max,min,can}=this.limits(i),j=1-i
 if(a=='fold'){this.finish(j);return true}
 if(a=='raise'&&can&&Number.isInteger(n)&&n>=min&&n<=max){
 this.last=n-Math.max(...this.bet);this.pay(i,n-this.bet[i]);this.acted=true;this.msg='レイズ '+n
 }else if(a=='call'){
 this.pay(i,call);this.msg=call?'コール '+call:'チェック'
 if(!Math.min(...this.cash)){this.finish();return true}
 if(this.acted){
 if(this.board.length==5){this.finish();return true}
 this.board.push(...this.d.splice(0,this.board.length?1:3));this.last=20;this.bet=[0,0];this.acted=false;this.turn=1-this.b;this.seq++;return true
 }this.acted=true
 }else return false
 this.seq++;this.turn=j;return true
 }
 finish(w){
 if(w===undefined){
 this.show=true;while(this.board.length<5)this.board.push(this.d.pop())
 let [a,b]=this.h.map(h=>score([...h,...this.board]).n);w=a==b?-1:a>b?0:1
 }
 if(w==-1)this.cash=this.cash.map(c=>c+this.pot/2);else this.cash[w]+=this.pot
 this.win=w;this.end=true;this.turn=-1;this.seq++
 }
 view(i){let j=1-i;return {no:this.no,seq:this.seq,h:this.h[i],opp:this.show?this.h[j]:null,board:this.board,pot:this.pot,me:this.cash[i],them:this.cash[j],dealer:this.b==i,my:this.turn==i,end:this.end,win:this.end?(this.win==-1?0:this.win==i?1:-1):null,msg:this.msg,bet:this.bet[i],other:this.bet[j],...this.limits(i)}}
 ai(){
 let {h,board,call,min,max,can,pot,other}=this.view(1),d=deck().filter(c=>![...h,...board].includes(c)),eq=0
 for(let i=0;i<100;i++){shuffle(d);let b=[...board,...d.slice(2,7-board.length)],s=score([...h,...b]).n-score([...d.slice(0,2),...b]).n;eq+=s==0?.005:s>0?.01:0}
 eq+=Math.random()*.18-.09
 if(call&&eq<call/(pot+call)+.09&&Math.random()>.1)return this.move(1,'fold')
 if(can&&Math.random()<(eq>.73?.62:eq>.56?.31:.065)&&other<500)return this.move(1,'raise',Math.min(max,Math.max(min,other+Math.ceil(pot/20)*10)))
 return this.move(1,'call')
 }
}
