# NOIR 9 の素材フォルダ

着せ替えアイテムは **マニフェスト**(`cosmetics/manifests/<カテゴリー>.json`)が台帳です。
アイテムを足す・差し替えるときは、素材ファイルを置いてマニフェストの1件を書き換えるだけで、ゲーム本体のコードは変えません。

| フォルダ | 入れるもの | 形式 |
| --- | --- | --- |
| cosmetics/avatars | アバターの体(共通骨格 noir-rig-v1) | GLB |
| cosmetics/outfits | スーツ・衣装セット(同じ骨格にスキニング) | GLB |
| cosmetics/hairstyles | 髪型(頭の骨に付ける) | GLB |
| cosmetics/accessories | サングラス・時計・指輪・帽子 | GLB |
| cosmetics/shoes | 靴 | GLB |
| cosmetics/frames, nameplates, backgrounds | アイコンフレーム・ネームプレート・背景 | GLB または WebP |
| cosmetics/chips, cards, tables | チップ・カード・テーブルのスキン | WebP(テクスチャ)+必要なら GLB |
| cosmetics/emotes, effects | エモートと勝利・オールイン演出 | GLB(アニメーション)/設定 JSON |
| cosmetics/trophies | トロフィー | GLB |
| environments/private-lounge | ラウンジの部屋 | GLB |
| animations | 共通骨格用のアニメーション | GLB |
| textures | 共通テクスチャ(KTX2 / WebP) | |
| thumbnails/<カテゴリー>/<id>.webp | 一覧用の小さな画像 256×256 | WebP |

## マニフェストの1件
`id`(カテゴリー.名前)、`name`、`slot`(装備部位)、`rarity`(COMMON〜MYTHIC)、`obtain`(入手方法)、
`model` / `texture` / `thumbnail`(assets/ 以下のパス)、`rig`(共通骨格名)、`art`、`version` など。

- `art`: `game` = 完成してゲームで使っている素材 / `source` = 原画はあるが未組み込み / `placeholder` = 仮素材(コードで作る仮モデル)。
  **仮素材を完成と報告しない**ための印なので、完成素材を入れたときだけ `game` にする。
- `published: false` にすると一覧にも出ず、装備もできない。
- 差し替えたら `version` を1つ上げる(ブラウザの読み込み直しに使う)。

## ライセンス
商用利用の条件を確認できない素材は入れない。外部素材を使うときは `LICENSES.md` に出典・作者・ライセンスを書く。
