// ルーレットの演出だけを、決めた結果で動かして撮る(実際の画面と同じ spin.mjs と CSS)。NOIR_CHROME=... node work/spinshot.cjs 出力フォルダ
const fs=require('fs'),path=require('path'),es=require('esbuild'),{chromium}=require('playwright'),out=process.argv[2]||'spinshots',root=path.join(__dirname,'..')
fs.mkdirSync(out,{recursive:true})
const js=es.buildSync({stdin:{contents:"import {showSpin} from './spin.mjs';import {POCKETS,SPLIT,share,total} from './roulette.mjs';window.go=(size,fee,m,all)=>{let f=size*fee,t=total(f,m),slot=POCKETS.indexOf(m);showSpin(document.querySelector('main'),{size,spin:{slot,m,all,fees:f,total:t,prizes:share(t,all?[100]:SPLIT[size]),ago:0}})}",resolveDir:__dirname},bundle:true,write:false,format:'iife'}).outputFiles[0].text
const css=['wide','mobile','bar','studio','home','spin'].map(f=>fs.readFileSync(path.join(__dirname,f+'.css'),'utf8')).join('\n')
;(async()=>{
 let b=await chromium.launch({executablePath:process.env.NOIR_CHROME,args:['--no-sandbox']})
 await Promise.all([[5,1e6,15,false,'5人卓-1.5倍'],[9,2e5,20,false,'9人卓-2倍'],[9,5e6,10,true,'9人卓-1位の総取り'],[3,1e8,50,true,'3人卓-5倍'],[5,5e5,7,false,'5人卓-0.7倍']].map(async([size,fee,m,all,name])=>{
  let p=await b.newPage({viewport:{width:844,height:390},deviceScaleFactor:2});p.on('pageerror',e=>console.log(e.message))
  await p.route('http://x.test/**',r=>{let u=new URL(r.request().url()).pathname;if(u==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf8><style>'+css+'</style><main></main><script>'+js+'</script>'});let f=path.join(root,'outputs/NOIR9',u);return fs.existsSync(f)?r.fulfill({path:f}):r.fulfill({status:404})})
  await p.goto('http://x.test/');await p.evaluate(()=>Promise.all(["600 20px 'Noir A'","600 20px 'Noir A2'"].map(f=>document.fonts.load(f))))
  await p.evaluate(a=>window.go(...a),[size,fee,m,all]);let t=Date.now(),at=async(ms,n)=>{await p.waitForTimeout(Math.max(0,ms-(Date.now()-t)));await p.screenshot({path:out+'/'+name+'-'+n+'.png'})}
  await at(900,'1');await at(5000,'2');await at(7600,'3');await at(9300,'4')
 }));await b.close()
})()
