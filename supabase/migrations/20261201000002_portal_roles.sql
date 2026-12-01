-- 테스트 운영: 파트너사(agency) · 플래너(planner) · 신부님(cust) · 크리에이터(creator) 계정도 로그인
--  erp_user_id: agency/planner = DB.users[].id, cust = 'CU-' || clients[].id, creator = 'CR:' || 크리에이터 id
--  주의: 지금 구조에선 이 계정들도 ERP 문서 전체를 읽을 수 있음(테스트 데이터 전용).
--        실제 파트너 · 고객에게 주기 전에 서버에서 각자 데이터만 걸러 주는 작업이 필요함.
alter table app.staff drop constraint if exists staff_role_check;
alter table app.staff add constraint staff_role_check
  check (role in ('owner','manager','stylist','office','helper','agency','planner','cust','creator'));
