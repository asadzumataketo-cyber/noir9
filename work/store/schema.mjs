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
]
