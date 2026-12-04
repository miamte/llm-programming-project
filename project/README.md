# 20252405 나현서 기말 프로젝트 — 고르다
- [최종보고서](final-report.md)
- [배포된 고르다](https://shopping-partner-hyeonseo.hannamdeul6974.chatgpt.site/)
- 개발 언어: JavaScript, HTML, CSS / Exa 검색 API

Node.js 20 이상에서 `npm run build`, `npm test`, `npm start`를 순서대로 실행하고 http://localhost:3000 에 접속합니다. 라이브 검색은 본인의 Exa API 키를 사이트 설정에 입력해야 하며, 키 없이 쇼핑몰 검색 바로가기/저장된 상품 비교/추천 시뮬레이션을 사용할 수 있습니다. 배포 사이트는 소유자 인증이 필요할 수 있습니다. 실제 검색 API는 사용량에 따라 비용이 발생할 수 있으며 모의 테스트는 비용 없이 실행됩니다.


## 개발 하네스
[규칙](AGENTS.md) · [프로젝트 개요](docs/project-brief.md) · [Workflow](docs/workflow.md) · [검사 계획](docs/testing.md) · [검토 기록](workspace/harness-review.md)

추가 smoke test: `node tests/smoke.mjs`. 하네스 추가 작업에서는 실행 환경 문제로 새 검사를 미실행 상태로 남겼습니다.
