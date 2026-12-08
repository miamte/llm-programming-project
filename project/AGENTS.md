# 고르다 프로젝트 개발 규칙

- 목적은 이용자의 구매 탐색/비교를 돕는 것이다. 상품 가격·재고를 확인하지 않고 단정하지 않는다.
- 기준: `20252405 나현서 기말 프로젝트 제안서.md`, docs/project-brief.md, docs/decisions/README.md, docs/testing.md, docs/workflow.md.
- 현재 기술은 HTML/CSS/JS + Node.js 20+ 및 Exa 검색 API다. LLM/Agno 연동은 계획 단계다.
- public/은 웹 UI, worker/는 검색 핸들러, scripts/는 빌드/실행/검사, docs/는 의사결정 기록, workspace/는 작업 증거다.
- 실제 키·개인정보를 출력하거나 커밋하지 않는다. 비용 발생, 외부 API 실제 호출, 모델/데이터 저장 변경, 배포 변경은 사용자에게 확인한다.
- 구현 전 계획, 구현 후 npm test 및 npm run build. 실패 재시도 최대 2회. 미실행·모의·실제 통합 결과를 구분한다.
- 완료 보고 시 변경 파일, 검사 명령·결과, 남은 한계 및 관련 문서 경로를 알려준다.
