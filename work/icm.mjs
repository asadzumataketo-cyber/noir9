// ICM(Malmuth-Harville)とバブルファクター。通信や描画に依存しない(icmtest.mjs で検証)。
// NOIR 9 のトーナメントに賞金はない。AIの判断と練習用の目安にだけ、順位ごとの「仮の価値」を使う(設計書 3.4 の配分カーブ)。

// 仮の価値: 上位 3割(最低1人、最大9人)に、設計書 3.4 のなだらかな配分。合計1。
const CURVE={1:[1],2:[.65,.35],3:[.5,.3,.2],4:[.4,.27,.19,.14]}
const FT=[.3,.2,.13,.09,.075,.065,.055,.045,.04]
export function ladder(entries){
 let paid=Math.min(9,Math.max(1,Math.ceil(entries*.3)))
 let p=CURVE[paid]||FT.slice(0,paid),s=p.reduce((t,x)=>t+x,0)
 return p.map(x=>x/s)
}

// 各人の期待値(価値の合計に対する割合ではなく、pay と同じ単位)。stacks は0を含んでよい。12人まで。
export function icm(stacks,pay){
 let n=stacks.length,memo=new Map(),full=(1<<n)-1
 if(n>12)throw new Error('icm: too many players')
 function rec(mask,k){
  if(k>=pay.length||!mask)return null
  let key=mask*16+k;if(memo.has(key))return memo.get(key)
  let total=0;for(let i=0;i<n;i++)if(mask>>i&1)total+=stacks[i]
  let res=new Float64Array(n)
  if(total<=0){memo.set(key,res);return res}
  for(let i=0;i<n;i++){
   if(!(mask>>i&1)||stacks[i]<=0)continue
   let p=stacks[i]/total;res[i]+=p*pay[k]
   let sub=rec(mask&~(1<<i),k+1);if(sub)for(let j=0;j<n;j++)res[j]+=p*sub[j]
  }
  memo.set(key,res);return res
 }
 // 持ち点0の人は残りの順位の下から(敗退済み)なので、計算から除く
 let alive=[],idx=[];stacks.forEach((s,i)=>{if(s>0){alive.push(s);idx.push(i)}})
 if(alive.length!==n){let sub=icm(alive,pay),out=Array(n).fill(0);idx.forEach((i,k)=>out[i]=sub[k]);return out}
 return Array.from(rec(full,0)||new Float64Array(n))
}

// hero と villain の全額勝負(効果的な額 R = 小さい方の持ち点)。バブルファクターと必要勝率(設計書 5.1)。
// win は勝ったときに得る額(R + デッドマネー)。省略時は R(デッドマネーなし)。
export function bubble(stacks,pay,hero,villain,win){
 let R=Math.min(stacks[hero],stacks[villain]),W=win??R
 let ev=s=>icm(s,pay)[hero]
 let cur=ev(stacks),up=[...stacks],down=[...stacks]
 up[hero]+=R;up[villain]-=R;down[hero]-=R;down[villain]+=R
 let evWin=ev(up),evLose=ev(down),bf=evWin>cur?(cur-evLose)/(evWin-cur):Infinity
 let need=bf===Infinity?1:bf*R/(W+bf*R),chip=R/(W+R)
 return {bf,need,chip,rp:need-chip,cur,evWin,evLose}
}
