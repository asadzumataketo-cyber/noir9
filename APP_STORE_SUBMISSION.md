# NOIR 9 — App Store 本番提出キット

App Store Connect に入力するメタデータ・URL・年齢制限・プライバシー申告・審査メモをそのままコピペできるようまとめています。

---

## 1. 本番ビルドのアップロード手順（Codemagic）

1. **Render**（`https://noir9.onrender.com`）が最新 `main` ブランチで稼働し、`/privacy` と `/support` が開くことを確認（審査期間中はスリープ防止のため Starter 以上推奨）。
2. **Codemagic**（https://codemagic.io/apps）→ `noir9` → **Start new build**
   - **Branch**: `main`
   - **Workflow**: **`iOS App Store (本番提出)` (`ios-appstore`)**
   - ※ `ios-appstore` は `testFlightInternalTestingOnly` を外しているため、アップロード完了後にそのまま App Store 審査ビルドとして選択できます。
3. ビルド完了後、App Store Connect の **配布 > ビルド** に反映されたら選択し、下の情報を貼り付けて **「審査へ提出」**。

---

## 2. アプリ基本情報（コピペ用）

| 項目 | 入力値 |
| --- | --- |
| **アプリ名** | `NOIR 9` |
| **サブタイトル（日本語 / 30文字以内）** | `一人称3Dテキサスホールデム・ポーカー` |
| **サブタイトル（英語 / 30 chars）** | `First-Person 3D Texas Hold'em` |
| **カテゴリ（プライマリ）** | ゲーム ＞ カード |
| **カテゴリ（セカンダリ）** | ゲーム ＞ カジノ |
| **プライバシーポリシー URL** | `https://noir9.onrender.com/privacy` |
| **サポート URL** | `https://noir9.onrender.com/support` |
| **バンドル ID** | `com.asazumataketo.noir9` |

### キーワード（日本語 / 100文字以内）
```text
ポーカー,テキサスホールデム,3Dポーカー,一人称,カードゲーム,オンラインポーカー,レート戦,トーナメント,テキサス,ホールデム,チップ,ランキング,AI対戦
```

### キーワード（英語 / 100 chars）
```text
poker,texas holdem,3d poker,first person,card game,online poker,ranked,tournament,chips,table
```

### プロモーション用テキスト（日本語 / 170文字以内）
```text
秘密のVIPサロンへようこそ。一人称視点の3D空間でカードをめくり、チップを投げ、仮面を纏ったライバルと駆け引きする本格9人卓テキサスホールデム。無料参加のシーズン制レート戦＆チップ所持ランキングも開催中！
```

### 概要・説明文（日本語）
```text
「NOIR 9」は、秘密のVIPポーカークラブを舞台にした一人称視点・本格3Dテキサスホールデムポーカーです。

■ 圧倒的没入感の一人称3Dテーブル
・手元のカードをスワイプしてそっとめくる「ピーク操作」
・チップを掴んで投げ入れるリアルなベット・レイズ・オールイン演出
・仮面とタキシードを纏った対戦相手たちの視線、チップ弄り、駆け引きの仕草をリアルに再現

■ 無料で競う「シーズン制レート戦」＆ランキング
・参加無料のシーズン制レート戦で全国のプレイヤーとEloレートを競い合おう
・シーズン終了時に上位100名へ大量のゲーム内チップを自動配布
・保有チップ所持ランキングもリアルタイム掲載

■ プレイスタイルに合わせた豊富なモード
・すぐ遊ぶ（2〜9人公開卓・AI補充あり）
・レート戦（シーズン制ランクマッチ）
・AIと練習 / BOT対戦（待ち時間ゼロで9人卓をいつでもプレイ）
・人だけの卓 / 招待コードの友達戦 / 公式トーナメント

■ プライベートラウンジで自分だけの装いを
・仮面、スーツ、腕時計、カード・チップの着せ替えを3Dラウンジで自由にコーディネート

※本アプリ内のチップはゲーム内専用の仮想通貨です。現金・景品その他の有価物への換金・交換はできません。
※本アプリは18歳以上を対象とした娯楽用ポーカーゲームです。
```

### Description (English)
```text
Welcome to NOIR 9 — an immersive first-person 3D Texas Hold'em poker club set in a secret Art Deco VIP lounge.

• First-Person 3D Table Experience: Peek at your hole cards with a natural swipe, toss chips into the pot, and read masked opponents as they fidget with their stacks and cards.
• Free Seasonal Ranked Mode & Leaderboards: Compete for Elo rating every season with zero entry fee, climb the chip holdings leaderboard, and earn virtual chip rewards for top 100 seasonal placements.
• Play Your Way: Quick Play (2–9 players), Ranked Matches, Practice vs AI, Humans-Only tables, Private Friend Tables via invite code, and Tournaments.
• Private 3D Lounge: Customize your mask, tailored suit, card backs, and accessories.

Note: All chips in NOIR 9 are virtual in-game currency with no real-world monetary value and cannot be redeemed for cash or prizes. Intended for adult audiences (17+/18+) for entertainment purposes only.
```

---

## 3. 年齢制限指定（Age Rating）

App Store Connect の質問表で以下を選択してください：
- **擬似ギャンブル（Simulated Gambling）**: **頻繁／極度（Frequent/Intense）**
- **それ以外の項目**: すべて **なし（None）**
- → 自動判定：**17+ / 18+**（リアルマネーギャンブルではない旨のチェックは「いいえ」）

---

## 4. App のプライバシー（データ収集申告）

- **トラッキング（ATT / IDFA）**: **使用しない**
- **収集するデータ**（ユーザーに関連付けられるデータ）：
  - **ユーザーID**（アプリの機能：アカウント管理・ランキング）
  - **メールアドレス**（任意：メール認証を利用した場合のみ。アプリの機能）
  - **購入履歴**（アプリ内課金を利用した場合のみ。アプリの機能）
  - **診断 / 製品とのインタラクション**（不正防止・レート制限のみ。ユーザーに関連付けない）

---

## 5. App Review 情報（審査チーム向けメモ / Review Notes）

Sign-in required のチェック：**不要（OFF）**（ゲストとしてログインなしで全主要機能をテスト可能）

以下の英文メモを **App Review Notes** にそのまま貼り付けてください：

```text
Thank you for reviewing NOIR 9!

1. No Login Required to Test:
   - On the home screen, tap "すぐ遊ぶ" (PLAY) or open "対戦形式" (TABLES) -> "AI と練習する" (PRACTICE) / "BOT と対戦" (BOT TABLE) to immediately enter a 9-player first-person 3D Texas Hold'em table without creating an account.
   - Tap "ランキング" (top right) to view both the Chip Holdings Leaderboard and Seasonal Ranked Leaderboard.

2. Virtual Currency Only:
   - All chips are virtual in-game currency for entertainment only. No real-money gambling, cash-out, or real-world prizes exist in the app.

3. Account Creation & In-App Account Deletion:
   - Optional account creation is available inside "ラウンジ" (LOUNGE).
   - Users can permanently delete their account directly inside the app via: LOUNGE -> Account Settings -> Delete Account ("退会する").

4. Orientation:
   - The app is designed exclusively for landscape orientation.
```
