# NOIR 9　着席アバター

Blender 4.3.2 / Three.js r170。メートル、Y上、+Z正面。左右の靴底の高さが0、原点は腰の真下。床から卓面まで0.744 mを想定。立位、歩行、椅子は含まない。Coutureの仮面と衣装を着席した元の形で骨格に合わせた。馬は新規。元の衣装の肩幅が優先される。

## 構成
- body.glb は BaseHead、BaseTorso、Hands、Trousers、Legs。素体の胴はフィッティング用の簡易形状で、手は黒手袋。単体で頭から足先まで表示可能。
- mask_horse / mask_jackal / mask_owl / mask_fox は Head に100%追従。仮面装着時は BaseHead を隠す。
- outfit_suit / outfit_jacket / outfit_tank の装着時は BaseTorso を隠す。タンクトップはCoutureの露出腕と胸を含む。布のシミュレーションは使わない。
- 卓用の各ファイルには _lod が付く。個別GLBは単独でロード可能。組み立て時は同名の NOIR_Atlas と同一解像度のテクスチャを共有する。衣装の Dye_ だけを色変更できる。更衣室版はUmberが肌、Cottonがシャツ、ChampagneやAntique bronzeが金具。卓用はDyeとNOIR_Atlasの2つで色、粗さ、金属度を再現する。2マテリアルは2描画命令を意味しない。
- 2048 / 1024 px のベースカラーと粗さ・金属度アトラスをGLB内蔵。素材別にタイルを割り当てた簡易織り柄。近接用の肌スキャンやノーマルマップは含まない。
- NOIR9-Rig.blend は軽量化前の形状を保存。初期表示は馬＋スーツ。アウトライナーの目とカメラを切り替える。アーマチュアNOIR9のアクションエディターで動作選択。Blinkモーフとアトラス化はGLB側で追加。三角形数の制限は書出しGLBに適用。

## 読み込み例

three 0.170.0 と、そのバージョンの addons を利用する。assemble.mjs はGLTFLoaderで読み込み、衣装と仮面を本体のボーンに再バインドする。GLTFLoaderではボーン名のコロンが除かれるため、読み込み後は mixamorigRightHand 等で参照する。

```js
import {loadNoir,createNoir} from './assemble.mjs'
const data=await loadNoir(async file=>{
  const res=await fetch('/avatars/'+file)
  if(!res.ok) throw Error(file)
  return res.arrayBuffer()
},true) // true = 卓用。画質ごとに1回だけロード
const p=createNoir(data,'horse','suit')
scene.add(p.root)
p.play('Idle')
p.wear('owl','jacket')
p.color('#153844')
// 毎フレーム p.mixer.update(deltaSeconds)
// 9席分は同じdataでcreateNoirを9回呼ぶ
```

## 動作
全65ボーン、Mixamo系の名前と親子関係。指各3節と先端。全パーツのバインド姿勢は着席で統一。MixamoのTポーズからの流用にはリターゲットが必要。1頂点4影響以下。anim.glb は30fps。Idle 4秒、Peek 2秒、Check 1.2秒、Bet 1.6秒、Fold 1.3秒、Win 2.3秒、Lose 2.5秒。Idleは呼吸、首、素体の瞬き。仮面は不透明。anim.glb内に瞬きチャンネルのための非表示1点がある。実行時はanimationsだけを利用し、シーンは追加しない。

playは確認用にループ。実戦ではIdle以外をLoopOnceにし、finishedでIdleへ。カードとチップはゲーム側のオブジェクト。HTMLでは小道具を同期している。GLB内には小道具やSEを含まない。

## 確認範囲
triangles.csv は非表示パーツも含む全三角形数。playback.csv は表示分と再生テスト。glTF検証はvalidation.txt。geometry.csv は7動作全サンプルでの肩・肘域の辺の最大伸び、初期位置で一致した頂点の離れ、手袋の最低高さ。閾値の目安は卓高0.744 m。studio.png、table.png はBet開始0.70秒の形状確認用で、簡易色に置換。行は馬・ジャッカル・白梟・紅狐、列はスーツ・立ち襟・タンクトップ。衣装内の頭胴は非表示での確認。全頂点の衝突を全角度・任意の外部モーションで保証する試験ではない。9席はCPUでの同時再生確認。iPhone実機の描画速度、公開版とTestFlightの組み込みは未確認。
