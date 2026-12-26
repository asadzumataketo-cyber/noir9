// 通信試験の中からサーバーを起動する道具。NOIR 9 が開く大会(NOIR_OFFICIAL)を試験ごとに決められる。
//   const sv=await serve({plan:{rows:[],extra:[...]},rules:{min:3},env:{NOIR_PACE:'0.05'}}); …; sv.kill()
const {spawn}=require('child_process'),net=require('net'),path=require('path'),WS=require('ws')
const wait=n=>new Promise(r=>setTimeout(r,n))
const freePort=()=>new Promise(ok=>{let s=net.createServer().listen(0,'127.0.0.1',()=>{let p=s.address().port;s.close(()=>ok(p))})})
async function serve({plan,rules,env={}}={}){
 let port=await freePort(),log=[]
 let p=spawn(process.execPath,[path.join(__dirname,'../outputs/NOIR9/server.cjs')],{env:{...process.env,...(plan&&{NOIR_OFFICIAL:JSON.stringify(plan)}),...(rules&&{NOIR_OFFICIAL_RULES:JSON.stringify(rules)}),...env,PORT:String(port)}})
 for(let s of [p.stdout,p.stderr])s.on('data',x=>log.push(String(x)))
 process.on('exit',()=>p.kill())
 let host='127.0.0.1:'+port
 for(let i=0;;i++){try{if((await fetch('http://'+host+'/healthz')).ok)break}catch{}if(i>100)throw new Error('起動しない '+log.join(''));await wait(100)}
 return {host,log,kill:()=>new Promise(r=>{p.on('exit',r);p.kill()}),
  get:async x=>{let r=await fetch('http://'+host+x);return {status:r.status,body:await r.json()}},
  // 登録などのAPI
  api:async(x,token,body)=>{let r=await fetch('http://'+host+x,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','cf-connecting-ip':'10.0.0.'+Math.floor(Math.random()*250),...(token?{Authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)});return {status:r.status,...await r.json()}},
  // 卓につなぐ人
  client:async msg=>{
   let c=new WS('ws://'+host+'/play',{origin:'http://'+host});c.log=[]
   c.on('open',()=>c.send(JSON.stringify(msg)))
   c.on('message',x=>{let d=JSON.parse(x);if(d.token)c.token=d.token;else if(d.error){c.err=d.error;c.note=d.note}else if(d.notice)c.notice=d.notice;else if(d.daily)(c.daily||=[]).push(...d.daily.got);else if(d.rail)c.rail=d.rail;else{c.s=d;c.log.push(d)}})
   for(let i=0;!c.s&&!c.err&&!c.rail&&i<300;i++)await wait(30);return c
  }}
}
const send=(c,o)=>c.readyState===1&&c.send(JSON.stringify(o))
// 重い機械でも落ちないよう、待つ時間には3倍の余裕を持たせる(そろえばすぐ進む)
const until=async(f,ms=15000,why='')=>{let end=Date.now()+ms*3;while(Date.now()<end){let v=await f();if(v)return v;await wait(80)}throw new Error('時間切れ '+why)}
// 試験用のDBで、保有チップを決まった額にする(大きい参加費の試験のため)
async function fund(token,chips){let {Client}=require('pg'),d=new Client(process.env.NOIR_TEST_DB);await d.connect();let r=await d.query('update wallets set chips=$2 where player_id=(select id from players where public_id=$1)',[token.split('.')[0],chips]);await d.end();if(r.rowCount!==1)throw new Error('財布がない')}
module.exports={fund,serve,wait,send,until}
