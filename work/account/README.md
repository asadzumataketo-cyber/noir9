# 登録の方法(Apple・Google・メール)

本人の決定(2026-12-28)で Claude が作った。土台は `codex/app-staging-integration` の f23d11c。`outputs/` は入れていないので、合わせたあとに作り直す。

## 流れ
- 会員証の数字は、今ある記録だけ(チップ・持ち物・パスの進みに数えた対戦・始めた日・公開ID)。全部の対戦の数はまだ記録がないので出さない
- 6桁の番号は、そろったらそのまま進む
- 最初の画面: 見た目を選び、3つのどれかで「続ける」。前に登録した人は前のデータへ、初めての人は新しく作って登録まで終わる。「ゲストで始める」と引き継ぎコードは今まで通り
- アカウント画面: ゲストで遊んだ人が、チップと持ち物をそのままに登録する。3つとも足せる。前のデータへの切り替えとログアウトもここ
- 確かめるのは全部サーバー(`identity.mjs`)。同じメールでも、方法が違えば別の物として扱い、合わせない。もう別のデータに付いている方法は奪わない
- 停止中の人は、どの方法で入っても理由と退会だけ。退会で、つながりとメールの番号も消える

| ファイル | 役目 |
|---|---|
| identity.mjs | つなぐ・戻る・作る。メールの番号(10分、1回、5回まで。同じ住所は1分に1通、1時間に5通、1日に10通) |
| google.mjs・../shop/apple.mjs | 署名・出した所・宛先・期限・合言葉の確かめ |
| mailer.mjs | Brevo でメールを送る |
| methods.mjs・entry.mjs・session.mjs | 画面側 |
| gate.mjs | 見た目「会員証」(本人の選択 2026-12-28)。最初の画面・メール・番号・アカウント・切り替え・退会・停止中・お試しで共通 |
| fakes.mjs | 試験だけの作り物 |

保存の表は `105_email_codes` を足しただけ。メールの住所も番号も、ハッシュだけを残す。つながりは今ある `player_identities` を使う。

## 要る設定(鍵は GitHub に入れない)
ない方法は、ボタンごと出ない。

| 置く所 | 名前 | 中身 |
|---|---|---|
| Render | GOOGLE_CLIENT_ID・GOOGLE_CLIENT_SECRET | Google の「ウェブ」のクライアント |
| Render | GOOGLE_IOS_CLIENT_ID | Google の「iOS」のクライアント |
| Render | BREVO_API_KEY・MAIL_FROM | メールを送る鍵と差出人 |
| codemagic.yaml | NOIR_APPLE_SIGNIN: "1" | Apple の画面で許可を入れ、プロファイルを取り直したあとに変える |
| codemagic.yaml | NOIR_GOOGLE_IOS | iOS のクライアントID(秘密ではない) |

- どの方法も、保存先(DATABASE_URL)がつながっている所だけで動く
- アプリの Google は部品 `@capawesome/capacitor-google-sign-in` 9.1.0(MIT、無料、今の Apple の部品と同じ作者)が要る。**本人の返事がまだなので入れていない。** 入れる時は `mobile/package.json` に1行足す。画面とサーバーはもうできている
- Google の戻り先に登録する住所: `https://noir9-staging.onrender.com/lounge` と `https://noir9.onrender.com/lounge`

## 試験
```
NOIR_TEST_DB=…空の試験用DB node work/signintest.mjs
NOIR_SERVER=https://example.invalid node work/pack.cjs
NOIR_TEST_DB=…空の試験用DB NOIR_CHROME=…chromium node work/signinflow.cjs [画像の出力フォルダ]
```

## まだ確かめていない事
- 本物の Apple・Google・メールでの登録(作り物だけ)。iPhone の実機と Xcode での組み立て

## 申請の前に残る事
- Apple は、退会した時に Apple 側のつながりも切る(トークンの取り消し)ことを求めている。Apple の鍵(.p8)が要るので、まだ作っていない
- Apple の印を、Apple が配っている公式の絵に替える(`gate.mjs` の ICON.apple)。今は iPhone の書体に入っている字で、本人が Apple のサイトから落とした絵が要る。Google の印は、Google が配っている絵(`art/home/google-g.png`、Google の公開元 googlesignin-ios、Apache-2.0)を入れてある
- App Store の「プライバシー」の申告に、メールの住所を足すか見直す
