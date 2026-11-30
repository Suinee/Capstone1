# ADAPTI 로그 보관 정책

망설임 판정용 원시 클릭·포인터·hover·입력 이벤트는 브라우저 메모리에서만 사용한다.
일반 행동은 기본 20초, 페이지 이동은 30초의 판정 범위를 지나면 정리한다.
화면·과제 상태가 바뀌면 해당 행동 버퍼도 초기화한다.

서버에 보관하는 기록은 다음과 같다.

- `judgment`: 실제 채택된 망설임 신호, 점수, 판정 시점의 집계 지표.
  동일 묶음의 최대 점수 규칙으로 추가 점수가 0이어도 새로 채택된 신호는 남긴다.
- `help`: 도움 제공 이력.
- `behavior` 중 `task_attempt_snapshot`: RESULT의 과제 수행 시간·클릭 수·오류 수 등 집계.
  원시 클릭을 버리기 전에 집계하므로 결과 분석에는 반영된다.

프론트는 이전 sessionStorage 전송 대기열에서도 제외 대상 로그를 제거한다.
백엔드는 구버전 클라이언트의 원시 로그도 저장하지 않고 응답의 `discarded` 개수에 포함한다.
응답의 `received = inserted + duplicates + discarded`이다.

프론트와 백엔드를 함께 반영한 뒤 백엔드를 재시작하고 브라우저를 새로고침한다.
백엔드 시작 시 `db/hesitation-retention.sql`이 기존 `hesitation_log`에도 같은 정책을 적용하여
제외 대상 기록을 삭제한다. 메뉴·공공서비스 신청 데이터와 RESULT 집계는 유지한다.
삭제한 SQLite 공간은 재사용되며 DB 파일 크기가 즉시 줄어드는 것은 아니다.

검증: `node --test tests/*.test.mjs`, `npm run build`.

# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
