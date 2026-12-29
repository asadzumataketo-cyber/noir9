# NOIR 9 統合メモ 2026-12-29

次の作業は codex/noir9-unified-1229 から開始。既存の運用・販売条件は HANDOFF.md 第1章を参照。

- Claude 側の staging（wip/tidy-1228 と同じ 16ddb1b）を基準に登録・復帰、大会、デイリー、購入・くじの扱いを維持。販売は閉じたまま。旧版の券付与を復活させない。
- codex/app-staging-integration（cc913a9）のホーム、ラウンジ、手札、座席視点を統合。ローカルの卓面・照明・着座ポーズ・椅子モデルと検証スクリプトも追加。席の配置は維持。
- 競合した api.mjs、room.mjs、shop/shop.mjs は staging を採用。client.js は要素の存在確認を残し、home.css は Codex のレイアウトを採用。
- 編集先は work/。ルートで node work/pack.cjs を実行して outputs/NOIR9 を再生成。アプリ用は NOIR_SERVER を指定して生成。配布用の鍵・DBは同梱しない。

## 検証
work/ の pose-check、chair-check、seat-layout-test、handtest、herotest、chiptest、apitest、signintest、dailytest、tickettest、buytest が通過。DB はテストごとに空の PostgreSQL を使用。購入は模擬試験。公開・実決済・iPhone 実機の描画性能は未検証。
Chromium で homeflow.cjs と signinflow.cjs も通過。隔離環境でネットワーク一覧を取得できないため、試験時だけ os.networkInterfaces を空の一覧に置換。次は iPhone 横画面で手元、各席の見回し、ホームからの遷移を確認。
