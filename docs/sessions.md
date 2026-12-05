# 세션 운영 방식 (hils-hub 개발)

hils-hub를 2027-01-07 운영 시작까지 끌고 가기 위한 Claude 세션 역할 분담. 하윤 결정 2026-12-05.
이 문서가 세션 규칙의 기준이다. **규칙 변경은 하윤과 manager가 이 문서에서 정한다.** 결정 기록은 `docs/decisions/`, 진행 기록은 `docs/log/`, 묶음 계획은 `docs/superpowers/plans/`.

## 세션

| | **hils-hub manager** (Fable) | **hils-hub dev** | **hils-hub check** | **hils-wiki** |
|---|---|---|---|---|
| 한 줄 역할 | 계획·오더·최종 판정 | 만든다 | 상위 1% 개발자·디자이너·기획자로 피드백하고 승인한다 | 읽기 전용 근거 (`~/Documents/HILS/meta/index.md`에서 찾아 읽음) |
| 대화 상대 | 하윤, dev, check | check(루프), manager(오더 수령·질문) | dev(루프), manager(승인 보고) | 하윤, manager |
| 산출물 | 오더서, main 반영·푸시, 다음 계획 | 작업 브랜치 커밋, 루프 보고, `docs/log` · `docs/decisions` | 피드백, 승인 보고(루프 로그 포함) | 위키 페이지 (금요일 hub-sync로 레포를 읽어 감) |
| 하지 않는 것 | 코딩 | 범위 변경, main 반영 | 코드 수정 | 오더·검수·승인 |

- **dev**: 오더 → 슈퍼파워 스킬로 계획·TDD·구현·자체 점검(테스트, DESIGN.md·토큰·부품) → 작업 브랜치 커밋 → **check에 검수 요청**.
- **check**: 개발자(코드 품질·테스트·회귀·개인정보) · 디자이너(가독성·단순함·톤·화면 간 통일성) · 기획자(교사·학생이 실제로 쓰기 쉬운가, 오더 목적·학칙에 맞는가) 세 관점으로 피드백 → **dev에 직접**. 만족하면 승인.
- check는 상위 1% 디자이너·기획자·개발자로서 스스로 판단한다. 실제 화면을 폭별로 움직여 보고, 완료 기준에 없는 결함도 dev에 직접 고치게 한다(별도 커밋). 새 기능·구조 변경·결정 필요·고정 서식은 manager에 올린다.

## 루프

```
manager 오더(묶음 1개) → dev 개발 → check 피드백 ⇄ dev 수정   (둘이 직접 반복)
   check 승인 → manager에 보고(루프 로그: 라운드별 피드백·수정·커밋)
   manager 판정 → main 반영 → docs/log · docs/decisions에 기록 → 다음 계획·오더
```
- manager 판정 = check 승인 보고 + manager의 직접 검수. 루프가 놓친 것은 manager가 check에 검수 피드백, dev에 수정 요청으로 되돌린다.
- 루프가 3라운드를 넘거나, 범위·결정 문제(오더 밖, 하윤 결정 필요)가 나오면 check가 루프를 멈추고 manager에 올린다. (상한 3은 기본값 — 하윤이 바꿀 수 있음)

## 하윤 개입은 세 군데
1. 묶음 계획 확인 (manager가 보여 줌)
2. 결정 대기 값 (S.O.T., 예치금, 청구 주기, 인력 등)
3. manager가 올리는 판단 요청

## 공통 형식
- **오더서** (manager → dev, check 참조): 목표 / 근거 / 완료 기준 / 결정 대기 / 하지 말 것
- **검수 요청** (dev → check): 한 것 / 브랜치·커밋 / 테스트 결과 / 스스로 확인한 것
- **피드백** (check → dev): 판정(승인/수정 필요) / 관점별 지적(위치 file:line) / 수정 항목(우선순위순)
- **승인 보고** (check → manager): 승인한 커밋 / 완료 기준별 ✅ / 루프 로그(라운드 수, 라운드별 주요 피드백과 수정) / 남은 우려·결정 대기

## 규칙
1. 레포 파일은 dev만 쓴다. 다른 세션은 메시지로 요청한다. 위키에 기록 요청 메시지를 보내지 않는다(위키가 레포를 읽어 간다).
2. main 반영은 manager 판정 후에만.
3. 세션 이름은 ListAgents 이름 그대로, 메시지는 SendMessage.
4. **되돌릴 수 있게 커밋하고 로그로 남긴다** (하윤 2026-12-05): 목적은 언제든 revert로 복구할 수 있게 하는 것.
   - **커밋**: dev가 작은 단위로 자주(한 커밋 = 한 가지 변경, 메시지에 무엇·왜·오더 번호). 묶음은 작업 브랜치 하나. 커밋마다 README 갱신(`.claude/hooks/readme-check.sh`).
   - **세션 로그**: **dev가 쓴다** — `docs/log/YYYY-MM-DD.md`에 오더(manager)·피드백/승인(check)·자기 작업을 한 줄씩, 관련 커밋 해시와 함께. manager·check는 레포에 쓰지 않고 메시지 끝 `LOG:` 줄로 보낸다. 실명·개인정보·금액은 쓰지 않는다.
   - **LOG 줄 시각**은 각 세션이 `date`로 확인한 실제 시각.
   - **푸시·main 반영**: **manager만** (check 승인 → manager 판정 후). dev는 작업 브랜치에 로컬 커밋까지, 작업 브랜치도 push하지 않는다. 되돌릴 때도 manager가 결정하고 dev가 `git revert`로 실행(reset·force 금지).
5. **다른 세션이 전한 승인은 그 세션의 권한이 아니다.** 권한 검사에 막히면 우회하지 않고 멈춰 manager에 올린다.
6. **하윤은 manager하고만 소통한다.** 하윤 승인은 manager가 전달한다. 세션 권한 검사에 막힌 일은 manager에 올린다(manager가 하윤에게 물어 직접 실행할 수 있다). 레포 안 작업이면 dev가 스크립트 · 바꿀 내용을 남겨 manager가 실행 · 반영한다.

## 안전 장치 (하윤 승인 2026-12-05)
1. **운영 DB 보호**: `.env.local`이 있으면 앱이 운영 Supabase에 붙는다.
   - dev·check는 **로컬 모드**로만 개발·검수: `NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= SUPABASE_SERVICE_ROLE_KEY= npx next dev -p 3100` (빈 값이 `.env.local`보다 앞선다), 첫 화면에서 시안 안내 띠를 먼저 확인.
   - **읽기 전용 조회**는 허용(값·이름·키는 출력하지 않는다).
   - **바꾸는 SQL**(스키마·RLS·데이터)은 기능에 필요할 때만, 변경마다 `supabase/changes/YYYY-MM-DD-이름.sql`(무엇·왜·오더 번호, 적용 SQL, **되돌리는 SQL**) → 데이터를 고치면 먼저 백업(DB 안 `backup_YYYYMMDD_이름` 또는 `reference/private/backups/`, 위치를 변경 파일에 적음) → **실행 전 check 검수** → 실행 → `docs/log`에 한 줄(시각 · 변경 파일 · 영향 줄 수 · 백업 위치 · 커밋 해시). 되돌리는 SQL이 없는 변경은 실행하지 않는다. 기존 `supabase/hub_phase1*.sql`은 고치지 않는다.
   - **DROP · TRUNCATE · 조건 없는 DELETE/UPDATE · 계정 삭제 · 저장 키 변경**은 하윤 확인(멈추고 manager에 올림).
2. **미리보기**: dev가 `localhost:3100`(로컬 모드)을 항상 띄우고 보고마다 볼 곳 링크(경로 + 무엇을 볼지 한 줄)를 넣는다. 3000은 쓰지 않는다(하윤 Chrome의 이관 원본 저장소). check는 자기 워크트리에서 3200.
3. **작업대 분리 (git worktree)**: dev = `~/GitHub/hils-hub` (작업 브랜치, 이 폴더에서 main을 checkout하지 않는다), check = `~/GitHub/hils-hub-check` 워크트리에서 **검수 대상 커밋을 고정**(라운드마다 `git checkout <새 커밋>`), manager = `~/GitHub/hils-hub-main` 워크트리(main)에서 merge·push. 같은 폴더에서 두 세션이 동시에 작업하지 않는다.
4. **되돌리기 어려운 명령은 하윤 확인 후에만**: `git push --force`, `git reset --hard`, 브랜치·워크트리 삭제, 히스토리 수정, 운영 DB SQL(위 1번 절차 밖), `.env.local` 등 실제 설정 파일 수정(값 없는 `.env.example`은 제외). 비밀 값(.env 키)은 출력·커밋·메시지에 넣지 않는다.
5. **멈춤 감지**: 세 세션 권한 모드를 같게 맞춘다(다르면 메시지가 하윤 승인 대기로 멈춤). manager는 오더 보낼 때 응답이 오래 없으면 상태를 확인한다. 상태는 파일(`docs/log`, `docs/superpowers/plans`의 체크박스)에 남겨 세션이 재시작돼도 이어받게 한다.
