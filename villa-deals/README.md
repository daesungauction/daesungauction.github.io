# 수도권 급매 빌라 (`villa-deals`)

- 배포 주소: **https://daesungauction.github.io/villa-deals/**
- 저장소: `daesungauction/daesungauction.github.io` 저장소의 **`villa-deals/` 하위 폴더** (기존 루트 파일은 건드리지 않음)
- 북마클릿(드라이브 원본 + 요청 반영): **https://daesungauction.github.io/villa-deals/bookmarklet/villa_filter_v2.js**

네이버부동산 수도권 매매 빌라(연립·다세대) 중 **호가 1.5억 이하**이면서 **2026.1.1 공동주택 공시가의 110% 이하**로 실조회 통과한 매물만 모아 보여 주는 정적 대시보드입니다. 빌드 없이 `data/listings.json`만 갱신하면 사이트에 바로 반영됩니다.

## 화면 구성

| 탭 | 내용 |
|---|---|
| **통과 매물** (기본) | 실조회 통과 매물만. 필터: 지역(시도·세부 구) / 공시가 대비율(전체·≤110%·≤100%·≤90%) / 위반건축물(전체·비해당만·해당만) / 호가 상한(전체·1억·1.2억·1.5억 이하) / 검색(동·단지·매물번호) / 정렬(대비율↑·호가↑·확인일↓). 카드의 `찜`·`숨김`은 localStorage 저장(‘숨긴 매물 보기’로 복원). |
| **찜한 매물** | localStorage에 저장된 찜 목록. |
| **북마클릿** | 네이버부동산 매물조회 북마클릿 — 드라이브 원본 `▲ 네이버부동산 매물조회 AI 기능 코딩.txt`에 실1층만 토글 제거·공시가 조회·표 가독성 개선·서울·인천·경기 자동 순회를 더한 버전. 북마크바로 끌어놓기(원격 로더) / 전체 코드 복사(콘솔용) / 사용법. |
| **점검 로그** | 회차별 점검 요약(신규·실조회·통과·이월) + 110~120% 근접 제외 표 + 실조회 제외 이력 전체. |

- 통과 매물 수는 헤더에 정확히 표시합니다. 현재 **1건** = 금천구 시흥동 럭키드림하우스 1동 501호(매물 2670234798, 호가 1억 1,000만 / 공시가 9,990만 = **110.1% 경계선 통과**, 위반건축물 해당).
- 경계선(borderline)은 110% 기준선을 0.1%p(11만 원) 넘긴 건이라 카드에 `경계선 통과`로 명확히 표시하며, 대비율 필터를 `≤110%` 등으로 좁히면 빠집니다.

## 폴더 구조

```
villa-deals/
  index.html                    화면 (정적 HTML)
  assets/style.css, assets/app.js
  data/listings.json            ★ 데이터 (이 파일만 갱신하면 반영)
  bookmarklet/villa_filter_v2.js  네이버부동산 목록용 북마클릿 (드라이브 원본 + 실1층 토글 제거·공시가 조회·표 가독성)
  tools/update.py               데이터 갱신·검증 도구 (파이썬 표준 라이브러리)
  README.md
```

## `data/listings.json` 스키마

```jsonc
{
  "meta": {
    "title": "수도권 급매 빌라",
    "badge": "호가 1.5억 이하 · 공시가 110% 이하",
    "criteria": { "maxPrice": 150000000, "maxRatioPct": 110, "gongsiYear": "2026.1.1", "regions": ["서울","경기","인천"] },
    "updatedAt": "2027-01-01T15:43:00+09:00",   // 데이터 갱신 시각 (KST ISO)
    "lastScanAt": "2027-01-01T09:08:00+09:00",  // 최근 점검 실행 완료 시각
    "lastScanRound": "2027-01-01 09:10",         // 최근 점검 회차
    "sourceNotes": "scheduled-actions/…/notes.md",
    "counts": { "total": 1, "strictPass": 0, "borderline": 1, "excludedTotal": 69, "scans": 19 }
  },
  "listings": [                                  // ★ 통과 매물만 (기본 탭에 표시)
    {
      "id": "2670234798",          // 고유 id (보통 네이버 매물번호)
      "articleNo": "2670234798",   // 네이버 매물번호 → https://fin.land.naver.com/articles/{articleNo}
      "name": "럭키드림하우스 1동",
      "address": "서울 금천구 시흥동 802-6",
      "sido": "서울", "sigungu": "금천구", "dong": "시흥동",
      "propertyType": "다세대",
      "exclusiveArea": 17.55, "supplyArea": 21,
      "floor": "5/5층", "orientation": null, "builtDate": "2017-05-01",
      "price": 110000000,          // 호가(원)
      "gongsiPrice": 99900000,    // 2026.1.1 공동주택 공시가(원)
      "gongsiYear": "2026.1.1", "gongsiHo": "501호", "gongsiBasis": "501호 17.55㎡",
      "ratioPct": 110.1,           // 호가 / 공시가 × 100 (소수 1자리)
      "verdict": "borderline",     // "pass"(≤110%) | "borderline"(110% 초과 ~111% 이하, 경계선)
      "verdictNote": "110% 기준선(1억 989만 원) 대비 11만 원 초과 …",
      "violation": true,           // 위반건축물 여부 (true/false/null)
      "violationNote": "위반건축물 해당(등재)",
      "checkedAt": "2026-12-26",   // 확인매물일(YYYY-MM-DD)
      "firstSeenAt": "2026-12-26", "reportedAt": "2026-12-26",
      "scanRound": "2026-12-26 21:10",
      "agent": "보금자리",
      "memo": "…"
    }
  ],
  "scans": [                                     // 점검 회차 (최신순, id = "YYYY-MM-DD-HHMM")
    {
      "id": "2027-01-01-0910", "date": "2027-01-01", "slot": "09:10",
      "executed": "08:58~09:08", "status": "done",   // "done" | "timeout"
      "coverage": "확인한 지역·건수",
      "newCount": 0, "lookedUpCount": 1, "passedCount": 0, "borderlineCount": 0,
      "conclusion": "한 줄 결과 요약",
      "pending": "이월·미확인 (없으면 null)",
      "scannedAt": "2027-01-01T09:08:00+09:00"       // (선택)
    }
  ],
  "excluded": [                                  // 공시가 실조회 후 제외된 이력 (checkedAt 내림차순)
    {
      "id": "ex-2671383101", "articleNo": "2671383101",
      "name": "은평 구산동 연립(167-9) 1동 B03호",
      "address": "은평구 구산동 167-9 (갈현로15길 44)",
      "sido": "서울", "sigungu": "은평구", "dong": "구산동",
      "areaFloor": "31.22/28.86㎡ · B1/4층 동향",
      "price": 70000000, "gongsiPrice": 41400000, "gongsiNote": "지층 B03호 기준(…)",
      "ratioPct": 169.1, "violation": "해당없음",
      "scanRound": "2026-12-31 21:10", "checkedAt": "2026-12-31", "memo": "…"
    }
  ]
}
```

- `excluded` 중 `ratioPct`가 110 초과 ~ 120 이하인 것이 **‘110~120% 근접 제외’ 표**에 자동으로 나옵니다. (따로 배열을 두지 않음)
- `gongsiPrice`가 `null`이면 ‘공동주택 공시가 아님’으로 표시됩니다.

## 갱신 방법 (09:10 · 21:10 회차에 붙이기)

작업 위치: `daesungauction/daesungauction.github.io` 저장소의 `villa-deals/` 폴더. 도구는 `villa-deals/`에서 실행합니다.

```bash
# 0) 지금 상태 검증 (읽기 전용)
python3 tools/update.py validate

# 1) 통과 매물이 나오면 → passed.json 작성 후
python3 tools/update.py upsert-listing passed.json

# 2) 그 회차 점검 결과를 점검 로그에 남기면 → scan.json 작성 후
python3 tools/update.py add-scan scan.json

# 3) 실조회 후 제외된 매물이 있으면 → excluded.json 작성 후
python3 tools/update.py add-excluded excluded.json

# 4) 검증 → 커밋 → 푸시 (GitHub Pages 자동 반영, 보통 1~2분)
python3 tools/update.py validate
git add data/listings.json && git commit -m "chore(villa-deals): 2027-01-02 09:10 회차 반영" && git push
```

JSON은 파일 대신 표준입력(`-`)으로도 넘길 수 있고, 객체 하나 또는 배열 모두 됩니다. 갱신 뒤 `meta.updatedAt`·`meta.counts`는 도구가 다시 계산합니다.

**예시 — 통과 매물 1건 (`passed.json`)**

```json
{
  "id": "2670999999", "articleNo": "2670999999",
  "name": "OO빌라 1동 301호", "address": "서울 은평구 갈현동 000-0",
  "sido": "서울", "sigungu": "은평구", "dong": "갈현동",
  "propertyType": "다세대", "exclusiveArea": 38.4, "supplyArea": 41.2,
  "floor": "3/4층", "builtDate": "1998-04-01",
  "price": 95000000, "gongsiPrice": 92000000, "gongsiYear": "2026.1.1",
  "gongsiHo": "301호", "gongsiBasis": "301호 38.4㎡",
  "verdict": "pass", "violation": false,
  "checkedAt": "2027-01-02", "firstSeenAt": "2027-01-02", "reportedAt": "2027-01-02",
  "scanRound": "2027-01-02 09:10", "memo": "…"
}
```
(`ratioPct`는 생략하면 `price/gongsiPrice`로 자동 계산됩니다. 110%를 넘으면 `verdict: "borderline"`이고 111% 이하만 허용됩니다.)

**예시 — 회차 기록 (`scan.json`)**

```json
{
  "id": "2027-01-02-0910", "date": "2027-01-02", "slot": "09:10",
  "executed": "08:58~09:08", "status": "done", "scannedAt": "2027-01-02T09:08:00+09:00",
  "coverage": "은평 갈현동 일대 130건 · 관악 신림동 47건 최신순 확인",
  "newCount": 1, "lookedUpCount": 3, "passedCount": 1, "borderlineCount": 0,
  "conclusion": "신규 1건 중 1건 통과(공시가 103%) · 2건 제외",
  "pending": null
}
```

**예시 — 제외 이력 (`excluded.json`)**

```json
{
  "articleNo": "2670888888", "name": "OO다세대 1동", "address": "인천 부평구 부평동 000-0",
  "sido": "인천", "sigungu": "부평구", "dong": "부평동",
  "areaFloor": "전용 31.2㎡ · B1/4층",
  "price": 75000000, "gongsiPrice": 52000000,
  "ratioPct": 144.2, "violation": "해당없음",
  "scanRound": "2027-01-02 09:10", "checkedAt": "2027-01-02", "memo": "…"
}
```

### 화면 데이터 계약 (요약)
- 기본 탭(통과 매물)에는 `listings`만 표시합니다. 제외 매물·샘플을 `listings`에 넣지 마세요.
- `listings` 항목은 `price ≤ 150,000,000`, `ratioPct ≤ 110`(또는 `verdict: "borderline"`으로 110~111)만 허용.
- `meta.lastScanRound` / `meta.lastScanAt` / `meta.updatedAt`은 헤더와 푸터에 그대로 표시됩니다.

## 북마클릿 (`bookmarklet/villa_filter_v2.js`)

드라이브 원본 `▲ 네이버부동산 매물조회 AI 기능 코딩.txt`는 그대로 두고, 원본에 아래 세 가지만 더한 네이버부동산 빌라·연립 매매 **목록 화면**용 스크립트입니다.

- 동네 순위(`DONG_TIER_RANK`)로 묶어 보여 주고 동네별 평균 평당가 표시
- `실1층`·`공부반지` 감지(공부상 반지하 · 실지상 · 반층 등) — **표시만** (실1층만 필터 토글 없음). 공시가 조회 시 상세 페이지의 중개사 설명 전체 텍스트로 자동 갱신
- `공시가` 조회 — 행별 `조회` 버튼 또는 상단 `공시가 순차조회`(중지·진행률·건당 0.4~0.8초 간격)로 네이버부동산 `front-api`의 호별 공시가격(2026.1.1)을 불러와 `공시가 · 비율` 열에 `9,990만` / `110%` 표시. 호 특정이 안 되면 건물 최고 기준 `~` 표기 + 툴팁으로 기준 안내, 단지 정보가 없으면 `공시가 없음`
- `저/N층`·`저층/N층`·`저` 매칭 — **저층은 반지하로 보고 먼저 살핀다.** 매물 설명(카드 + 상세 중개사 설명)에 `반지하 아님`·`반지하X`·`지하 아님`·`1층` 같은 명시적 부정 표현이 없으면 건물의 지하(지층·반지하) 호실을 전용면적까지 맞춰 최우선으로 매칭(`저층 → 지하 호실 우선·전용면적 일치`)하고, 지하 호실이 없거나 지하 안에 면적이 맞는 호가 없을 때만 지상 `1~⌈N/3⌉층` 저층대로 폴백. `B1/3층`·`반지하` 단서 매칭과 `중/고` 층대·`1층 vs 10층`·`B1 vs B2` 규칙은 그대로
- `실거래추정` 열 — 국토교통부 연립·다세대 매매 실거래가(2026.01~12 · 중개거래만 · 해제·직거래 제외 · 서울 25개구 + 인천 11개 + 경기 47개 시·군·구)를 `tools/build_rh_estimate.py`로 집계한 `data/rh_estimate.json`을 패널이 열릴 때 한 번만 받아, `공시가 · 비율` 바로 오른쪽에 `1.42억` / `-14.2%`(호가 ÷ 추정가, 저평가 초록·파랑 / 고평가 회색·빨강)로 표시. 동네 `guName|동` × 면적대(소형 <30㎡ · 중형 30~50㎡ · 대형 50㎡↑) × 연식대(신축 2016+ · 준신축 2006~2015 · 구축 ~2005) → 면적대 → 동네 전체 순으로 표본 `n≥3`인 버킷의 중간값(평당) 사용, 부족하면 `-`(툴팁 `실거래 표본 부족`). 툴팁: `신당동 · 중형(30~50㎡)·준신축 실거래 N건 중간값 기준 · 평당 XXX만 (2026.01~12, 중개거래)`
- 표 가독성: 글자 12px+, 헤더 sticky, 줄무늬, hover·선택 강조, `tabular-nums` 우측 정렬, 패널 기본 너비 620px(최대 96vw · 표 9열)
- `@평당가` 정렬
- 최저·평균·최고 평당가 카드 (누르면 해당 매물로 이동)
- 자동 스크롤 수집(250건까지)
- **서울 25개구 · 인천 11개 · 경기 47개 자동** — 우하단 `서울 25개구 자동` · `인천 11개 자동` · `경기 47개 자동` 버튼으로 각 지역의 구·군을 순서대로 조회해 한 표에 누적(매물번호 중복 제거 · 지역 이동 간 2~3초 · 공시가 조회 건당 0.4~0.8초 · 조회 결과 캐시 재사용). 자동 순회 3개 모드에서는 **읍·면·리 제외**(동·가 매물만 — `봉담읍`·`조안면`·`갈천리`처럼 토큰이 읍/면/리로 끝나는 주소만 빼고 `오리동`·`면목동`·`신읍동` 같은 '동' 이름은 유지) 후 **전용 10평 이상**(`AUTO25_MIN_PYEONG = 10`)이면서 **실거래추정가 대비 -30% 이하**(`AUTO25_MIN_RH_DISCOUNT = -30`, 매매가 ≤ 추정가 × 0.70 · 표시 비율 `-30.0%` 이하)인 매물만 표에 넣는다 — 평수·실거래 조건은 **공시가를 조회하기 전에 먼저 걸러**(표본 부족 `-`도 표에 넣지 않음) 불필요한 API 요청을 줄인다. 그 뒤 공시가 비율 **130% 초과 매물을 표에서 자동 제외**하고 `공시가 없음`·130% 이하는 표시. 진행줄 `3/25 강북구 · N건` + 헤더 건수 옆 작은 진행률 `%` + `■ 중지` 버튼. 다른 지역 버튼을 누르면 진행 중인 순회를 안전하게 멈추고 그 지역으로 전환. 현재 화면의 필터(매매·빌라/연립·가격)를 그대로 사용. 단일 구 `매물 수집`은 이 필터 없이 전 건 그대로 표시
- 패널 드래그·리사이즈·숨김
- 행 클릭 시 해당 매물 카드 위치 하이라이트 + `https://fin.land.naver.com/articles/{매물번호}` **상세 페이지를 새 탭으로 열기**(자동 순회로 모은 `el: null` 행 포함 · 공시가 `조회` 버튼 클릭은 제외)

실행 방법 두 가지(사이트 ‘북마클릿’ 탭 참고):
1. 원격 로더: `javascript:(()=>{const s=document.createElement('script');s.src='https://daesungauction.github.io/villa-deals/bookmarklet/villa_filter_v2.js?t='+Date.now();document.body.appendChild(s);})();`
2. 직접 실행: 위 js 파일 전체를 그대로 실행(콘솔 붙여넣기 또는 전체 코드가 담긴 북마크릿). 사이트의 ‘북마클릿’ 탭에서 복사 가능.
