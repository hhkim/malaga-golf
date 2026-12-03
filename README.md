# 말라가 골프
Parador de Málaga Golf Old Course 18홀 전용 모바일 웹앱(React, TypeScript, Vite, MapLibre).

- `npm run build`, `npm test`, `npm run data`(OSM 원본에서 코스 데이터 다시 만들기)
- 배포: `dist/`를 `gh-pages` 브랜치에 올린다.
- 거리, 파, 핸디캡: 구장 스코어카드. 코스 모양: © OpenStreetMap contributors (ODbL 1.0), `data/osm.json`
- 위성사진: PNOA CC-BY 4.0 scne.es
- 스코어: 링크의 `#r=` 값으로 암호화한 뒤 공개 MQTT 중계 서버 2곳을 거친다. 위치는 보내지 않는다.
