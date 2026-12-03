-- 제조사(maker) 계정 로그인: 베트남 제조사(웨딩북베트남) 직원이 직원 ERP 주소에서 제조사 포털로 들어옴
--  erp_user_id: maker = 'MK:' || DB.mfg.accts[].id   (예: 'MK:A1')
--  주의: 다른 포털 계정과 같이, 지금 구조에선 ERP 문서 전체를 읽을 수 있음(테스트 데이터 전용).
--        실제 제조사에게 주기 전에 서버에서 제조사 의뢰(DB.mfg)만 걸러 주는 작업이 필요함.
--  되돌리기: 아래 check 에서 'maker' 를 빼고 다시 만들기 (그 전에 role = 'maker' 인 staff 행 삭제)
alter table app.staff drop constraint if exists staff_role_check;
alter table app.staff add constraint staff_role_check
  check (role in ('owner','manager','stylist','office','helper','agency','planner','cust','creator','maker'));
