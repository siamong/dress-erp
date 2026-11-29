-- ═══════════════════════════════════════════════════════════════════
-- BELLE EPOQUE ERP — 운영 서버 (1차: 직원 ERP + 홈페이지)
--
-- 보안 원칙
--  * 모든 테이블은 비공개 스키마 app 에 둔다. public 스키마에는 테이블이 없고,
--    클라이언트는 아래 SECURITY DEFINER 함수로만 데이터에 접근한다.
--  * 직원 함수는 (1) 로그인 (2) app.staff 활성 (3) MFA(aal2) 를 모두 검사한다.
--  * 홈페이지(anon) 함수는 입력을 서버에서 다시 검증하고, 요청 횟수를 제한하며,
--    공개해도 되는 필드만 돌려준다.
--  * 모든 변경은 app.erp_ops 에 행위자 · 시각 · IP 와 함께 남는다(감사 기록).
-- ═══════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
revoke all on schema app from public, anon, authenticated;

-- ── 테이블 ──────────────────────────────────────────────────────────
create table app.staff (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  erp_user_id text not null unique,          -- ERP 안의 DB.users[].id
  role        text not null check (role in ('owner','manager','stylist','office','helper')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table app.erp_state (
  id         int primary key default 1 check (id = 1),
  doc        jsonb not null,
  rev        bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table app.erp_ops (
  rev     bigserial primary key,
  at      timestamptz not null default now(),
  actor   uuid,                     -- 직원 auth uid (홈페이지는 null)
  kind    text not null,            -- 'staff' | 'web' | 'system'
  reason  text,
  ip      text,
  ops     jsonb not null
);
create index erp_ops_at on app.erp_ops(at);

create table app.rl (k text not null, at timestamptz not null default now());
create index rl_k_at on app.rl(k, at);

create table app.qna_secret (qna_id text primary key, phone text not null, pw_hash text not null);

create table app.members (
  phone      text primary key,
  client_id  text not null,
  pw_hash    text not null,
  verified   boolean not null default false,   -- 샵이 본인 확인 후 true
  agree      jsonb not null,
  created_at timestamptz not null default now()
);

alter table app.staff      enable row level security;
alter table app.erp_state  enable row level security;
alter table app.erp_ops    enable row level security;
alter table app.rl         enable row level security;
alter table app.qna_secret enable row level security;
alter table app.members    enable row level security;
-- 정책을 만들지 않으므로 SECURITY DEFINER 함수 외에는 아무도 읽고 쓸 수 없다.

-- ── 공통 도우미 ─────────────────────────────────────────────────────
create or replace function app.client_ip() returns text
language sql stable set search_path = '' as $$
  select coalesce(
    nullif(current_setting('request.headers', true)::json->>'cf-connecting-ip', ''),
    nullif(trim(split_part(current_setting('request.headers', true)::json->>'x-forwarded-for', ',', 1)), ''),
    'unknown');
$$;

-- 요청 횟수 제한: 창(win) 안에서 max 회를 넘으면 예외
create or replace function app.hit(p_key text, p_max int, p_win interval) returns void
language plpgsql set search_path = '' as $$
begin
  delete from app.rl where at < now() - interval '2 days';
  if (select count(*) from app.rl where k = p_key and at > now() - p_win) >= p_max then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into app.rl(k) values (p_key);
end $$;

-- 홈페이지 입력 정리: 앞뒤 공백 제거, 길이 제한, HTML 특수문자 무력화, 제어문자 제거
create or replace function app.clean(p text, p_max int) returns text
language sql immutable set search_path = '' as $$
  select left(
    regexp_replace(
      replace(replace(replace(replace(trim(coalesce(p, '')), '<', '＜'), '>', '＞'), '"', '＂'), '`', '｀'),
      '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g'),
    p_max);
$$;

create or replace function app.digits(p text) returns text
language sql immutable set search_path = '' as $$ select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'); $$;

create or replace function app.fmt_phone(p text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(app.digits(p), '^(\d{3})(\d{3,4})(\d{4})$', '\1-\2-\3');
$$;

create or replace function app.now_str() returns text
language sql stable set search_path = '' as $$ select to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'); $$;

create or replace function app.today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Seoul')::date; $$;

create or replace function app.rand_id(p_prefix text) returns text
language sql volatile set search_path = '' as $$
  select p_prefix || '-W' || upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 10));
$$;


-- 작업 기록 앞에 추가(최대 300개)
create or replace function app.log_add(p_log jsonb, p_txt text) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(e order by o), '[]'::jsonb) from (
    select e, o from jsonb_array_elements(jsonb_build_array(jsonb_build_object('t', to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'), 'txt', p_txt, 'by', 'web'))
                                         || coalesce(p_log, '[]'::jsonb)) with ordinality t(e, o)
    where o <= 300) z;
$$;

-- ── 직원 확인 ───────────────────────────────────────────────────────
create or replace function app.staff_role() returns text
language plpgsql stable set search_path = '' as $$
declare r text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if coalesce(auth.jwt()->>'aal', '') <> 'aal2' then raise exception 'mfa_required' using errcode = '28000'; end if;
  select role into r from app.staff where user_id = auth.uid() and active;
  if r is null then raise exception 'not_staff' using errcode = '42501'; end if;
  return r;
end $$;

-- 쓰기 권한(서버에서 강제). ERP 안의 메뉴 권한표(acl)를 그대로 따른다.
--  * 대표: 모두
--  * 직원 계정(users) · 권한표(acl/aclx) · 회사 정보: '운영(ops)' RW 인 역할만.
--    단, 대표가 아니면 누구도 직원의 등급(role) · 사용 중지(off) · 이메일을 바꾸거나 직원을 지울 수 없다.
--    인사 권한(aclx.hr)이 있으면 직원 정보(이름 · 연락처 등)와 새 직원(대표 제외) 등록만 가능.
--  * 정산 · 회계(stl, settled, acc, ledger, taxInvoices): '정산(stl)' RW 인 역할만
--  * 홈페이지 콘텐츠(site): '홈페이지(cms)' RW 인 역할만
create or replace function app.op_allowed(p_role text, p_acl jsonb, p_aclx jsonb, op jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare top text := op->'p'->>0; n int := jsonb_array_length(op->'p'); leaf text; ops_rw boolean; hr boolean;
begin
  if p_role = 'owner' then return true; end if;
  if top in ('ver', 'savedAt', 'seq') then return true; end if;
  ops_rw := coalesce(p_acl->'ops'->>p_role, '') = 'RW';
  hr := coalesce((p_aclx->p_role->>'hr')::boolean, false);
  if top = 'users' then
    if not (ops_rw or hr) then return false; end if;
    if op->>'o' = 'ins' then return coalesce(op->'v'->>'role', '') in ('manager', 'stylist', 'office', 'helper') and coalesce(op->'v'->>'email', '') = ''; end if;
    if op->>'o' = 'ord' then return n = 1; end if;
    if n < 3 then return false; end if;
    leaf := op->'p'->>2;
    return leaf not in ('role', 'off', 'email', 'id');
  end if;
  if top in ('acl', 'aclx', 'company') then return ops_rw; end if;
  if top in ('stl', 'settled', 'acc', 'ledger', 'taxInvoices') then return coalesce(p_acl->'stl'->>p_role, '') = 'RW'; end if;
  if top = 'site' then return coalesce(p_acl->'cms'->>p_role, '') = 'RW'; end if;
  return true;
end $$;

-- ── 문서 연산(ops) 적용기 ───────────────────────────────────────────
-- 경로(segs): 문자열 = 객체 키, {"id": "..."} = id 를 가진 배열 원소
create or replace function app.resolve_path(p_doc jsonb, p_segs jsonb) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  outp text[] := '{}'; cur jsonb := p_doc; s jsonb; i int; n int; hit boolean;
begin
  for s in select value from jsonb_array_elements(p_segs) loop
    if jsonb_typeof(s) = 'object' then
      if cur is null or jsonb_typeof(cur) <> 'array' then return null; end if;
      hit := false; n := jsonb_array_length(cur);
      for i in 0 .. n - 1 loop
        if (cur->i->>'id') = (s->>'id') then outp := outp || i::text; cur := cur->i; hit := true; exit; end if;
      end loop;
      if not hit then return null; end if;
    elsif jsonb_typeof(s) = 'string' then
      if cur is not null and jsonb_typeof(cur) <> 'object' then return null; end if;
      outp := outp || (s #>> '{}');
      cur := case when cur is not null and jsonb_typeof(cur) = 'object' then cur->(s #>> '{}') else null end;
    else
      return null;
    end if;
  end loop;
  return outp;
end $$;

create or replace function app.apply_ops(p_doc jsonb, p_ops jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  d jsonb := p_doc; op jsonb; pth text[]; arr jsonb; item jsonb; after_id text; idx int; i int; n int; ids jsonb; res jsonb;
begin
  for op in select value from jsonb_array_elements(p_ops) loop
    if jsonb_typeof(op->'p') <> 'array' or jsonb_array_length(op->'p') = 0 then continue; end if;
    pth := app.resolve_path(d, op->'p');
    if pth is null then continue; end if;   -- 동시에 지워진 원소 등: 건너뜀

    if op->>'o' = 'set' then
      -- 부모가 있어야 함(없으면 건너뜀)
      if array_length(pth, 1) > 1 and d #> pth[1:array_length(pth, 1) - 1] is null then continue; end if;
      d := jsonb_set(d, pth, op->'v', true);

    elsif op->>'o' = 'del' then
      d := d #- pth;

    elsif op->>'o' = 'ins' then
      arr := d #> pth; item := op->'v';
      if arr is null or jsonb_typeof(arr) <> 'array' or jsonb_typeof(item) <> 'object' or item->>'id' is null then continue; end if;
      n := jsonb_array_length(arr); idx := null;
      for i in 0 .. n - 1 loop if (arr->i->>'id') = (item->>'id') then idx := i; exit; end if; end loop;
      if idx is not null then
        -- 같은 id 가 이미 있음: 같은 내용이면(재전송) 무시, 다르면 동시 등록 충돌
        if arr->idx <> item then raise exception 'id_conflict:%', item->>'id' using errcode = 'P0001'; end if;
      else
        after_id := op->>'a'; idx := -1;
        if after_id is not null then
          for i in 0 .. n - 1 loop if (arr->i->>'id') = after_id then idx := i; exit; end if; end loop;
          if idx = -1 then idx := n - 1; end if;   -- 기준 원소가 없으면 맨 뒤
        end if;
        select coalesce(jsonb_agg(e order by ord), '[]'::jsonb) into res from (
          select e, (o - 1) * 2 as ord from jsonb_array_elements(arr) with ordinality t(e, o)
          union all select item, idx * 2 + 1
        ) z;
        d := jsonb_set(d, pth, res, false);
      end if;

    elsif op->>'o' = 'ord' then
      arr := d #> pth; ids := op->'ids';
      if arr is null or jsonb_typeof(arr) <> 'array' or jsonb_typeof(ids) <> 'array' then continue; end if;
      select coalesce(jsonb_agg(e order by grp, pos), '[]'::jsonb) into res from (
        select e,
               case when k.p is null then 0 else 1 end as grp,
               coalesce(k.p, t.o) as pos
        from jsonb_array_elements(arr) with ordinality t(e, o)
        left join (select v #>> '{}' as id, p from jsonb_array_elements(ids) with ordinality x(v, p)) k
          on k.id = e->>'id'
      ) z;
      d := jsonb_set(d, pth, res, false);
    end if;
  end loop;
  return d;
end $$;


create or replace function app.strip_secrets(p_doc jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select p_doc
    || jsonb_build_object('users', coalesce((select jsonb_agg(u - 'pw') from jsonb_array_elements(coalesce(p_doc->'users', '[]')) u), '[]'::jsonb))
    || jsonb_build_object('cust', coalesce((select jsonb_object_agg(k, v - 'pw') from jsonb_each(coalesce(p_doc->'cust', '{}')) x(k, v)), '{}'::jsonb));
$$;

-- 내부: 연산을 적용하고 기록. 반드시 erp_state 행 잠금 안에서 호출.
create or replace function app.commit_ops(p_ops jsonb, p_kind text, p_reason text) returns bigint
language plpgsql set search_path = '' as $$
declare r bigint;
begin
  insert into app.erp_ops(actor, kind, reason, ip, ops)
    values (auth.uid(), p_kind, left(p_reason, 60), app.client_ip(), p_ops) returning rev into r;
  update app.erp_state set doc = app.apply_ops(doc, p_ops), rev = r, updated_at = now() where id = 1;
  return r;
end $$;

-- ═══════════════════════════════════════════════════════════════════
-- 직원(ERP) API
-- ═══════════════════════════════════════════════════════════════════

-- 로그인한 직원 정보
create or replace function public.erp_me() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r text; e text;
begin
  r := app.staff_role();
  select erp_user_id into e from app.staff where user_id = auth.uid();
  return jsonb_build_object('role', r, 'erp_user_id', e);
end $$;

-- 전체 문서 + 현재 rev
create or replace function public.erp_load() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  perform app.staff_role();
  select doc, rev into s from app.erp_state where id = 1;
  return jsonb_build_object('doc', s.doc, 'rev', s.rev);
end $$;

-- p_since 이후의 변경. 너무 많으면 전체를 다시 받으라고 알림.
create or replace function public.erp_since(p_since bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cur bigint; cnt int; res jsonb;
begin
  perform app.staff_role();
  select rev into cur from app.erp_state where id = 1;
  if p_since >= cur then return jsonb_build_object('rev', cur, 'batches', '[]'::jsonb); end if;
  select count(*) into cnt from app.erp_ops where rev > p_since;
  if cnt > 300 then return jsonb_build_object('rev', cur, 'reload', true); end if;
  select coalesce(jsonb_agg(jsonb_build_object('rev', rev, 'ops', ops, 'mine', actor is not distinct from auth.uid() and kind = 'staff') order by rev), '[]'::jsonb)
    into res from app.erp_ops where rev > p_since;
  return jsonb_build_object('rev', cur, 'batches', res);
end $$;

-- 변경 저장. 권한 검사 후 적용, p_since 이후 다른 사람의 변경을 함께 돌려줌.
create or replace function public.erp_push(p_since bigint, p_ops jsonb, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r text; op jsonb; top text; newrev bigint; others jsonb; owners int; acl jsonb; aclx jsonb;
begin
  r := app.staff_role();
  if jsonb_typeof(p_ops) <> 'array' then raise exception 'bad_ops'; end if;
  if jsonb_array_length(p_ops) > 5000 or octet_length(p_ops::text) > 4000000 then raise exception 'too_large'; end if;
  -- 비밀번호 값은 기록(erp_ops)에도 남기지 않는다
  select coalesce(jsonb_agg(case when jsonb_typeof(x.value->'v') = 'object' and x.value->'p'->>0 in ('users', 'cust')
                                 then jsonb_set(x.value, '{v}', (x.value->'v') - 'pw') else x.value end order by x.ordinality), '[]'::jsonb)
    into p_ops from jsonb_array_elements(p_ops) with ordinality x
   where not (x.value->'p'->>0 in ('users', 'cust') and (x.value->'p') @> '["pw"]'::jsonb);
  perform 1 from app.erp_state where id = 1 for update;
  select doc->'acl', doc->'aclx' into acl, aclx from app.erp_state where id = 1;
  for op in select value from jsonb_array_elements(p_ops) loop
    if op->>'o' not in ('set', 'del', 'ins', 'ord') or jsonb_typeof(op->'p') <> 'array'
       or jsonb_array_length(op->'p') = 0 or jsonb_typeof(op->'p'->0) <> 'string' then
      raise exception 'bad_op';
    end if;
    top := op->'p'->>0;
    if not app.op_allowed(r, acl, aclx, op) then raise exception 'forbidden:%', top using errcode = '42501'; end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('rev', rev, 'ops', ops) order by rev), '[]'::jsonb)
    into others from app.erp_ops where rev > p_since;
  newrev := app.commit_ops(p_ops, 'staff', p_reason);
  -- 비밀번호 같은 값이 문서에 남지 않게(로그인은 Supabase Auth 로만)
  update app.erp_state set doc = app.strip_secrets(doc) where id = 1
    and (jsonb_path_exists(doc, '$.users[*].pw') or jsonb_path_exists(doc, '$.cust.*.pw'));

  -- 대표가 직원 정보를 바꾸면 서버 권한(app.staff)도 맞춘다. 활성 대표는 최소 1명 유지.
  if r = 'owner' and exists (select 1 from jsonb_array_elements(p_ops) x where x.value->'p'->>0 = 'users') then
    update app.staff s set
      role   = case when u->>'role' in ('owner','manager','stylist','office','helper') then u->>'role' else s.role end,
      active = not coalesce((u->>'off')::boolean, false)
    from (select value as u from jsonb_array_elements((select doc->'users' from app.erp_state where id = 1))) z
    where s.erp_user_id = z.u->>'id';
    select count(*) into owners from app.staff where role = 'owner' and active;
    if owners = 0 then raise exception 'last_owner'; end if;
  end if;

  return jsonb_build_object('rev', newrev, 'others', others);
end $$;

-- 홈페이지 회원 본인 확인(샵에서 확인 후)
create or replace function public.erp_member_verify(p_phone text, p_ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.staff_role();
  update app.members set verified = p_ok where phone = app.digits(p_phone);
end $$;

-- QnA 답변 등은 문서 연산으로 처리. 비밀번호 해시는 직원도 볼 수 없다.

-- ═══════════════════════════════════════════════════════════════════
-- 홈페이지(anon) API
-- ═══════════════════════════════════════════════════════════════════

-- 공개 스냅샷: 홈페이지가 그리는 데 필요한 것만
create or replace function public.site_snapshot() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d jsonb; site jsonb; be jsonb; t date := app.today();
begin
  perform app.hit('snap:' || app.client_ip(), 120, interval '1 minute');
  select doc into d from app.erp_state where id = 1;

  be := coalesce(d->'site'->'be', '{}'::jsonb);
  be := be
    || jsonb_build_object('reviews', coalesce((
          select jsonb_agg(jsonb_build_object('id', r->>'id', 'name', r->>'name', 'wdate', r->'wdate', 'rate', r->'rate',
                                              't', r->'t', 'body', r->'body', 'img', r->'img', 'st', r->'st', 'at', r->'at'))
          from jsonb_array_elements(coalesce(be->'reviews', '[]')) r where r->>'st' = '게시'), '[]'::jsonb))
    || jsonb_build_object('qna', coalesce((
          select jsonb_agg(jsonb_build_object('id', q->>'id', 'cat', q->'cat',
                   'name', case when char_length(q->>'name') <= 1 then q->>'name'
                                else left(q->>'name', 1) || repeat('*', char_length(q->>'name') - 1) end,
                   'secret', q->'secret', 't', case when (q->>'secret')::boolean then to_jsonb('비밀글입니다'::text) else q->'t' end,
                   'body', case when (q->>'secret')::boolean then '""'::jsonb else q->'body' end,
                   'answer', case when (q->>'secret')::boolean then '""'::jsonb else q->'answer' end,
                   'st', q->'st', 'at', q->'at', 'aat', q->'aat', 'phone', '""'::jsonb, 'pw', '""'::jsonb))
          from jsonb_array_elements(coalesce(be->'qna', '[]')) q), '[]'::jsonb))
    || jsonb_build_object('events', coalesce((
          select jsonb_agg(e) from jsonb_array_elements(coalesce(be->'events', '[]')) e
          where coalesce((e->>'on')::boolean, true)), '[]'::jsonb));
  site := coalesce(d->'site', '{}'::jsonb) || jsonb_build_object('be', be);

  return jsonb_build_object(
    'ver', d->'ver', 'savedAt', d->'savedAt',
    'shop', d->'shop',
    'company', (select coalesce(jsonb_object_agg(k, v), '{}') from jsonb_each(coalesce(d->'company', '{}')) x(k, v)
                where k in ('name','en','type','bizNo','ceo','mailOrder','addr','addr2','tel','fax','email','privacyOfficer','hosting')),
    'site', site,
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('id', r->>'id', 'name', r->'name', 'floor', r->'floor', 'cap', r->'cap',
                                                           'feat', r->'feat', 'vip', r->'vip', 'on', r->'on'))
                        from jsonb_array_elements(coalesce(d->'rooms', '[]')) r), '[]'),
    'dresses', coalesce((select jsonb_agg(x - 'cost' - 'buy' - 'memo' - 'note' - 'hist' - 'vendor' - 'price0' - 'rentals')
                          from jsonb_array_elements(coalesce(d->'dresses', '[]')) x
                          where coalesce((x->>'show')::boolean, true) and not coalesce((x->>'retired')::boolean, false)), '[]'),
    'notices', coalesce(d->'notices', '[]'),
    'holidays', coalesce(d->'holidays', '{}'),
    'workdays', coalesce(d->'workdays', '{}'),
    'slotCtl', coalesce(d->'slotCtl', '{}') - 'ag',
    'ffCfg', coalesce(d->'ffCfg', '{}') - 'hist' - 'agx',
    'blocks', coalesce((select jsonb_agg(jsonb_build_object('id', b->>'id', 'date', b->'date', 'time', b->'time', 'room', b->'room'))
                         from jsonb_array_elements(coalesce(d->'blocks', '[]')) b where (b->>'date') >= (t - 1)::text), '[]'),
    'bookings', coalesce((select jsonb_agg(jsonb_build_object('id', b->>'id', 'date', b->'date', 'time', b->'time', 'room', b->'room',
                                                              'st', b->'st', 'type', b->'type', 'parked', b->'parked'))
                           from jsonb_array_elements(coalesce(d->'bookings', '[]')) b
                           where (b->>'date') >= (t - 1)::text and b->>'st' in ('요청','확정','완료')), '[]'),
    'agencies', coalesce((select jsonb_agg(jsonb_build_object('id', a->>'id', 'name', a->'name', 'ko', a->'ko', 'cat', a->'cat',
                                                              'st', a->'st', 'dressOrder', a->'dressOrder'))
                           from jsonb_array_elements(coalesce(d->'agencies', '[]')) a where a->>'st' = '활성'), '[]'),
    'users', coalesce((select jsonb_agg(jsonb_build_object('id', u->>'id', 'name', u->'name', 'title', u->'title', 'role', u->'role'))
                        from jsonb_array_elements(coalesce(d->'users', '[]')) u
                        where u->>'role' in ('owner','manager','stylist') and not coalesce((u->>'off')::boolean, false)), '[]')
  );
end $$;

-- 피팅 예약 요청
create or replace function app.site_book_impl(p jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  d jsonb; ph text; nm text; dt date; tm text; typ text; room text; cl jsonb; cid text; bid text; code text;
  ip text := app.client_ip(); ops jsonb := '[]'; t date := app.today(); wish jsonb; v_bk jsonb; is_vip boolean;
begin
  ph := app.digits(p->>'phone'); nm := app.clean(p->>'bride', 30);
  if char_length(nm) < 1 or ph !~ '^01[0-9]{8,9}$' then raise exception 'invalid_input'; end if;
  if coalesce((p->>'agree')::boolean, false) is not true then raise exception 'consent_required'; end if;
  begin dt := (p->>'date')::date; exception when others then raise exception 'invalid_date'; end;
  if dt < t or dt > t + 200 then raise exception 'invalid_date'; end if;
  tm := p->>'time'; if tm !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'invalid_time'; end if;
  typ := coalesce(p->>'type', 'tour'); if typ !~ '^[a-z]{2,16}$' then raise exception 'invalid_type'; end if;
  is_vip := typ = 'couture';

  perform 1 from app.erp_state where id = 1 for update;   -- 동시 예약 방지
  select doc into d from app.erp_state where id = 1;

  if coalesce(jsonb_typeof(d->'shop'->'closed'), '') = 'array'
     and (d->'shop'->'closed') @> to_jsonb(extract(dow from dt)::int)
     and not coalesce(d->'workdays' ? dt::text, false) then
    raise exception 'closed_day';
  end if;
  if coalesce(d->'holidays' ? dt::text, false) then raise exception 'closed_day'; end if;

  select r->>'id' into room from jsonb_array_elements(coalesce(d->'rooms', '[]')) r
   where coalesce((r->>'on')::boolean, false)
     and (typ = 'pickup' or coalesce((r->>'vip')::boolean, false) = is_vip)
     and not exists (select 1 from jsonb_array_elements(d->'bookings') b
                     where b->>'date' = dt::text and b->>'time' = tm and b->>'room' = r->>'id' and b->>'st' in ('요청','확정','완료'))
     and not exists (select 1 from jsonb_array_elements(coalesce(d->'blocks', '[]')) k
                     where k->>'date' = dt::text and k->>'time' = tm and k->>'room' = r->>'id')
   order by (r->>'id') limit 1;
  if room is null then raise exception 'slot_full'; end if;

  select c into cl from jsonb_array_elements(d->'clients') c
   where app.digits(c->>'phone') = ph and not coalesce((c->>'deleted')::boolean, false) limit 1;
  if cl is null then
    cid := app.rand_id('CL');
    ops := ops || jsonb_build_array(jsonb_build_object('o', 'ins', 'p', '["clients"]'::jsonb, 'a', null, 'v', jsonb_build_object(
      'id', cid, 'bride', nm, 'groom', app.clean(p->>'groom', 30), 'phone', app.fmt_phone(ph),
      'wdate', case when (p->>'wdate') ~ '^\d{4}-\d{2}-\d{2}$' then p->>'wdate' else '' end, 'wtime', '',
      'venue', coalesce(nullif(app.clean(p->>'venue', 60), ''), '미정'), 'src', '웹사이트', 'agency', '', 'planner', '',
      'stage', '투어', 'size', jsonb_build_object('h', '', 'bust', '', 'waist', '', 'hip', ''), 'note', '',
      'picks', jsonb_build_object('shoot', '[]'::jsonb, 'main', '', 'second', ''), 'created', t::text)));
  else
    cid := cl->>'id';
  end if;

  select coalesce(jsonb_agg(w), '[]'::jsonb) into wish from (
    select w from jsonb_array_elements_text(coalesce(p->'wish', '[]')) w
    where exists (select 1 from jsonb_array_elements(d->'dresses') x where x->>'id' = w) limit 12) z;

  bid := app.rand_id('BK');
  code := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
  v_bk := jsonb_build_object('id', bid, 'at', app.now_str(), 'date', dt::text, 'time', tm, 'room', room, 'type', typ,
        'client', cid, 'bride', nm, 'phone', app.fmt_phone(ph), 'st', '요청', 'src', '웹사이트', 'ctype', '워크인', 'via', 'web',
        'by', '', 'stylist', '', 'wish', wish, 'webPick', '[]'::jsonb, 'prep', '[]'::jsonb, 'tried', '[]'::jsonb, 'hold', '[]'::jsonb,
        'memo', app.clean(p->>'memo', 500), 'code', code, 'agency', '', 'planner', '',
        'webInfo', jsonb_build_object('groom', app.clean(p->>'groom', 30), 'wdate', app.clean(p->>'wdate', 10), 'venue', app.clean(p->>'venue', 60)),
        'ffAgree', case when jsonb_typeof(p->'ffAgree') = 'object' then jsonb_build_object('ver', p->'ffAgree'->'ver', 'at', app.now_str(), 'std', app.clean(p->'ffAgree'->>'std', 20)) else null end);
  ops := ops || jsonb_build_array(
    jsonb_build_object('o', 'ins', 'p', '["bookings"]'::jsonb, 'a', null, 'v', v_bk),
    jsonb_build_object('o', 'set', 'p', '["log"]'::jsonb, 'v',
      app.log_add(d->'log', '웹 예약 요청 · ' || nm || ' · ' || dt || ' ' || tm)));
  perform app.commit_ops(ops, 'web', 'site_book');
  return jsonb_build_object('id', bid, 'code', code, 'date', dt, 'time', tm, 'room', room);
end $$;

-- 내 예약 조회(휴대폰 + 예약 확인번호)
create or replace function app.site_my_bookings_impl(p_phone text, p_code text) returns jsonb
language plpgsql set search_path = '' as $$
declare d jsonb; ph text := app.digits(p_phone);
begin
  select doc into d from app.erp_state where id = 1;
  if not exists (select 1 from jsonb_array_elements(d->'bookings') b
                 where app.digits(b->>'phone') = ph and b->>'code' = p_code and p_code ~ '^\d{6}$') then
    raise exception 'not_found';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b->>'id', 'date', b->'date', 'time', b->'time', 'type', b->'type',
                                                       'room', b->'room', 'st', b->'st', 'bride', b->'bride', 'code', b->'code',
                                                       'ff', b->'ff', 'memo', '') order by b->>'date' desc, b->>'time' desc)
                   from jsonb_array_elements(d->'bookings') b where app.digits(b->>'phone') = ph), '[]');
end $$;

create or replace function app.site_cancel_impl(p_id text, p_phone text, p_code text) returns void
language plpgsql set search_path = '' as $$
declare d jsonb; v_bk jsonb; ph text := app.digits(p_phone);
begin
  perform 1 from app.erp_state where id = 1 for update;
  select doc into d from app.erp_state where id = 1;
  if not exists (select 1 from jsonb_array_elements(d->'bookings') x
                 where app.digits(x->>'phone') = ph and x->>'code' = p_code and p_code ~ '^\d{6}$') then
    raise exception 'not_found';
  end if;
  select x into v_bk from jsonb_array_elements(d->'bookings') x
   where x->>'id' = p_id and app.digits(x->>'phone') = ph and x->>'st' in ('요청', '확정');
  if v_bk is null then raise exception 'not_found'; end if;
  perform app.commit_ops(jsonb_build_array(
    jsonb_build_object('o', 'set', 'p', jsonb_build_array('bookings', jsonb_build_object('id', p_id), 'st'), 'v', '취소'),
    jsonb_build_object('o', 'set', 'p', jsonb_build_array('bookings', jsonb_build_object('id', p_id), 'memo'),
                       'v', trim(both ' · ' from coalesce(v_bk->>'memo', '') || ' · 고객 웹 취소')),
    jsonb_build_object('o', 'set', 'p', '["log"]'::jsonb, 'v',
      app.log_add(d->'log', '고객 웹 취소 · ' || (v_bk->>'bride') || ' ' || (v_bk->>'date') || ' ' || (v_bk->>'time')))), 'web', 'site_cancel');
end $$;

-- QnA 작성
create or replace function app.site_qna_submit_impl(p jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare ph text := app.digits(p->>'phone'); pw text := p->>'pw'; q jsonb; qid text := app.rand_id('QA'); d jsonb;
begin
  if ph !~ '^01[0-9]{8,9}$' or pw !~ '^\d{4}$' or char_length(trim(coalesce(p->>'name', ''))) < 1
     or char_length(trim(coalesce(p->>'t', ''))) < 1 or char_length(trim(coalesce(p->>'body', ''))) < 1 then
    raise exception 'invalid_input';
  end if;
  if coalesce((p->>'agree')::boolean, false) is not true then raise exception 'consent_required'; end if;
  q := jsonb_build_object('id', qid, 'cat', app.clean(p->>'cat', 20), 'name', app.clean(p->>'name', 20), 'phone', ph, 'pw', '',
        'secret', coalesce((p->>'secret')::boolean, true), 't', app.clean(p->>'t', 80), 'body', app.clean(p->>'body', 2000),
        'answer', '', 'st', '답변 대기', 'at', app.now_str(), 'aat', '');
  perform 1 from app.erp_state where id = 1 for update;
  select doc into d from app.erp_state where id = 1;
  insert into app.qna_secret(qna_id, phone, pw_hash) values (qid, ph, extensions.crypt(pw, extensions.gen_salt('bf', 10)));
  perform app.commit_ops(jsonb_build_array(
    jsonb_build_object('o', 'set', 'p', '["site","be","qna"]'::jsonb, 'v', jsonb_build_array(q) || coalesce(d->'site'->'be'->'qna', '[]'::jsonb)),
    jsonb_build_object('o', 'set', 'p', '["log"]'::jsonb, 'v',
      app.log_add(d->'log', '홈페이지 QnA 접수 · ' || (q->>'cat') || ' · ' || (q->>'name')))), 'web', 'site_qna');
  return jsonb_build_object('id', qid);
end $$;

-- 내 QnA 열기(휴대폰 + 비밀번호 4자리)
create or replace function app.site_qna_mine_impl(p_phone text, p_pw text) returns jsonb
language plpgsql set search_path = '' as $$
declare ph text := app.digits(p_phone); ids text[]; d jsonb;
begin
  select array_agg(qna_id) into ids from app.qna_secret
   where phone = ph and pw_hash = extensions.crypt(coalesce(p_pw, ''), pw_hash);
  if ids is null then return '[]'::jsonb; end if;
  select doc into d from app.erp_state where id = 1;
  return coalesce((select jsonb_agg(q - 'phone' - 'pw') from jsonb_array_elements(coalesce(d->'site'->'be'->'qna', '[]')) q
                   where q->>'id' = any(ids)), '[]');
end $$;

-- 후기 작성(승인 대기, 사진 없음)
create or replace function app.site_review_submit_impl(p jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare r jsonb; nm text := app.clean(p->>'name', 20); d jsonb; rate int;
begin
  if char_length(nm) < 1 or char_length(trim(coalesce(p->>'t', ''))) < 1 or char_length(trim(coalesce(p->>'body', ''))) < 1 then
    raise exception 'invalid_input';
  end if;
  if coalesce((p->>'agree')::boolean, false) is not true then raise exception 'consent_required'; end if;
  rate := greatest(1, least(5, coalesce((p->>'rate')::int, 5)));
  r := jsonb_build_object('id', app.rand_id('RV'),
        'name', case when char_length(nm) <= 1 then nm else left(nm, 1) || repeat('*', char_length(nm) - 1) end,
        'realName', nm, 'wdate', app.clean(p->>'wdate', 10), 'rate', rate, 't', app.clean(p->>'t', 80),
        'body', app.clean(p->>'body', 3000), 'img', '', 'st', '승인 대기', 'at', app.now_str());
  perform 1 from app.erp_state where id = 1 for update;
  select doc into d from app.erp_state where id = 1;
  perform app.commit_ops(jsonb_build_array(
    jsonb_build_object('o', 'set', 'p', '["site","be","reviews"]'::jsonb, 'v', jsonb_build_array(r) || coalesce(d->'site'->'be'->'reviews', '[]'::jsonb)),
    jsonb_build_object('o', 'set', 'p', '["log"]'::jsonb, 'v',
      app.log_add(d->'log', '홈페이지 후기 접수 · ' || (r->>'t')))), 'web', 'site_review');
  return jsonb_build_object('id', r->>'id');
end $$;

-- 회원가입(휴대폰 인증 없음 → 샵 확인 전까지 기존 고객 정보와 연결하지 않음)
create or replace function app.site_join_impl(p jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  ph text := app.digits(p->>'phone'); nm text := app.clean(p->>'name', 30); pw text := coalesce(p->>'pw', '');
  d jsonb; cid text; ag jsonb; ops jsonb := '[]'; at text := app.now_str(); c jsonb;
begin
  if ph !~ '^01[0-9]{8,9}$' or char_length(nm) < 1 then raise exception 'invalid_input'; end if;
  if char_length(pw) < 8 or char_length(pw) > 64 or pw !~ '[A-Za-z]' or pw !~ '[0-9]' then raise exception 'weak_password'; end if;
  if coalesce((p->>'agT')::boolean, false) is not true or coalesce((p->>'agP')::boolean, false) is not true then raise exception 'consent_required'; end if;
  if exists (select 1 from app.members where phone = ph) then raise exception 'already_joined'; end if;

  perform 1 from app.erp_state where id = 1 for update;
  select doc into d from app.erp_state where id = 1;
  cid := app.rand_id('CL');
  ag := jsonb_build_object('terms', at, 'privacy', at, 'mkt', coalesce((p->>'agM')::boolean, false), 'at', at);
  c := jsonb_build_object('id', cid, 'bride', nm, 'groom', app.clean(p->>'groom', 30), 'phone', app.fmt_phone(ph),
        'wdate', case when (p->>'wdate') ~ '^\d{4}-\d{2}-\d{2}$' then p->>'wdate' else '' end, 'wtime', '', 'venue', '미정',
        'src', '홈페이지 회원가입', 'agency', '', 'planner', '', 'stage', '가입',
        'size', jsonb_build_object('h', '', 'bust', '', 'waist', '', 'hip', ''), 'note', '본인 확인 전 · 같은 번호 고객이 있으면 확인 후 합쳐 주세요',
        'picks', jsonb_build_object('shoot', '[]'::jsonb, 'main', '', 'second', ''), 'created', app.today()::text,
        'mkt', coalesce((p->>'agM')::boolean, false),
        'joinAgTxt', app.clean(p->>'viaTxt', 40),
        'joinAg', case when exists (select 1 from jsonb_array_elements(d->'agencies') a where a->>'id' = p->>'via') then p->>'via' else '' end,
        'joinAgSt', case when coalesce(p->>'via', '') <> '' then '확인 대기' else '' end);
  insert into app.members(phone, client_id, pw_hash, agree) values (ph, cid, extensions.crypt(pw, extensions.gen_salt('bf', 10)), ag);
  ops := jsonb_build_array(
    jsonb_build_object('o', 'ins', 'p', '["clients"]'::jsonb, 'a', null, 'v', c),
    jsonb_build_object('o', 'set', 'p', jsonb_build_array('cust', cid), 'v',
      jsonb_build_object('joined', at, 'signup', at, 'via', 'web', 'first', false, 'lock', false, 'verified', false, 'agree', ag)),
    jsonb_build_object('o', 'set', 'p', '["log"]'::jsonb, 'v',
      app.log_add(d->'log', '홈페이지 회원가입 · ' || nm || ' · ' || left(ph, 3) || '-****-' || right(ph, 4) || ' · 본인 확인 대기')));
  if d->'cust' is null then ops := jsonb_build_array(jsonb_build_object('o', 'set', 'p', '["cust"]'::jsonb, 'v', '{}'::jsonb)) || ops; end if;
  perform app.commit_ops(ops, 'web', 'site_join');
  return jsonb_build_object('ok', true);
end $$;


-- ── 홈페이지 공개 함수(겉): 요청 횟수 기록은 항상 남기고, 실패는 오류 코드로 돌려줌 ──
-- (예외로 끝나면 기록까지 되돌려져 무차별 대입을 막지 못하므로)
create or replace function app.site_err(p_msg text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('error', case when p_msg ~ '^(invalid_input|invalid_date|invalid_time|invalid_type|consent_required|slot_full|closed_day|not_found|weak_password|already_joined)$'
                                          then p_msg else 'server_error' end);
$$;

create or replace function public.site_book(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.hit('book:ip:' || app.client_ip(), 6, interval '1 hour');
  perform app.hit('book:ph:' || app.digits(p->>'phone'), 4, interval '1 day');
  begin return app.site_book_impl(p);
  exception when others then return app.site_err(sqlerrm); end;
end $$;

create or replace function public.site_my_bookings(p_phone text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.hit('my:ip:' || app.client_ip(), 20, interval '1 hour');
  perform app.hit('my:ph:' || app.digits(p_phone), 10, interval '1 hour');
  begin return app.site_my_bookings_impl(p_phone, p_code);
  exception when others then return app.site_err(sqlerrm); end;
end $$;

create or replace function public.site_cancel(p_id text, p_phone text, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.hit('cancel:ip:' || app.client_ip(), 20, interval '1 hour');
  perform app.hit('cancel:ph:' || app.digits(p_phone), 10, interval '1 hour');
  begin perform app.site_cancel_impl(p_id, p_phone, p_code); return jsonb_build_object('ok', true);
  exception when others then return app.site_err(sqlerrm); end;
end $$;

create or replace function public.site_qna_submit(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.hit('qna:ip:' || app.client_ip(), 5, interval '1 hour');
  begin return app.site_qna_submit_impl(p);
  exception when others then return app.site_err(sqlerrm); end;
end $$;

create or replace function public.site_qna_mine(p_phone text, p_pw text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.hit('qnal:ip:' || app.client_ip(), 20, interval '1 hour');
  perform app.hit('qnal:ph:' || app.digits(p_phone), 6, interval '1 hour');
  begin return app.site_qna_mine_impl(p_phone, p_pw);
  exception when others then return app.site_err(sqlerrm); end;
end $$;

create or replace function public.site_review_submit(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.hit('rv:ip:' || app.client_ip(), 3, interval '1 hour');
  begin return app.site_review_submit_impl(p);
  exception when others then return app.site_err(sqlerrm); end;
end $$;

create or replace function public.site_join(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.hit('join:ip:' || app.client_ip(), 5, interval '1 hour');
  begin return app.site_join_impl(p);
  exception when others then return app.site_err(sqlerrm); end;
end $$;

-- ── 실행 권한 ───────────────────────────────────────────────────────
revoke all on all functions in schema app from public, anon, authenticated;
revoke execute on function public.erp_me(), public.erp_load(), public.erp_since(bigint), public.erp_push(bigint, jsonb, text),
  public.erp_member_verify(text, boolean),
  public.site_snapshot(), public.site_book(jsonb), public.site_my_bookings(text, text), public.site_cancel(text, text, text),
  public.site_qna_submit(jsonb), public.site_qna_mine(text, text), public.site_review_submit(jsonb), public.site_join(jsonb)
  from public, anon, authenticated;
grant execute on function public.erp_me(), public.erp_load(), public.erp_since(bigint), public.erp_push(bigint, jsonb, text),
  public.erp_member_verify(text, boolean) to authenticated;
grant execute on function public.site_snapshot(), public.site_book(jsonb), public.site_my_bookings(text, text),
  public.site_cancel(text, text, text), public.site_qna_submit(jsonb), public.site_qna_mine(text, text),
  public.site_review_submit(jsonb), public.site_join(jsonb) to anon, authenticated;

-- 앞으로 public 스키마에 만드는 함수가 자동으로 anon 에 열리지 않게
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ── 사진 저장소 ────────────────────────────────────────────────────
-- 공개 읽기(주소를 아는 경우만, 목록 조회 불가) · 쓰기는 직원만 · 이미지 5MB 이하
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function app.is_staff_aal2() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and coalesce(auth.jwt()->>'aal', '') = 'aal2'
     and exists (select 1 from app.staff where user_id = auth.uid() and active);
$$;
grant usage on schema app to authenticated;
grant execute on function app.is_staff_aal2() to authenticated;

create policy "photos staff insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and app.is_staff_aal2());
create policy "photos staff update" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and app.is_staff_aal2());
create policy "photos staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and app.is_staff_aal2());
create policy "photos staff select" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and app.is_staff_aal2());
