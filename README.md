# 드럼 연습 웹앱

유튜브 곡에 맞춰 메트로놈을 울리고, 악보 위에 메모하는 모바일 웹앱. 서버 없이 정적 파일만으로 돈다.

- 실행: 이 폴더를 웹 서버로 연다(`python3 -m http.server 8397 -d drum-practice`). 파일을 바로 열면 유튜브가 막힌다. 휴대폰 마이크는 https 주소에서만 된다.
- 시험: `npm test`
- 예배 곡 추가: 곡 데이터 json(제목, 유튜브 ID, 박자, BPM)과 영상 소리 wav를 준비하고 `node tools/build_songs.js <오디오 폴더> <json...>`. 결과(`data/songs.json`)에는 제목, 빠르기, 박 시각만 남고 가사와 소리는 들어가지 않는다.
- 배포할 때 화면 파일을 고쳤으면 `sw.js`의 저장 이름(`drum-v2` 같은 이름)을 올린다.

| 파일 | 하는 일 |
|---|---|
| `js/analyze.js` | 소리에서 박을 찾는 엔진(앱과 곡 목록 도구가 함께 쓴다) |
| `js/grid.js` | 박 격자 계산, 두드리기 맞춤, 유튜브 주소 읽기 |
| `js/engine.js` | 곡 시각을 따라가는 메트로놈 |
| `js/player.js` | 유튜브, 음원 파일 재생 |
| `js/kit.js` | 드럼 세트 화면과 박자 판정, 녹음 |
| `js/conti.js`, `js/match.js` | 콘티(악보, 순서 글)를 읽어 곡 순서 정하기 |
| `vendor/ocr/` | 한국어 글자 인식(tesseract.js, Apache 2.0). 콘티를 처음 읽을 때만 받음 |
| `sounds/` | 드럼 소리. [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums)(CC0) 녹음을 `tools/build_drums.mjs`로 다듬음 |
| `js/sheet.js` | 악보와 메모 |
| `js/store.js` | 기기 안 저장, 백업 |
