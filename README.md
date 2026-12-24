# dev-pipeline-sandbox

## 와인 셀러 MVP (`public/wine.html`)

정적 에셋만으로 동작하는 와인 관리 MVP입니다. 서버·의존성·비밀값 없이 브라우저 localStorage에 저장합니다.

- **동기화(파일 기반)**: Vivino 데이터 내보내기 CSV / CellarTracker CSV 가져오기 → 생산자+와인명+빈티지 기준 upsert(기존 노트 유지). 홈랩 DB 적재용 CSV 내보내기.
- **와인 목록**: 수동 추가, 수량 수정, 삭제.
- **질문형 테이스팅 노트**: 외관→향→맛→여운→페어링→점수→총평 순으로 질문하고, 결과를 붙여넣기용 텍스트로 생성.

### 미구현(후속 단계)
- Vivino/CellarTracker API 직접 연동: 외부 네트워크·계정 인증이 필요해 MVP 범위에서 제외.
- 홈랩 DB(D1 등) 서버 저장: Worker 스크립트·바인딩 추가 필요.
- 텔레그램 생활방 봇: 봇 토큰(비밀값)과 웹훅 Worker가 필요. 질문 흐름은 `wine.html`의 `QUESTIONS` 배열을 그대로 재사용할 수 있게 구성함.