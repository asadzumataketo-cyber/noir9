// 変更前後の比較撮影。node work/compare.cjs <変更前URL> <変更後URL> [出力フォルダ]
// 例: 変更前を 8791、変更後を 8792 で起動してから実行する。対戦の通信は固定状態に差し替えるので、両方で同じ配札・ベットになる。
// ブラウザは既定で Edge。別のChromiumを使う場合は NOIR_CHROME に実行ファイルのパスを入れる。
const {chromium}=require('playwright'),fx=require('./fixtures.cjs'),fs=require('fs')
const [before='http://127.0.0.1:8791/',after='http://127.0.0.1:8792/',out='compare']=process.argv.slice(2)
fs.mkdirSync(out,{recursive:true})
const launch=process.env.NOIR_CHROME?{executablePath:process.env.NOIR_CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox','--in-process-gpu']}:{channel:'msedge',args:['--enable-unsafe-swiftshader']}
async function shoot(b,url,state,file,lite){
 let p=await b.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:Number(process.env.NOIR_DPR||1)})
 let errors=[];p.on('pageerror',e=>errors.push(e.message))
 await p.routeWebSocket(/\/play$/,ws=>ws.onMessage(()=>{ws.send(JSON.stringify({token:'fixture'}));ws.send(JSON.stringify({...state,ms:30400}))}))
 await p.goto(url);if(lite)await p.evaluate(()=>{localStorage.noirLite='1'});else await p.evaluate(()=>{localStorage.noirLite='0'});await p.reload()
 await p.waitForTimeout(2500);await p.click('#quick');await p.waitForSelector('#game:not([hidden])');await p.waitForTimeout(3600)
 await p.screenshot({path:out+'/'+file});await p.close()
 if(errors.length)console.log(file,'ERR',errors.join(' / '))
 return errors.length
}
;(async()=>{
 let b=await chromium.launch(launch),bad=0
 try{
 for(let [name,state] of Object.entries(fx)){
  bad+=await shoot(b,before,state,name+'-before.png')
  bad+=await shoot(b,after,state,name+'-after.png')
 }
 if(process.env.NOIR_LITE)bad+=await shoot(b,after,fx.flopAllIn,'flopAllIn-after-simple.png',true)
 }finally{await b.close()}
 console.log(bad?'ERRORS':'shots saved to '+out);process.exit(bad?1:0)
})()
