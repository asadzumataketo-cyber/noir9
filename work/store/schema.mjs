// NOIR 専用 PostgreSQL の表(指示書 9節、ROYAL NOIR 設計書 13節)。
// すべて CREATE ... IF NOT EXISTS で、既存の表や行を消したり書き換えたりしない。番号順に1回だけ流す。
export const MIGRATIONS = [
  ['001_accounts_cosmetics', `
create table if not exists players (
  id bigint generated always as identity primary key,
  public_id text not null unique,
  display_name text not null,
  status text not null default 'active',       -- active / suspended
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
-- 端末ごとの合言葉(ハッシュだけ保存)。同じアカウントを複数の端末で使える
create table if not exists player_devices (
  id bigint generated always as identity primary key,
  player_id bigint not null references players(id),
  secret_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
-- 別の端末への引き継ぎコード(1回だけ・10分)
create table if not exists transfer_codes (
  code_hash text primary key,
  player_id bigint not null references players(id),
  expires_at timestamptz not null,
  used_at timestamptz
);
-- アイテムのマスター。起動時にマニフェストから同期する(マニフェストにない行は消さず published=false にする)
create table if not exists cosmetic_items (
  item_id text primary key,
  name text not null,
  category text not null,
  slot text not null,
  description text not null default '',
  rarity text not null,
  model_path text, texture_path text, thumbnail_path text,
  animation jsonb,
  obtain jsonb not null,
  season_id text,
  is_starter boolean not null default false,
  published boolean not null default true,
  rig text,
  sort_order int not null default 0,
  version int not null default 1,
  art text not null,
  look jsonb not null default '{}',
  synced_at timestamptz not null default now()
);
create table if not exists user_inventory (
  player_id bigint not null references players(id),
  item_id text not null references cosmetic_items(item_id),
  source_key text not null,
  granted_at timestamptz not null default now(),
  primary key (player_id, item_id)
);
create table if not exists user_equipment (
  player_id bigint primary key references players(id),
  equipment jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists user_avatar_settings (
  player_id bigint primary key references players(id),
  settings jsonb not null,
  updated_at timestamptz not null default now()
);
-- 付与・獲得・交換の履歴。(本人, 付与の理由キー, アイテム) で一意なので、同じ付与を何度流しても1件
create table if not exists inventory_transactions (
  id bigint generated always as identity primary key,
  player_id bigint not null references players(id),
  item_id text not null,
  kind text not null,              -- grant / reward / admin_grant / revoke
  source_key text not null,        -- 例: starter:v1, season:2027-01:free:3
  created_at timestamptz not null default now(),
  note text,
  unique (player_id, source_key, item_id)
);
create table if not exists user_achievements (
  player_id bigint not null references players(id),
  achievement_id text not null,
  achieved_at timestamptz not null default now(),
  detail jsonb,
  primary key (player_id, achievement_id)
);
create table if not exists bot_profiles (
  bot_id text primary key,
  name text not null,
  country_code text not null,
  bot_type text not null,
  style jsonb not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
create table if not exists bot_equipment (
  bot_id text primary key references bot_profiles(bot_id),
  equipment jsonb not null,
  updated_at timestamptz not null default now()
);
create table if not exists season_rewards (
  season_id text not null,
  track text not null,             -- free / premium / ranking
  level int not null,
  item_id text not null references cosmetic_items(item_id),
  primary key (season_id, track, level)
);
-- 運営の設定(卓ごとの BOT 上限など)
create table if not exists admin_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
`],
  ['002_wallet_tournament_prizes', `
-- 保有チップ(ゲーム内通貨)。換金・購入はしない。残高は0未満にならない
create table if not exists wallets (
  player_id bigint primary key references players(id),
  chips bigint not null default 0 check (chips >= 0),
  updated_at timestamptz not null default now()
);
-- 出入りの記録。(本人, 理由キー) で一意なので、同じ支払い・払い戻し・賞金を2回流しても1件
create table if not exists wallet_transactions (
  id bigint generated always as identity primary key,
  player_id bigint not null references players(id),
  amount bigint not null,          -- 入金は正、支払いは負
  balance bigint not null,         -- 処理後の残高
  kind text not null,              -- start / refill / entry / refund / prize
  ref text not null,               -- 例: t:ABCD2345:entry:1
  event text,                      -- トーナメントのコード
  created_at timestamptz not null default now(),
  unique (player_id, ref)
);
-- 賞金の精算が済んだトーナメント(サーバーの再起動で消えた大会の参加費を払い戻すのに使う)
create table if not exists tourney_settlements (
  event text primary key,
  pool bigint not null,
  entries int not null,
  settled_at timestamptz not null default now()
);
`],
  // BOT の戦績と成長(bots/growth.mjs)。列を足すだけで、今のデータは消さない
  ['002_bot_growth', `alter table bot_profiles add column if not exists growth jsonb not null default '{}'::jsonb;`],
  // シーズンのパスと会員番号(season/book.mjs)。表と列を足すだけで、今のデータは消さない
  ['003_season_pass', `
create table if not exists season_players (
  season_id text not null,         -- 'YYYY-MM'(日本時間の月)
  player_id bigint not null references players(id),
  carry int not null default 0,    -- 次の段階までに遊んだ回数(0〜2)
  seen text[] not null default '{}', -- 受け取りの画面を見せた報酬
  created_at timestamptz not null default now(),
  primary key (season_id, player_id)
);
-- 済んだ課題。1つ = 1段階。(シーズン, 本人, 課題) で一意なので、同じ課題を2回数えない
create table if not exists season_clears (
  season_id text not null,
  player_id bigint not null references players(id),
  mission text not null,
  source text not null,            -- answer(自分で解いた) / hands(卓で3回遊んだ)
  created_at timestamptz not null default now(),
  primary key (season_id, player_id, mission)
);
-- 進みに数えた対戦。同じ対戦を2回数えない(1人1シーズンで多くても150行)
create table if not exists season_hands (
  season_id text not null,
  player_id bigint not null references players(id),
  hand text not null,
  primary key (season_id, player_id, hand)
);
-- 買った物の記録。transaction_id は店(Apple)の番号で、1つの買い物は1件だけ
create table if not exists purchases (
  transaction_id text primary key,
  store text not null,             -- apple
  environment text not null,       -- Production / Sandbox
  player_id bigint not null references players(id),
  product_id text not null,
  season_id text not null,
  status text not null default 'active',   -- active / refunded
  purchased_at timestamptz not null,
  updated_at timestamptz not null default now()
);
create index if not exists purchases_player on purchases(player_id, season_id);
-- 会員番号: 始めた順。消えた人の番号も使い回さない
create table if not exists counters (name text primary key, value bigint not null);
alter table players add column if not exists member_no bigint unique;
update players p set member_no=n.no from (select id,row_number() over(order by created_at,id) no from players) n where p.id=n.id and p.member_no is null;
insert into counters(name,value) select 'member_no',coalesce(max(member_no),0) from players on conflict(name) do nothing;
`],
  // 買い物の値段と返金の順番、生まれた年と月(上限のため1回だけ聞く)、Apple とのつながり(番号はハッシュだけ)
  ['004_shop_identity', `
alter table purchases add column if not exists price int not null default 0;
alter table purchases add column if not exists noticed_at timestamptz;
create table if not exists buyer_births (player_id bigint primary key references players(id), birth text not null, created_at timestamptz not null default now());
create table if not exists player_identities (
  provider text not null, subject text not null,
  player_id bigint not null references players(id),
  created_at timestamptz not null default now(),
  primary key (provider, subject), unique (provider, player_id)
);
`],
  // 毎日の課題の進み(daily.mjs)。1人1行で、日が変わると同じ行を使い回す。もらったチップは wallet_transactions に残る
  ['005_daily_progress', `
create table if not exists daily_progress (
  player_id bigint primary key references players(id),
  day text not null,               -- 'YYYY-MM-DD'(日本時間)
  hands int not null default 0,
  won boolean not null default false,
  mode boolean not null default false,
  last text not null default ''    -- 最後に数えた対戦(同じ対戦を2回数えない)
);
`],
  // くじのチケット(ticket/box.mjs)。1枚1行。表を足すだけで、今のデータには触らない。
  // source: 配った理由。ログインの日数と無料の課題の日数だけを受け付け、買い物・パス・おわびなど、ほかの理由の行は表が断る
  ['006_tickets', `
create table if not exists tickets (
  id bigint generated always as identity primary key,
  player_id bigint not null references players(id),
  rarity text not null check (rarity in ('COMMON','RARE','EPIC','LEGENDARY','MYTHIC')),
  source text not null check (source ~ '^(login|clear):[0-9]{4}-[0-9]{2}:[0-9]{1,2}$'),   -- 例 login:2027-02:5(その月の5日目)
  created_at timestamptz not null default now(),
  opened_at timestamptz,           -- 空なら、まだ削っていない
  grade int check (grade between 1 and 7),
  chips bigint check (chips > 0),
  n int,                           -- 引いた番号(0〜99999)
  table_version text,              -- 引いた時の確率の表の番号
  draw_key text,                   -- 画面が作った合言葉(同じ合言葉では1回だけ)
  unique (player_id, source), unique (player_id, draw_key),
  check ((opened_at is null) = (chips is null) and (chips is null) = (grade is null) and (chips is null) = (draw_key is null))
);
`],
  // 007(くじの 006 と番号がぶつかったので、あとに回した。中身は同じ)。NOIR 9 の大会(参加無料)に出た記録。1日の回数を数えるのに使う。保有チップの表と前の参加費の記録には触らない
  ['007_tourney_entries', `
create table if not exists tourney_entries (
  event text not null,             -- 大会1回ごとの番号
  player_id bigint not null references players(id),
  created_at timestamptz not null default now(),
  primary key (event, player_id)
);
create index if not exists tourney_entries_player on tourney_entries(player_id, created_at);
`],
  // 種類ごとの1日の回数のため、どの種類の大会かも残す
  ['007_tourney_entries_kind', `alter table tourney_entries add column if not exists kind text not null default '';`],
  // 毎日のボーナスの画面で、今日の分を見た印(daily.mjs)。1人1行。チップの記録(wallet_transactions)とは別で、チップは動かさない
  ['009_daily_opened', `
create table if not exists daily_opened (
  player_id bigint primary key references players(id),
  day text not null                -- 'YYYY-MM-DD'(日本時間)
);
`],
  ['100_profiles', `
create table if not exists social_profiles (
 player_id bigint primary key references players(id), tag text unique not null,
 show_activity boolean not null default false, renamed_at timestamptz,
 requested_at timestamptz, invited_at timestamptz, reported_at timestamptz
);
`],
  ['101_friends', `
create table if not exists social_links (
 player_id bigint not null references players(id), peer_id bigint not null references players(id),
 accepted boolean not null default false, primary key(player_id,peer_id), check(player_id<>peer_id)
);
create table if not exists social_invites (
 player_id bigint not null references players(id), peer_id bigint not null references players(id),
 code text not null, expires_at timestamptz not null, primary key(player_id,peer_id), check(player_id<>peer_id)
);
`],
  ['102_reports_blocks', `
create table if not exists social_blocks (
 player_id bigint not null references players(id), peer_id bigint not null references players(id),
 primary key(player_id,peer_id), check(player_id<>peer_id)
);
create table if not exists social_reports (
 player_id bigint not null references players(id), peer_id bigint not null references players(id),
 reason text not null, reported_at timestamptz not null default now(), primary key(player_id,peer_id), check(player_id<>peer_id)
);
`],
  ['103_report_review', `
alter table social_reports add column if not exists reviewed_at timestamptz;
alter table social_reports add column if not exists reported_name text;
`],
  // 運営がアカウントを止めた・戻した・賞金を取り消した・賞金を戻した記録(stops.mjs)。表を足すだけで、今のデータは消さない
  ['008_account_stops', `
create table if not exists account_stops (
  id bigint generated always as identity primary key,
  player_id bigint not null references players(id),
  act text not null check (act in ('stop','restore','void','unvoid')),
  reason text not null,
  event text,                      -- 賞金の時だけ: 大会1回ごとの番号
  amount bigint,                   -- 賞金の時だけ: 動かしたチップ
  by_id bigint not null references players(id),   -- した人(運営のアカウント)
  created_at timestamptz not null default now()
);
create index if not exists account_stops_player on account_stops(player_id, id);
`],
  // メールで届く6桁の番号(account/identity.mjs)。表を足すだけ。メールの住所も番号も、そのままは残さない
  ['105_email_codes', `
create table if not exists email_codes (
 flow_hash text primary key,      -- 番号を頼んだ端末だけが持つ合言葉のハッシュ
 subject text not null,           -- メールの住所のハッシュ(player_identities.subject と同じ形)
 code_hash text not null,         -- 合言葉と番号を合わせたハッシュ
 player_id bigint references players(id),   -- 今のアカウントに付ける時だけ。その人しか使えない
 tries int not null default 0,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 used_at timestamptz
);
create index if not exists email_codes_subject on email_codes(subject, created_at);
`],
  // レート戦のシーズン順位(Elo)とシーズン終了時の上位チップ配布記録(ranked.mjs)
  ['106_ranked_ratings', `
create table if not exists player_ratings (
  season_id text not null,
  player_id bigint not null references players(id),
  rating int not null default 1500,
  games int not null default 0,
  wins int not null default 0,
  peak int not null default 1500,
  updated_at timestamptz not null default now(),
  primary key (season_id, player_id)
);
create index if not exists player_ratings_rank on player_ratings(season_id, rating desc, wins desc, games desc);
create table if not exists ranked_payouts (
  season_id text not null,
  player_id bigint not null references players(id),
  rank int not null,
  chips bigint not null,
  paid_at timestamptz not null default now(),
  primary key (season_id, player_id)
);
`],
]
