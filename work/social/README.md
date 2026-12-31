# NOIR 9 交流機能の引き継ぎ

1. 起点は staging の 2726ab1。本人から連絡後、Claude が最新の staging と合わせて競合箇所を報告する。公開と申請は別途判断。
2. 「交流 → CLUB」で会員証、名前変更、公開ID検索、申請、承認、解除、通報、ブロック、招待の確認。直近5分の利用表示は初期オフ。名前は2〜12文字、変更間隔は1分。
3. 友達の卓の招待画面でフレンドに送信。受信一覧の表示は10分、参加可否は既存の参加処理で判定。ブロックは交流機能内のみで同卓は防がない。
4. 会員証と招待は4サイズのPNGとリンクに対応。画像の共有可否は端末による。初めて会員証を開いた人はゲスト登録・引き継ぎ後に検索結果へ戻る。申請は手動。QRのリンクはWeb用。アプリで直接開くには別途Universal Linksの設定と実機確認が必要。
5. ラウンジでゲスト登録、Apple連携、復帰、引き継ぎ、連携後の端末別ログアウト、退会。購入用の依存関係を残し、AppleSignIn 9.0.0の同期、Sign in with Appleの権限・署名、実機での復帰を確認。
6. 保存は100_profiles、101_friends、102_reports_blocks、103_report_review。運営は「交流 → CLUB → 通報の確認」で未確認分を古い順に100件ずつ確認。同じ組の再通報は最新の内容だけを残す。確認済みにしても利用制限はかからない。両者どちらかの退会で通報も削除。対応手順と保持方針を運営で確認。
7. 統合後にcheck、apitest、storetest、shoptest、socialtestを再実行。DB試験ごとに空の試験用PostgreSQLをNOIR_TEST_DBに指定。本番データは使わない。
8. NOIR_SERVER=https://noir9-staging.onrender.com node work/pack.cjs で再生成し、OLDにmainのoutputs/NOIR9を指定してmigrateflow.cjsを実行。生成物はこの枝に含めていない。
9. 今回の移行試験と画面試験では環境の制約でNodeのネットワーク一覧をループバックだけに置き換えた。iPhoneでのApple認証、QRのカメラ読み取り、各SNSへの送信は未確認。
