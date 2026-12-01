-- 테스트 운영 스위치: 2단계 인증(MFA) 요구 여부
--  * app.settings.mfa_required = false 이면 비밀번호 로그인(aal1)만으로 직원 함수 사용 가능
--  * 실제 운영 전환 시: update app.settings set v = 'true' where k = 'mfa_required';
--    그리고 prod/config.json 의 "test" 를 false 로 바꿔 다시 빌드 · 배포
create table if not exists app.settings (k text primary key, v jsonb not null);
revoke all on app.settings from public, anon, authenticated;
alter table app.settings enable row level security;
insert into app.settings(k, v) values ('mfa_required', 'false')
on conflict (k) do update set v = excluded.v;

create or replace function app.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal', '') = 'aal2'
      or not coalesce((select (v #>> '{}')::boolean from app.settings where k = 'mfa_required'), true);
$$;

create or replace function app.staff_role() returns text
language plpgsql stable set search_path = '' as $$
declare r text;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not app.mfa_ok() then raise exception 'mfa_required' using errcode = '28000'; end if;
  select role into r from app.staff where user_id = auth.uid() and active;
  if r is null then raise exception 'not_staff' using errcode = '42501'; end if;
  return r;
end $$;

create or replace function app.is_staff_aal2() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and app.mfa_ok()
     and exists (select 1 from app.staff where user_id = auth.uid() and active);
$$;
