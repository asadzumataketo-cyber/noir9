# NOIR 9 開発引き継ぎ

スマホ横画面の2〜9人用テキサスホールデム。今回の依頼は BRIEF.md を参照。
このフォルダは現行版から独立した作業用コピー。配布用ファイルは outputs/NOIR9、編集対象は work にある。
本番への公開、外部アップロード、契約は行っていない。

## 起動
Node.js 24 で確認。以下はすべて、この README のあるフォルダから実行する。
同梱のビルド済み版は依存パッケージを追加せずに起動できる。

    node outputs/NOIR9/server.cjs

PCブラウザで http://127.0.0.1:8790/ を開く。スマホからは同じLAN内でPCのIPv4アドレスを使う。
サーバーは全ネットワークインターフェースで待ち受けるので信頼できるネットワークで試す。
既存の開発サーバーと同じPCで並行作業する場合は、下記のように別ポートを使う。PowerShellの例。

    $env:PORT='8791'
    $env:NOIR_HOST='127.0.0.1:8791'
    node outputs/NOIR9/server.cjs

この場合は http://127.0.0.1:8791/ を開く。別ターミナルでテストする場合も NOIR_HOST を同じ値にする。
元のPCのローカルIPは作業コピーのQR生成とテストから外した。スマホ用のQRが必要なら NOIR_HOST にPCのLAN内アドレスとポートを指定して再ビルドする。

## 編集と検証

    npm ci --prefix work
    node work/pack.cjs
    node work/check.mjs
    node work/mtest.mjs
    node work/short-allin.mjs

変更後はビルドし直してサーバーを再起動。再起動でメモリ上の対戦は消えるため、別ポートで確認する。
Edge と Playwright の結合テストは別ターミナルから node work/wide.cjs を実行する。テスト用の卓を作るため他の人のいない専用サーバーで行う。
スマホ実機でのFPSと発熱は未測定。ブラウザの画面サイズ模擬とは区別する。

## どこを編集するか

| ファイル | 担当 |
| --- | --- |
| work/multi.mjs | 複数人卓の配札、手番、レイズ条件、精算 |
| work/room.mjs | WebSocket、マッチング、手番時計、復帰、各端末への情報制限 |
| work/client.js | ロビーと対戦画面、各席の描画、アクションと履歴 |
| work/table.js | Three.js の卓、チップ、光源、カメラ |
| work/cards.js | カード形状、テクスチャ、配置とアニメーション |
| work/hall.js、club.glb | 会場とジャッカルの読み込み、頭部と上半身の動き |
| work/fx.mjs | 役の強調、音、シンプルモード |
| work/base.html、lobby.html、wide.css | 画面構成、スマホ横画面の配置 |
| work/game.mjs、practice.js | 共通の役評価とAI練習用の2人対戦 |
| work/pack.cjs | HTML・サーバーのバンドル、GLBコピー、QR生成 |

## 参照素材

reference/NOIR9-Table.png は変更前の実ゲーム画面。reference/NOIR9-Design.pdf は変更前の設計。reference/NOIR9-Animation.png はBlenderでレンダリングした参考カット。
blender/Noir.blend は元シーン、NOIR-Rig.blend は3ノード化したモデル、NOIR9-Animation.blend は編集用の6秒の参考タイムライン。
実行時は work/club.glb を使う。Blenderのタイムラインはゲーム本体の進行とは独立している。
Blender 4.3.2 の生成スクリプトは work/scene.py、export.py、motion.py。後者は出力した NOIR-Rig.blend を入力に使う。生成時に同名ファイルを上書きするため元データを残す。
