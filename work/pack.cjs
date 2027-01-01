const fs=require('fs'),es=require('esbuild'),dir='outputs/NOIR9/'
// くじのチケット(work/ticket/table.mjs の OPEN)。閉じている間は、ページも絵も出力に入れない
const TICKET=/^export const OPEN = true$/m.test(fs.readFileSync('work/ticket/table.mjs','utf8')),art=f=>TICKET||!/art[\\/]ticket/.test(f)
// スマホ対応(2026-12-23): mobile.css を足し、PWA用のファイルと、アプリ版(Capacitor)用の app-web/ も作る。
// アプリ版の接続先は NOIR_SERVER(例: https://noir9.onrender.com)。未指定なら app-web/ は作らない。
fs.mkdirSync(dir,{recursive:true});fs.copyFileSync('work/club.glb',dir+'club.glb');fs.copyFileSync('work/venue.glb',dir+'venue.glb');fs.copyFileSync('work/noir-club.glb',dir+'noir-club.glb');fs.copyFileSync('work/noir-dealer.glb',dir+'noir-dealer.glb');fs.copyFileSync('work/noir-guests.glb',dir+'noir-guests.glb');fs.copyFileSync('work/noir-hero.glb',dir+'noir-hero.glb');fs.rmSync(dir+'art/ticket',{recursive:true,force:true});fs.cpSync('work/art',dir+'art',{recursive:true,filter:art})
const css=fs.readFileSync('work/wide.css','utf8')+fs.readFileSync('work/mobile.css','utf8')+fs.readFileSync('work/bar.css','utf8')+fs.readFileSync('work/studio.css','utf8')+fs.readFileSync('work/home.css','utf8')+fs.readFileSync('work/spin.css','utf8')
const built={}
function pack(file,html,script){
 let js=es.buildSync({entryPoints:['work/'+script],bundle:true,write:false,minify:true,target:'es2020'}).outputFiles[0].text
 built[file]=html.replace('<main>','<style>'+css+'</style><main>').replace('CLUB_IMAGE','data:image/jpeg;base64,'+fs.readFileSync('work/club.jpg').toString('base64')).replace('APP_SCRIPT',()=>js.replace(/<\/script/gi,'<\\/script'))
 fs.writeFileSync(dir+file,built[file].replace('<!--NOIR_CONFIG-->',''))
}
let base=fs.readFileSync('work/base.html','utf8').replace("url('CLUB_IMAGE')","var(--art)").replace('<style>',"<style>:root{--art:url('CLUB_IMAGE')}")
pack('Lobby.html',base.split('<main>')[0]+fs.readFileSync('work/lobby.html','utf8'),'client.js')
built['NOIR.html']='<!doctype html><meta charset="UTF-8"><meta http-equiv="refresh" content="0;url=index.html?solo=1"><script>location.replace("index.html?solo=1")</script>'
fs.writeFileSync(dir+'NOIR.html','<!doctype html><meta charset="UTF-8"><meta http-equiv="refresh" content="0;url=/?solo=1"><script>location.replace("/?solo=1")</script>')
// プライベートラウンジ(3Dの着せ替え)。ロビーとは別のページにして、ロビーの読み込みを重くしない
{const lj=es.buildSync({entryPoints:['work/lounge/main.js'],bundle:true,write:false,minify:true,target:'es2020'}).outputFiles[0].text
 built['Lounge.html']=fs.readFileSync('work/lounge.html','utf8').replace('APP_SCRIPT',()=>lj.replace(/<\/script/gi,'<\\/script'))
 fs.writeFileSync(dir+'Lounge.html',built['Lounge.html'].replace('<!--NOIR_CONFIG-->',''))}
// シーズン(ROYAL NOIR)のページ。3Dは使わない
{const sj=es.buildSync({entryPoints:['work/season/main.js'],bundle:true,write:false,minify:true,target:'es2020'}).outputFiles[0].text
 built['Season.html']=fs.readFileSync('work/season.html','utf8').replace('APP_SCRIPT',()=>sj.replace(/<\/script/gi,'<\\/script'))
 fs.writeFileSync(dir+'Season.html',built['Season.html'].replace('<!--NOIR_CONFIG-->',''))}
fs.rmSync(dir+'Ticket.html',{force:true})
if(TICKET){const tj=es.buildSync({entryPoints:['work/ticket/main.js'],bundle:true,write:false,minify:true,target:'es2020'}).outputFiles[0].text
 built['Ticket.html']=fs.readFileSync('work/ticket.html','utf8').replace('APP_SCRIPT',()=>tj.replace(/<\/script/gi,'<\\/script'))
 fs.writeFileSync(dir+'Ticket.html',built['Ticket.html'].replace('<!--NOIR_CONFIG-->',''))}
es.buildSync({entryPoints:['work/room.mjs'],platform:'node',format:'cjs',bundle:true,minify:true,outfile:dir+'server.cjs',external:['pg-native']})
// PWA
const manifest={name:'NOIR 9',short_name:'NOIR 9',lang:'ja',start_url:'/',scope:'/',display:'fullscreen',orientation:'landscape',background_color:'#0b090c',theme_color:'#0b090c',icons:[{src:'icon-192.png',sizes:'192x192',type:'image/png'},{src:'icon-512.png',sizes:'512x512',type:'image/png'},{src:'icon-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}]}
fs.writeFileSync(dir+'manifest.webmanifest',JSON.stringify(manifest))
fs.copyFileSync('work/sw.js',dir+'sw.js')
fs.copyFileSync('work/privacy.html',dir+'privacy.html')
fs.copyFileSync('work/support.html',dir+'support.html')
for(const n of [180,192,512,1024])fs.copyFileSync('work/icons/icon-'+n+'.png',dir+'icon-'+n+'.png')
// 着せ替えの台帳(マニフェスト)。サーバーが起動時に読み、ラウンジの画面にも配る
fs.rmSync(dir+'avatars',{recursive:true,force:true});fs.cpSync('work/avatars',dir+'avatars',{recursive:true,filter:f=>!/README/.test(f)})
fs.rmSync(dir+'regalia',{recursive:true,force:true});fs.cpSync('work/regalia',dir+'regalia',{recursive:true,filter:f=>!/README/.test(f)})
fs.rmSync(dir+'assets',{recursive:true,force:true});fs.cpSync('work/assets/cosmetics/manifests',dir+'assets/cosmetics/manifests',{recursive:true});fs.cpSync('work/assets/thumbnails/emotes',dir+'assets/thumbnails/emotes',{recursive:true})
// 効果音とBGM
const copyAudio=to=>{fs.mkdirSync(to+'audio',{recursive:true});for(const f of fs.readdirSync('work/audio'))if(f.endsWith('.mp3'))fs.copyFileSync('work/audio/'+f,to+'audio/'+f)}
copyAudio(dir)
// アプリ版の中身(Capacitor の webDir)
// 登録の方法のうち、アプリの作り方に印が要る物(codemagic.yaml の NOIR_APPLE_SIGNIN・NOIR_GOOGLE_IOS)。印がなければボタンは出ない
const SIGNIN={apple:process.env.NOIR_APPLE_SIGNIN==='1',google:!!process.env.NOIR_GOOGLE_IOS}
if(process.env.NOIR_SERVER){
 const app='outputs/app-web/',cfg='<script>window.NOIR_SERVER='+JSON.stringify(new URL(process.env.NOIR_SERVER).origin)+(SIGNIN.apple||SIGNIN.google?';window.NOIR_SIGNIN='+JSON.stringify(SIGNIN):'')+'</script>'
 fs.rmSync(app,{recursive:true,force:true});fs.mkdirSync(app,{recursive:true})
 fs.writeFileSync(app+'index.html',built['Lobby.html'].replace('<!--NOIR_CONFIG-->',cfg).replace('<link rel="manifest" href="manifest.webmanifest">',''))
 fs.writeFileSync(app+'lounge.html',built['Lounge.html'].replace('<!--NOIR_CONFIG-->',cfg).replace('<link rel="manifest" href="manifest.webmanifest">',''))
 fs.writeFileSync(app+'season.html',built['Season.html'].replace('<!--NOIR_CONFIG-->',cfg).replace('<link rel="manifest" href="manifest.webmanifest">',''))
 if(TICKET)fs.writeFileSync(app+'ticket.html',built['Ticket.html'].replace('<!--NOIR_CONFIG-->',cfg).replace('<link rel="manifest" href="manifest.webmanifest">',''))
 fs.writeFileSync(app+'solo.html',built['NOIR.html'].replace('<!--NOIR_CONFIG-->',cfg).replace('<link rel="manifest" href="manifest.webmanifest">',''))
 fs.copyFileSync('work/club.glb',app+'club.glb')
 fs.rmSync(app+'avatars',{recursive:true,force:true});fs.cpSync('work/avatars',app+'avatars',{recursive:true,filter:f=>!/README/.test(f)})
 fs.rmSync(app+'assets',{recursive:true,force:true});fs.cpSync('work/assets/thumbnails/emotes',app+'assets/thumbnails/emotes',{recursive:true})
 fs.rmSync(app+'regalia',{recursive:true,force:true});fs.cpSync('work/regalia',app+'regalia',{recursive:true,filter:f=>!/README/.test(f)})
 for(const n of [180,192,512])fs.copyFileSync('work/icons/icon-'+n+'.png',app+'icon-'+n+'.png')
 copyAudio(app)
 fs.copyFileSync('work/venue.glb',app+'venue.glb');fs.copyFileSync('work/noir-club.glb',app+'noir-club.glb');fs.copyFileSync('work/noir-dealer.glb',app+'noir-dealer.glb');fs.copyFileSync('work/noir-guests.glb',app+'noir-guests.glb');fs.copyFileSync('work/noir-hero.glb',app+'noir-hero.glb');fs.cpSync('work/art',app+'art',{recursive:true,filter:art})
}
require('qrcode').toFile('outputs/NOIR9-QR.png',process.env.NOIR_SERVER||('http://'+(process.env.NOIR_HOST||'127.0.0.1:8790')+'/'),{width:320})
