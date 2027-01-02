(() => {
  document.getElementById('custom-villa-collector')?.remove();
  document.getElementById('custom-villa-collector-25')?.remove();
  document.getElementById('custom-villa-collector-incheon')?.remove();
  document.getElementById('custom-villa-collector-gyeonggi')?.remove();
  document.getElementById('custom-villa-gap')?.remove();
  document.getElementById('custom-villa-buttons')?.remove();
  document.getElementById('custom-villa-autoscroll')?.remove();
  document.getElementById('custom-villa-panel')?.remove();
  document.getElementById('custom-villa-reopen-btn')?.remove();
  document.getElementById('custom-villa-type3')?.remove();
  document.getElementById('custom-villa-type1')?.remove();
  document.getElementById('villa-btn-tooltip')?.remove();

  let ascSort = true;
  let lastRows = [];
  let cachedRawRows = [];
  let isScrolling = false;
  let isMinimized = false;
  let pickedInfo = '';

  // ── 지역 자동 순회 상태 (서울 25개구 · 경기 22개 시·구 · 인천 5개 구) ─────────
  // 코드는 fin.land.naver.com `front-api/v1/legalDivision/subInfoList`(legalDivisionLevelType=GUN) 실측값
  const SEOUL_GU = [
    { name: '종로구', code: '1111000000' }, { name: '중구', code: '1114000000' },
    { name: '용산구', code: '1117000000' }, { name: '성동구', code: '1120000000' },
    { name: '광진구', code: '1121500000' }, { name: '동대문구', code: '1123000000' },
    { name: '중랑구', code: '1126000000' }, { name: '성북구', code: '1129000000' },
    { name: '강북구', code: '1130500000' }, { name: '도봉구', code: '1132000000' },
    { name: '노원구', code: '1135000000' }, { name: '은평구', code: '1138000000' },
    { name: '서대문구', code: '1141000000' }, { name: '마포구', code: '1144000000' },
    { name: '양천구', code: '1147000000' }, { name: '강서구', code: '1150000000' },
    { name: '구로구', code: '1153000000' }, { name: '금천구', code: '1154500000' },
    { name: '영등포구', code: '1156000000' }, { name: '동작구', code: '1159000000' },
    { name: '관악구', code: '1162000000' }, { name: '서초구', code: '1165000000' },
    { name: '강남구', code: '1168000000' }, { name: '송파구', code: '1171000000' },
    { name: '강동구', code: '1174000000' }
  ];
  // 수도권 서울급 입지 필터(2027-01-02 사용자 확정): 인천 5개 구 · 경기 22개 시·구만 순회한다(서울 25개구는 전체 유지)
  //  · 2027-01-02 추가(실측 fin.land.naver.com subInfoList GUN): 인천 서해구 2827500000 · 경기 수원시 장안구 4111100000 · 화성시 동탄구 4159700000
  const INCHEON_GU = [
    { name: '부평구', code: '2823700000' }, { name: '남동구', code: '2820000000' },
    { name: '연수구', code: '2818500000' }, { name: '미추홀구', code: '2817700000' },
    { name: '서해구', code: '2827500000' }
  ];
  const GYEONGGI_GU = [
    { name: '과천시', code: '4129000000' },
    { name: '성남시 분당구', code: '4113500000' }, { name: '성남시 수정구', code: '4113100000' }, { name: '성남시 중원구', code: '4113300000' },
    { name: '광명시', code: '4121000000' }, { name: '하남시', code: '4145000000' }, { name: '구리시', code: '4131000000' },
    { name: '안양시 동안구', code: '4117300000' }, { name: '안양시 만안구', code: '4117100000' },
    { name: '의왕시', code: '4143000000' }, { name: '군포시', code: '4141000000' },
    { name: '부천시 원미구', code: '4119200000' }, { name: '부천시 소사구', code: '4119400000' }, { name: '부천시 오정구', code: '4119600000' },
    { name: '고양시 덕양구', code: '4128100000' }, { name: '고양시 일산동구', code: '4128500000' },
    { name: '수원시 영통구', code: '4111700000' }, { name: '수원시 팔달구', code: '4111500000' },
    { name: '용인시 수지구', code: '4146500000' }, { name: '용인시 기흥구', code: '4146300000' },
    { name: '수원시 장안구', code: '4111100000' }, { name: '화성시 동탄구', code: '4159700000' }
  ];

  // ── 지방 핵심 11개 시(부산·대구·광주·대전·울산·세종·전주·창원 + 청주·천안·아산) 해당 구 ──
  // 코드는 fin.land.naver.com `front-api/v1/legalDivision/subInfoList`(GUN) 실측값 (LAWD 5자리 + 00000)
  // 핵심지(⭐)가 속한 구를 앞쪽에 둬서 먼저 훑는다.
  const BUSAN_GU = [
    { name: '부산진구', code: '2623000000' }, { name: '동구', code: '2617000000' },
    { name: '남구', code: '2629000000' }, { name: '동래구', code: '2626000000' },
    { name: '연제구', code: '2647000000' }, { name: '수영구', code: '2650000000' },
    { name: '해운대구', code: '2635000000' }, { name: '중구', code: '2611000000' },
    { name: '서구', code: '2614000000' }, { name: '영도구', code: '2620000000' },
    { name: '북구', code: '2632000000' }, { name: '사하구', code: '2638000000' },
    { name: '금정구', code: '2641000000' }, { name: '강서구', code: '2644000000' },
    { name: '사상구', code: '2653000000' }, { name: '기장군', code: '2671000000' }
  ];
  const DAEGU_GU = [
    { name: '수성구', code: '2726000000' }, { name: '달서구', code: '2729000000' },
    { name: '중구', code: '2711000000' }, { name: '동구', code: '2714000000' },
    { name: '서구', code: '2717000000' }, { name: '남구', code: '2720000000' },
    { name: '북구', code: '2723000000' }, { name: '달성군', code: '2771000000' },
    { name: '군위군', code: '2772000000' }
  ];
  const GWANGJU_GU = [
    { name: '남구', code: '1227000000' }, { name: '동구', code: '1221000000' },
    { name: '서구', code: '1224000000' }, { name: '북구', code: '1230000000' },
    { name: '광산구', code: '1233000000' }
  ];
  const DAEJEON_GU = [
    { name: '유성구', code: '3020000000' }, { name: '서구', code: '3017000000' },
    { name: '중구', code: '3014000000' }, { name: '동구', code: '3011000000' },
    { name: '대덕구', code: '3023000000' }
  ];
  const ULSAN_GU = [
    { name: '남구', code: '3114000000' }, { name: '중구', code: '3111000000' },
    { name: '동구', code: '3117000000' }, { name: '북구', code: '3120000000' },
    { name: '울주군', code: '3171000000' }
  ];
  const SEJONG_GU = [{ name: '세종시', code: '3611000000' }];
  const JEONJU_GU = [
    { name: '전주시 덕진구', code: '5211300000' }, { name: '전주시 완산구', code: '5211100000' }
  ];
  const CHANGWON_GU = [
    { name: '창원시 성산구', code: '4812300000' }, { name: '창원시 마산합포구', code: '4812500000' },
    { name: '창원시 의창구', code: '4812100000' }, { name: '창원시 마산회원구', code: '4812700000' },
    { name: '창원시 진해구', code: '4812900000' }
  ];

  // ── 신규 3개 시(청주·천안·아산) 해당 구 ──
  // 코드는 fin.land.naver.com `front-api/v1/legalDivision/subInfoList`(GUN) 실측값 (2027-01-02 · LAWD 5자리 + 00000)
  const CHEONGJU_GU = [
    { name: '청주시 흥덕구', code: '4311300000' }, { name: '청주시 서원구', code: '4311200000' }
  ];
  const CHEONAN_ASAN_GU = [
    { name: '천안시 서북구', code: '4413300000' }, { name: '아산시', code: '4420000000' }
  ];

  // 공통 선호 핵심지 70곳 — `시도|시군구` → 법정동 배열 (시도|시군구|법정동 쌍 매칭 · 동명이인 0건)
  //  · 기존 44곳 전부 보존 + 지방 8개 시 16동 + 신규 3개 시(청주·천안·아산) 10동 = 70곳
  //  · 추가 16동: 대전 유성구 어은·궁동·장대·봉명·관평동 / 부산 금정구 장전·구서동 / 대구 북구 산격·복현·대현동 · 동구 신천동
  //    광주 서구 광천·치평동 · 북구 임동 / 전북 전주시 덕진구 덕진동1가 / 울산 남구 삼산동
  //  · 신규 3개 시 10동: 충북 청주시 흥덕구 복대·가경·송절동 · 서원구 산남동 / 충남 천안시 서북구 불당·백석·성성·차암동 · 아산시 배방읍 북수리·장재리
  //  · 창원 사파동 · 광주 지산동 · 경북 구미는 사용자 확정 제외
  //  · 동명이인 차단 예: 대구 북구 대현동 O · 서울 서대문구 대현동 X / 울산 남구 삼산동 O · 인천 부평구 삼산동 X / 대구 수성구 대흥동 O · 대전 중구 대흥동 X
  const CORE_DONGS_BY_GU = {
    '세종|세종시': ['다정동', '어진동', '나성동', '새롬동'],
    '대전|유성구': ['도룡동', '전민동', '문지동', '신성동', '어은동', '궁동', '장대동', '봉명동', '관평동'],
    '대전|서구': ['둔산동'],
    '대구|달서구': ['죽전동', '감삼동'],
    '대구|중구': ['삼덕동', '대봉동'],
    '대구|수성구': ['범어동', '만촌동', '연호동', '대흥동'],
    '대구|북구': ['산격동', '복현동', '대현동'],
    '대구|동구': ['신천동'],
    '광주|남구': ['봉선동'],
    '광주|서구': ['광천동', '치평동'],
    '광주|북구': ['임동'],
    '전북|전주시 덕진구': ['장동', '만성동', '덕진동1가'],
    '경남|창원시 성산구': ['용호동', '상남동'],
    '울산|남구': ['옥동', '신정동', '삼산동'],
    '부산|중구': ['남포동', '중앙동'],
    '부산|동구': ['좌천동', '수정동', '초량동'],
    '부산|남구': ['문현동', '대연동'],
    '부산|동래구': ['온천동', '명륜동'],
    '부산|연제구': ['거제동', '연산동'],
    '부산|부산진구': ['부암동', '양정동', '부전동', '범전동', '전포동'],
    '부산|수영구': ['민락동', '남천동'],
    '부산|해운대구': ['우동', '중동'],
    '부산|금정구': ['장전동', '구서동'],
    '충북|청주시 흥덕구': ['복대동', '가경동', '송절동'],
    '충북|청주시 서원구': ['산남동'],
    '충남|천안시 서북구': ['불당동', '백석동', '성성동', '차암동'],
    '충남|아산시': ['배방읍 북수리', '배방읍 장재리']
  };
  // `시도|시군구|법정동` 쌍 Set (70곳) — isCoreDong(name, gu, sido) 이 세 값을 함께 대조한다
  const CORE_DONGS = new Set(Object.keys(CORE_DONGS_BY_GU).reduce((acc, g) => {
    CORE_DONGS_BY_GU[g].forEach(d => acc.push(g + '|' + d));
    return acc;
  }, []));

  // 유형 1·3 전국 핵심지 버튼 공통 순회 범위: 지방 핵심 11개 시(부산·대구·광주·대전·울산·세종·전주·창원 + 청주·천안·아산) 해당 52개 구
  const CORE_CITY_GROUPS = [
    { sido: '부산', units: BUSAN_GU },
    { sido: '대구', units: DAEGU_GU },
    { sido: '광주', units: GWANGJU_GU },
    { sido: '대전', units: DAEJEON_GU },
    { sido: '울산', units: ULSAN_GU },
    { sido: '세종', units: SEJONG_GU },
    { sido: '전북', units: JEONJU_GU },
    { sido: '경남', units: CHANGWON_GU },
    { sido: '충북', units: CHEONGJU_GU },
    { sido: '충남', units: CHEONAN_ASAN_GU }
  ];
  // 유형1·유형3 순회 범위: 지방 핵심 11개 시(부산·대구·광주·대전·울산·세종·전주·창원·청주·천안·아산) 해당 52개 구 (수도권 없음)
  //  표시 동은 ⭐ 선호 핵심지 70곳(CORE_DONGS_BY_GU · 시도|시군구|법정동 쌍)만 — 나머지 동은 공시가 조회 전에 생략한다
  const CORE_SCOPE_UNITS = CORE_CITY_GROUPS.reduce((acc, g) => {
    g.units.forEach(u => acc.push({ name: u.name, code: u.code, sido: g.sido }));
    return acc;
  }, []);

  const TYPE3_NAME = '유형3 · 다세대·연립·도시형생활주택';
  const TYPE1_NAME = '유형1 · 단독·다가구·상가주택';
  const TYPE3_TYPES = ['A05', 'A06', 'A07', 'C02'];   // 빌라 그룹: 연립 A05·다세대 A06·도시형생활주택(도생) A07·빌라 C02 (네이버 지도 '빌라' 필터 실측)
  const TYPE1_TYPES = ['C03', 'D05'];                 // 단독/다가구 C03·상가주택 D05 (네이버 지도 필터 실측)
  // 수도권 3개 버튼(서울 25개구·경기 22개 시·구·인천 5개 구) 고정 조건 — fin.land.naver.com 필터 UI 실측 코드
  //  빌라(연립·다세대·도생·빌라) A05·A06·A07·C02 / 재개발 F01 / 단독/다가구 C03 / 전원주택 C04 / 상가주택 D05
  const METRO_FIXED_TYPES = ['A05', 'A06', 'A07', 'C02', 'F01', 'C03', 'C04', 'D05'];
  const METRO_LAND_TYPES = ['C03', 'C04', 'D05', 'F01'];   // 토지 평당가 기준으로 보는 유형(단독/다가구·전원주택·상가주택·재개발)
  const METRO_FIXED_MAX_PRICE_MAN = 15000;                 // 매매가 1억 5,000만 원 이하 (2027-01-02 사용자: "가격 1.5로 바꿔봐")
  const METRO_FIXED_PRICE_WON = METRO_FIXED_MAX_PRICE_MAN * 10000;   // 150,000,000원
  const METRO_MIN_APPROVAL_ELAPSED_YEAR = 10;              // 사용승인일 10년 이상 (2027-01-02 사용자: "아. 10년 ㄱㄱ" · API approvalElapsedYear min 10 · 2027년 기준 2017년 이하 준공)
  const PRICE_CAP_METRO_WON = 110000000;              // 수도권 1억 1,000만 이하 (유형1·3 전용 — 비수도권만 순회하므로 서울·경기·인천 3개 버튼 상한과 무관)
  const PRICE_CAP_LOCAL_WON = 220000000;              // 비수도권 2억 2,000만 이하
  const TYPE1_MIN_LAND_MED = 700;                     // 동별 토지 평당가 중간값 700만 초과 지역만
  const TYPE1_MIN_DISCOUNT = -30;                     // 토지 평당가 중간값 대비 -30% 이하
  const TYPE1_MIN_PYEONG = 10;                        // 대지면적(없으면 전용·연면적) 10평 이상
  // 유형1 위장·부분 매매 필터(2027-01-02 유형1 40건 상세 실물 대조 실측)
  //  · 수도권 3개 버튼의 단독/다가구·전원주택·상가주택(C03·C04·D05) 행도 같은 위장·부분매매 필터를 통과한다
  //  · 목록 요약(articleName + articleFeatureDescription)에 빌라·다세대·연립·호실·원룸 등 비-단독/다가구 단서
  //  · 부분 매매 단서: 건물만·건물부분·부분매매·부속토지·지분·층만·세대만·호실매매
  //  · 상세 중개사 설명(ArticleRealtorDescription)의 같은 단서(빌라·아파트는 중개사 홍보문 오탐이 있어 요약에서만 봄)
  //  · 구조적 단서: 연면적 > 대지×1.5 인데 동네 토지 평당가 대비 -75% 이하
  const TYPE1_FAKE_SUMMARY_RE = /(다세대|연립\s*주택|연립|빌라|도시형\s*생활|도생|구분\s*등기|오피스텔|호실|전유|원룸|투룸|쓰리룸|고시원)/;
  const TYPE1_PARTIAL_RE = /(건물\s*만|건물\s*부분|부분\s*만?\s*매매|부속\s*토지|토지\s*지분|지분\s*매매|층\s*만|세대\s*만|호실\s*매매)/;
  const TYPE1_FAKE_DETAIL_RE = /(다세대|연립\s*주택|도시형\s*생활|도생|구분\s*등기|오피스텔|호실|전유|원룸|투룸|쓰리룸|고시원)/;
  const TYPE1_CUE_TYPES = ['C03', 'C04', 'D05'];       // 위장·부분매매 필터를 적용하는 유형(단독/다가구·전원주택·상가주택)
  const METRO_SIDO = new Set(['서울', '인천', '경기']);
  // ── 경기·인천 서울급 핵심 동 화이트리스트 (2027-01-02 사용자 확정 · 법정동 단위) ──
  //  기존 `1,132만/평` 숫자 컷은 n=1 특수·신축 거래(일산동구 사리현동 1,653만 · 산황동 1,531만)가 컷을 뚫는 착시가 있어,
  //  구(시군구) 단위 숫자 컷 대신 시군구 + 법정동 쌍으로 정확히 매칭하는 핵심 동 화이트리스트로 교체한다.
  //  · 철도·역세권 · 대규모 주거/업무 · 준서울 입지가 확실한 핵심 동만 등재 — 사리현동·산황동·문봉동·설문동·성석동·지영동·중산동 등 외곽·농지·전원 동은 100% 제외
  //  · 실제 data/sh_estimate.json · data/rh_estimate.json 법정동명과 대조(행정동 → 법정동 정리: 범계동→호계동 · 부흥동→비산동·관양동(이미 등재) · 매산동→매산로1·2·3가 · 팔달로→팔달로1·2·3가 · 군포 재궁동/오금동/수리동/광정동→산본동(이미 등재) · 위례→창곡동/학암동 · 광명역→일직동)
  //  · 동명이인 타 구 혼입 방지 — 같은 '갈현동'(과천시 O · 성남시 중원구 X) · '중동'(부천시 원미구 O · 수원시 팔달구/용인시 기흥구 X) · '중앙동'(과천시·성남시 중원구 O · 그 외 X)처럼 시군구 + 동 쌍으로만 통과한다
  //  · 경기 22개 시·구 139곳 · 인천 5개 구 27곳 = 166곳 (2027-01-02 추가: 성남시 수정구 시흥·금토동 · 용인시 기흥구 농서동 · 고양시 덕양구 동산동 · 인천 서해구 청라동 · 수원시 장안구 정자동 · 화성시 동탄구 영천·여울·방교동 + 구 3개)
  const GYEONGGI_CORE_DONGS = {
    '과천시': ['중앙동', '별양동', '원문동', '부림동', '문원동', '관문동', '과천동', '갈현동'],
    '성남시 분당구': ['정자동', '서현동', '수내동', '이매동', '야탑동', '판교동', '백현동', '삼평동', '구미동', '금곡동', '분당동'],
    '성남시 수정구': ['태평동', '신흥동', '수진동', '복정동', '창곡동', '산성동', '단대동', '시흥동', '금토동'],
    '성남시 중원구': ['성남동', '중앙동', '금광동', '은행동', '상대원동', '하대원동', '도촌동'],
    '광명시': ['철산동', '하안동', '광명동', '소하동', '일직동'],
    '하남시': ['신장동', '덕풍동', '망월동', '풍산동', '학암동', '감일동'],
    '구리시': ['수택동', '인창동', '교문동', '토평동', '갈매동'],
    '안양시 동안구': ['평촌동', '호계동', '관양동', '비산동'],
    '안양시 만안구': ['안양동', '석수동', '박달동'],
    '의왕시': ['내손동', '포일동', '오전동', '고천동', '삼동'],
    '군포시': ['산본동', '금정동', '당동', '당정동'],
    '부천시 원미구': ['중동', '상동', '심곡동', '원미동', '약대동', '역곡동', '춘의동', '소사동', '도당동'],
    '부천시 소사구': ['소사본동', '송내동', '심곡본동', '괴안동', '범박동', '옥길동'],
    '부천시 오정구': ['원종동', '고강동', '오정동', '삼정동'],
    '고양시 덕양구': ['행신동', '화정동', '삼송동', '지축동', '원흥동', '향동동', '덕은동', '성사동', '토당동', '도내동', '동산동'],
    '고양시 일산동구': ['정발산동', '마두동', '백석동', '장항동', '식사동', '풍동'],
    '수원시 영통구': ['영통동', '매탄동', '원천동', '이의동', '하동', '망포동', '신동'],
    '수원시 팔달구': ['인계동', '우만동', '매산로1가', '매산로2가', '매산로3가', '화서동', '팔달로1가', '팔달로2가', '팔달로3가', '지동', '고등동'],
    '용인시 수지구': ['풍덕천동', '신봉동', '성복동', '동천동', '죽전동', '상현동'],
    '용인시 기흥구': ['구갈동', '신갈동', '보정동', '동백동', '영덕동', '서천동', '상갈동', '농서동'],
    '수원시 장안구': ['정자동'],
    '화성시 동탄구': ['영천동', '여울동', '방교동']
  };
  const INCHEON_CORE_DONGS = {
    '부평구': ['부평동', '산곡동', '청천동', '갈산동', '삼산동', '부개동', '십정동', '일신동'],
    '남동구': ['구월동', '간석동', '만수동', '서창동', '논현동', '고잔동'],
    '연수구': ['송도동', '연수동', '동춘동', '옥련동', '청학동', '선학동'],
    '미추홀구': ['주안동', '도화동', '용현동', '학익동', '숭의동', '관교동'],
    '서해구': ['청라동']
  };
  // 경기·인천 서울급 핵심 동 판별 — 시군구 + 법정동 쌍으로 정확히 매칭한다(동명이인 타 구 혼입 방지)
  function isMetroCoreDong(r) {
    if (!r) return false;
    const sido = rhSidoNorm(r.sido || '');
    if (sido && sido !== '경기' && sido !== '인천') return false;   // 서울·지방 행은 대상 아님
    const gu = String(r.guName || '').trim();
    let dong = String(r.dongShort || r.dong || '').trim();
    if (dong.indexOf(' ') >= 0) dong = dong.split(' ').pop();
    if (!gu || !dong || dong === '-') return false;
    let list = null;
    if (sido === '경기') list = GYEONGGI_CORE_DONGS[gu];
    else if (sido === '인천') list = INCHEON_CORE_DONGS[gu];
    else list = GYEONGGI_CORE_DONGS[gu] || INCHEON_CORE_DONGS[gu];
    return Array.isArray(list) && list.indexOf(dong) >= 0;
  }

  // ── 2026 급지표 1.0~3.0 지역 강조 (숫자 표시 없음 · 동 칸 강조만 · 2027-01-02 사용자: "이 위치도 강조해줘 / 뒷부분 말고 3.0까지만 / 숫자를 달지말고 걍 강조로" · "비슷한 급들의 지방도 마찬가지로 강조") ──
  //  · 서울 25개구 · 서울 갭 1억↓ · 경기 22개 · 지방 유형1·유형3(최상급 핵심 동) 전 버튼 공통
  //  · 반드시 시도 + 시군구 + 법정동 쌍 매칭 — 송파구 신천동 O / 대구 동구 신천동 X · 양천구 목동 O / 화성시 동탄구 목동 X · 수원시 장안구 정자동 X(성남시 분당구 정자동 O)
  //  · 목록 API 의 dongShort 는 행정동 이름일 수 있어(반포1동·삼성2동·목1동·금호1가동 등) 법정동 이름과 행정동 이름을 함께 매칭한다
  //  · 급지표 숫자(1.4·2.2 등)는 표시하지 않는다 — 최상급지(1.0~1.9) 는 `최상급` · 상급지(2.0~3.0) 는 `상급` 남색/파랑 칩만
  const PREMIUM_TIER_LABEL = { top: '최상급', mid: '상급' };
  const PREMIUM_2026_RULES = [
    // ── 서울 · 경기 1.0~1.9 최상급지 ──
    { tier: 'top', sido: '서울', gu: '강남구', re: /^(?:압구정동|청담동|대치\d*동|삼성\d*동|도곡\d*동|개포\d*동|일원\d*동|일원본동|역삼\d*동|수서동|자곡동|신사동)$/ },
    { tier: 'top', sido: '서울', gu: '서초구', re: /^(?:반포동|반포본동|반포\d+동|잠원동|서초\d*동|방배\d*동)$/ },
    { tier: 'top', sido: '서울', gu: '송파구', re: /^(?:잠실\d*동|신천동|잠실본동)$/ },
    { tier: 'top', sido: '서울', gu: '용산구', re: /^(?:한남동|이촌\d*동)$/ },
    { tier: 'top', sido: '서울', gu: '성동구', re: /^성수(?:동)?[12]가(?:\d*동)?$/ },
    { tier: 'top', sido: '서울', gu: '영등포구', re: /^(?:여의도동|여의동)$/ },
    { tier: 'top', sido: '서울', gu: '양천구', re: /^(?:목동|목\d동)$/ },
    // ── 서울 · 경기 2.0~3.0 상급지 ──
    // ① 공덕 · 아현 · 마포 생활권 (마포 · 중구 중림/만리 · 용산 청파/효창/원효로/한강로 · 서대문 충정로 · 종로 교남) — 같은 생활권 인접 법정동 + 행정동 이름(서강동·충현동·한강로동·청구동 등) 함께 매칭
    { tier: 'mid', sido: '서울', gu: '마포구', re: /^(?:마포동|용강동|도화동|염리동|대흥동|신공덕동|아현동|공덕동|성산\d*동|토정동|신수동|창전동|현석동|구수동|상수동|합정동|서강동|중동)$/ },
    { tier: 'mid', sido: '서울', gu: '중구', re: /^(?:신당\d*동|다산동|약수동|청구동|동화동|중림동|만리동[12]가|순화동|의주로[12]가|봉래동[12]가|황학동|흥인동|무학동)$/ },
    { tier: 'mid', sido: '서울', gu: '용산구', re: /^(?:청파동[1-3]가|청파동|서계동|후암동|효창동|원효로[1-4]가|원효로[12]동|용문동|도원동|산천동|신계동|신창동|문배동|청암동|한강로[1-3]가|한강로동)$/ },
    { tier: 'mid', sido: '서울', gu: '서대문구', re: /^(?:북아현동|충정로[23]가|합동|미근동|옥천동|천연동|냉천동|영천동|충현동)$/ },
    { tier: 'mid', sido: '서울', gu: '종로구', re: /^(?:교남동|교북동)$/ },
    // ② 왕십리 · 옥수 · 금호 · 행당 · 성수 생활권 (마장동은 왕십리역 인접 · 송정동·용답동·사근동 제외)
    { tier: 'mid', sido: '서울', gu: '성동구', re: /^(?:옥수동|왕십리도선동|왕십리2동|상왕십리동|하왕십리동|도선동|홍익동|금호동[1-4]가|금호[1-4]가동|행당\d*동|응봉동|마장동)$/ },
    // ③ 이수 · 사당 · 흑석 · 노량진 · 상도 · 동작 · 여의도 · 영등포 생활권 (영등포구 대림동·도림동 제외)
    { tier: 'mid', sido: '서울', gu: '동작구', re: /^(?:흑석동|노량진\d*동|사당\d*동|동작동|상도\d*동|본동|대방동|신대방\d*동)$/ },
    { tier: 'mid', sido: '서울', gu: '영등포구', re: /^(?:당산동[1-6]가|당산\d동|당산동|문래동[1-6]가|문래\d동|문래동|신길\d*동|영등포동[1-8]가|영등포동|영등포본동|양평동[1-6]가|양평\d동|양평동|양화동)$/ },
    // ④ 강남 · 서초 · 송파 · 강동 생활권 (강동구 천호·성내·길동은 3.1+ 제외)
    { tier: 'mid', sido: '서울', gu: '강남구', re: /^(?:논현\d*동|세곡동|율현동)$/ },
    { tier: 'mid', sido: '서울', gu: '서초구', re: /^(?:양재\d*동|내곡동|염곡동|우면동|신원동|원지동)$/ },
    { tier: 'mid', sido: '서울', gu: '송파구', re: /^(?:오륜동|둔촌\d*동|가락\d*동|가락본동|문정\d*동|장지동|위례동|거여\d*동|마천\d*동|송파\d*동|방이\d*동|석촌동|삼전동|오금동|풍납\d*동)$/ },
    { tier: 'mid', sido: '서울', gu: '강동구', re: /^(?:고덕\d*동|상일\d*동|명일\d*동|암사\d*동|강일동|둔촌\d*동)$/ },
    { tier: 'mid', sido: '서울', gu: '광진구', re: /^(?:광장동|자양\d*동|구의\d*동)$/ },
    // ⑤ 마곡 · 성산 · 신도림 생활권 (강서구 방화·화곡 제외 · 마포구 성산·중동만 · 구로구 신도림동)
    { tier: 'mid', sido: '서울', gu: '강서구', re: /^(?:마곡동|내발산동|발산\d*동)$/ },
    { tier: 'mid', sido: '서울', gu: '구로구', re: /^신도림동$/ },
    // ⑥ 경기 과천 · 판교 · 분당 · 위례 (과천시·분당구 빠진 법정동 하산운동·구미1동·막계동·주암동 · 하남 위례 감이동 포함)
    { tier: 'mid', sido: '경기', gu: '과천시', re: /^(?:중앙동|별양동|원문동|부림동|문원동|관문동|과천동|갈현동|막계동|주암동)$/ },
    { tier: 'mid', sido: '경기', gu: '성남시 분당구', re: /^(?:백현동|삼평동|판교동|운중동|하산운동|정자\d*동|수내\d*동|서현\d*동|이매\d*동|야탑\d*동|구미\d*동|금곡동|분당동)$/ },
    { tier: 'mid', sido: '경기', gu: '성남시 수정구', re: /^창곡동$/ },
    { tier: 'mid', sido: '경기', gu: '하남시', re: /^(?:학암동|감이동)$/ },
    // ── 지방 최상급 핵심 동 (2027-01-02 추가) ──
    { tier: 'top', sido: '부산', gu: '해운대구', re: /^(?:우동|중동)$/ },
    { tier: 'top', sido: '부산', gu: '수영구', re: /^(?:남천동|광안동|민락동)$/ },
    { tier: 'top', sido: '부산', gu: '동래구', re: /^온천동$/ },
    { tier: 'top', sido: '대구', gu: '수성구', re: /^(?:범어동|만촌동)$/ },
    { tier: 'top', sido: '대전', gu: '유성구', re: /^도룡동$/ },
    { tier: 'top', sido: '대전', gu: '서구', re: /^둔산동$/ },
    { tier: 'top', sido: '광주', gu: '남구', re: /^봉선동$/ },
    { tier: 'top', sido: '광주', gu: '서구', re: /^치평동$/ },
    { tier: 'top', sido: '울산', gu: '남구', re: /^(?:옥동|신정동)$/ },
    { tier: 'top', sido: '전북', gu: '전주시 덕진구', re: /^만성동$/ },
    { tier: 'top', sido: '경남', gu: '창원시 성산구', re: /^(?:용호동|상남동)$/ },
    { tier: 'top', sido: '세종', gu: '세종시', re: /^(?:어진동|나성동|새롬동|다정동)$/ },
    { tier: 'top', sido: '충북', gu: '청주시 흥덕구', re: /^복대동$/ },
    { tier: 'top', sido: '충남', gu: '천안시 서북구', re: /^불당동$/ }
  ];

  // 2026 급지표 강조 대상인가 — 'top'(최상급지 1.0~1.9) | 'mid'(상급지 2.0~3.0) | ''(대상 아님). 시도+시군구+법정동 쌍 매칭
  function premiumGrade2026(r) {
    if (!r) return '';
    const sido = sidoShort(r.sido || '');
    const gu = String(r.guName || '').trim();
    const dong = String(r.dongShort || r.dong || '').replace(/\s+/g, '');
    if (!sido || !gu || !dong || dong === '-') return '';
    const tokens = dong.split('·');
    for (let i = 0; i < PREMIUM_2026_RULES.length; i++) {
      const rule = PREMIUM_2026_RULES[i];
      if (rule.sido !== sido || rule.gu !== gu) continue;
      for (let k = 0; k < tokens.length; k++) {
        if (rule.re.test(tokens[k])) return rule.tier;
      }
    }
    return '';
  }

  // 동 칸 강조 칩 — 숫자 없이 '최상급' / '상급' 남색·파랑 칩만 (툴팁에 2026 급지표 · 시도 시군구 동)
  function premiumBadgeHtml(tier, r) {
    if (!tier) return '';
    const label = PREMIUM_TIER_LABEL[tier] || '';
    if (!label) return '';
    const kind = tier === 'top' ? '최상급지' : '상급지';
    const where = [r && r.sido, r && r.guName, r && (r.dongShort || r.dong)].filter(Boolean).join(' ');
    const tip = `2026 급지표 ${kind} · ${where}`;
    return `<span class="pg-chip ${tier === 'top' ? 'pg-top' : 'pg-mid'}" title="${escHtml(tip)}">${escHtml(label)}</span>`;
  }


  // ── 서울 갭 1억↓ (6번째 버튼 · 2027-01-02 사용자 확정: "서울 25개구 자동에서 비롯해서 버튼 하나 더 · 매매가 3억 이하 · 전세 껴있는 물건만 · 갭 1억까지") ──
  //  · 서울 25개구 자동과 같은 서울 25개구 · 매매 · 유형 8종 · 사용승인일 10년 이상 · 전용 10평 이상 · 읍·면·리 뺌 · 역세권/재개발 1km · 위장/부분매매 필터
  //  · 매매가 상한은 3억 이하(dealPrice max 300,000,000원) — 네이버 요청 필터와 클라이언트 필터 양쪽에 건다
  //  · 실거래추정 -30%↓ 선필터(rh_estimate·sh_estimate · 5년 보충·구 중간값 폴백) · 공시가 비율 130%↓ 자동 조회(130% 초과 뺌 · 130↓ 블루 배지 · 공시가 없음 유지)를 서울 25개구 자동과 똑같이 적용한다
  const SEOUL_GAP_NAME = '서울 갭 1억↓';
  const SEOUL_GAP_MAX_PRICE_MAN = 30000;   // 매매가 3억 이하 (만 원)
  const SEOUL_GAP_MAX_GAP_MAN = 10000;     // 갭(매매가 - 전세보증금) 1억 이하 (만 원)

  const AUTO25_MAX_RATIO = 130;            // 자동 순회 모드에서 이 비율(%) 초과 매물은 표에서 자동 제외
  const AUTO25_MIN_RH_DISCOUNT = -30;      // 자동 순회 모드: 실거래추정가 대비 이 값(%) 이하로 싼 매물만 표시 (매매가 ≤ 추정가 × 0.70)
  const AUTO25_MIN_PYEONG = 10;            // 자동 순회 모드: 전용면적이 이 평수 이상인 매물만 표시 (약 33.06㎡)
  const REGION_SETS = {
    seoul:    { key: 'seoul',    label: '서울', sido: '서울', btnId: 'custom-villa-collector-25',       btnText: '서울 25개구 자동', progressLabel: '서울 25개구', units: SEOUL_GU },
    incheon:  { key: 'incheon',  label: '인천', sido: '인천', btnId: 'custom-villa-collector-incheon',  btnText: '인천 5개 자동',    progressLabel: '인천 5개',    units: INCHEON_GU },
    gyeonggi: { key: 'gyeonggi', label: '경기', sido: '경기', btnId: 'custom-villa-collector-gyeonggi', btnText: '경기 22개 자동',   progressLabel: '경기 22개',   units: GYEONGGI_GU }
  };
  const REGION_KEYS = ['seoul', 'incheon', 'gyeonggi'];
  const auto25Map = new Map();             // articleNo → row (지역 누적, 중복 제거)
  const auto25Hidden = new Set();          // 130% 초과로 표에서 빠진 articleNo
  let auto25Mode = false;                  // 자동 순회 누적 표를 보고 있는 상태
  let auto25Running = false;               // 순회 진행 중
  let auto25Stop = false;                  // ■ 중지 요청
  let auto25Region = 'seoul';              // 현재(또는 마지막) 자동 순회 지역 키
  let auto25Progress = { idx: 0, name: '', total: SEOUL_GU.length, done: false, stopped: false, progressLabel: '서울 25개구' };
  let auto25CurRatio = 0;                  // 현재 구 내 진행 비율(0~1) — 공시가 순차조회 진행에 따라 상승
  let auto25Session = 0;                   // 순회 세션(일반 매물 수집을 시작하면 진행 중 순회를 무효화)
  let auto25Program = 'metro';             // 진행 중/마지막 자동 모드: 'metro' | 'type3' | 'type1'
  let auto25Resume = null;                 // ■ 중지 후 ▶ 이어서 재개 정보: { program, region, nextIdx, total, progressLabel } — nextIdx = 이어서 시작할 0-based 구 인덱스

  // 유형1 단독·다가구 토지 평당가 통계(sh_estimate.json) — 유형1 버튼을 처음 누를 때 한 번만 받는다
  const SH_ESTIMATE_URL = 'https://daesungauction.github.io/villa-deals/data/sh_estimate.json';
  let shData = null;
  let shLoading = null;
  let shAttempted = false;
  let shError = '';

  // 전국 전철역 좌표 data/stations.json(OSM · 988역) — 표 `역세권` 열(직선 1,000m = 1km 이내) 계산용, 패널이 열릴 때 한 번만 받는다
  //  실측(2027-01-02 fin.land.naver.com legalDivisionArticleList): 위도 = representativeArticleInfo.address.coordinates.yCoordinate, 경도 = xCoordinate
  const STATIONS_URL = 'https://daesungauction.github.io/villa-deals/data/stations.json';
  const STATION_NEAR_M = 1000;             // 가장 가까운 역까지 직선거리 1,000m(1km) 이내 = 역세권 (2027-01-02 사용자 확정 · 5개 버튼 공통)
  const STATION_MAX_M = STATION_NEAR_M;    // 역세권 거리 상한 별칭(1km)
  let stationsData = null;                 // [[역명, 위도, 경도, 지역], ...]
  let stationsLoading = null;
  let stationsAttempted = false;
  let stationsError = '';

  // ── 재개발·정비구역 폴리곤 — data/redev_zones.json (전국 3,559구역 = 서울 상세 2,079 + 국토교통부 VWorld 비서울 1,480 · CC BY · 2026-12-09 기준) ──
  //  서울 2,079구역 = 서울시 공식 공간정보 OA-22712 (기준일 2026-09-10) · 유형·추진단계·세부유형 상세
  //  비서울 1,480구역 = 국토교통부 VWorld 용도지역지구정보 정비구역 (CC BY · 기준일 2026-12-09) · stage 빈값(추진단계 정보 없음) · kind '정비구역' · region 이 '서울'이 아니면 VWorld 구역
  //  zones 는 우선순위 정렬(재개발 → 재건축 → 신통기획 → 모아타운 → 도심공공 → 정비구역) · polygon=[[[lat,lng],…],…] · r=중심 반경m
  //  stage 에 준공·입주·사용승인이 들어간 완료 단지는 빼고 진행 중인 정비구역만 쓴다 · 패널이 열릴 때 한 번만 받는다 · 5개 버튼 전부 같은 폴리곤 매칭
  const REDEV_URL = 'https://daesungauction.github.io/villa-deals/data/redev_zones.json';
  const REDEV_DATA_DATE = '2026-09-10';        // 서울 OA-22712 기준일
  const REDEV_VWORLD_DATE = '2026-12-09';      // 국토교통부 VWorld 비서울 기준일
  const REDEV_DONE_RE = /(준공|입주|사용승인)/;
  let redevData = null;                    // { dataDate, vworldDataDate, zones: [{ name, kind, stage, sub, region, gu, noticeDate, lat, lng, r, polygon }] }
  let redevLoading = null;
  let redevAttempted = false;
  let redevError = '';

  // 공시가 조회 상태
  const gongsiCache = new Map();      // articleNo → { status, price, min, max, exact, prefix, hoNames, basis, reason, error }
  const buildingHoCache = new Map();  // complexNumber|buildingNumber → [{ hoName, price, baseDate, exclusiveSpace, supplySpace }]
  const detailDescCache = new Map();  // articleNo → 상세 중개사 설명 텍스트
  const detailMetaCache = new Map();  // articleNo → { complexNumber, pyeongTypeNumber } (상세 HTML dehydrated state key·communalComplexInfo)
  const pastDealCache = new Map();    // `${complexNumber}:${pyeongTypeNumber}` → { status, list, totalCount, error } (공시가 없음 빌라 과거 매매 실거래)
  let gongsiRunning = false;
  let gongsiStop = false;
  let gongsiProgress = { done: 0, total: 0 };
  const GONGSI_API = /(^|\.)fin\.land\.naver\.com$/.test(location.hostname) ? '' : 'https://fin.land.naver.com';
  // 실거래 추정가(국토부 연립·다세대 매매 실거래 집계 JSON) — 패널 열릴 때 한 번만 받아 메모리 캐시
  const RH_ESTIMATE_URL = 'https://daesungauction.github.io/villa-deals/data/rh_estimate.json';
  const ARTICLE_URL_BASE = 'https://fin.land.naver.com/articles/';
  let rhData = null;            // { months, updatedAt, data: { "구|동": { all, S, M, L, "S|N", ... } } }
  let rhLoading = null;         // 진행 중 fetch Promise
  let rhAttempted = false;      // 세션당 1회만 요청
  let rhError = '';             // 실패 사유
  let rhDongMap = null;         // 동 이름 → [구 이름] 역인덱스(단일 구 수집 행용)
  const RH_AREA_LABEL = { S: '소형(30㎡ 미만)', M: '중형(30~50㎡)', L: '대형(50㎡ 이상)' };
  const RH_AGE_LABEL = { N: '신축(2016년 이후)', Mid: '준신축(2006~2015년)', O: '구축(2005년 이전)' };
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 일반적인 매매 시세/땅값 기준 동네 순위 (숫자가 작을수록 먼저 표시)
  const DONG_TIER_RANK = {
    '한남동': 1, '청담동': 2, '압구정동': 3, '반포동': 4, '잠원동': 5,
    '서초동': 6, '역삼동': 7, '삼성동': 8, '논현동': 9, '도곡동': 10,
    '대치동': 11, '성수동1가': 12, '성수동2가': 13, '용산동': 14, '이태원동': 15,
    '방배동': 16, '개포동': 17, '여의도동': 18, '옥수동': 19, '금호동4가': 20,
    '자양동': 21, '광장동': 22, '행당동': 23, '평창동': 24, '성북동': 25,
    '소공동': 26, '명동': 27, '삼청동': 28, '가회동': 29, '계동': 30,
    '종로1가': 31, '종로2가': 32, '종로3가': 33, '명륜3가': 34, '청파동': 35,
    '청파로1가': 36, '공덕동': 37, '마포동': 38, '합정동': 39, '서교동': 40,
    '연남동': 41, '망원동': 42, '상수동': 43, '당인동': 44, '연희동': 45,
    '대현동': 46, '신촌동': 47, '창천동': 48, '북아현동': 49, '아현동': 50,
    '중림동': 51, '충정로2가': 52, '충정로3가': 53,
    '홍제동': 54, '홍은동': 55, '남가좌동': 56, '북가좌동': 57,
    // 은평구 (GTX-A·주거 시세 반영: 갈현동 > 신사동)
    '갈현동': 60, '불광동': 61, '역촌동': 62, '응암동': 63, '녹번동': 64,
    '대조동': 65, '구산동': 66, '신사동': 67, '진관동': 68
  };

  function parsePriceManwon(text) {
    const m = text.match(/매매\s*(?:(\d+)\s*억)?\s*([\d,]+)?/);
    if (!m) return 0;
    const uk = parseInt((m[1] || '0').replace(/,/g, ''), 10);
    const man = parseInt((m[2] || '0').replace(/,/g, ''), 10);
    return uk * 10000 + man;
  }

  function extractDong(text) {
    const stopWords = new Set([
      '전용', '공급', '계약', '매매', '전세', '월세', '단독', '다가구',
      '다세대', '연립', '빌라', '신축', '구축', '원룸', '투룸', '쓰리룸',
      '방', '욕실', '관리비', '융자', '입주'
    ]);

    const roadGaMatches = Array.from(
      text.matchAll(/(?:^|[\s,/(])([가-힣]{1,10}(?:로|길)\s*\d+가)(?=$|[\s,)/])/g)
    )
      .map(m => m[1].replace(/\s+/g, ''))
      .filter(d => !stopWords.has(d));
    if (roadGaMatches.length) return roadGaMatches[0];

    const placeMatches = Array.from(
      text.matchAll(/(?:^|[\s,/(])([가-힣]{1,10}(?:\d+가|동))(?=$|[\s,)/])/g)
    )
      .map(m => m[1])
      .filter(d => !stopWords.has(d));

    if (!placeMatches.length) return '-';

    const regionPlace = placeMatches.find(d => /^(?:[가-힣]{2,}동|[가-힣]{1,10}\d+가)$/.test(d));
    return regionPlace || placeMatches[0];
  }

  function extractYearBuilt(text) {
    const cleaned = text.replace(
      /(?:확인매물|매물확인|등록일|수정일|최초등록|광고일|집주인확인)\s*[:.]?\s*(?:19|20)\d{2}[./-](?:0?[1-9]|1[0-2])(?:[./-](?:0?[1-9]|[12]\d|3[01]))?/g,
      ' '
    );

    const withAgeYm = cleaned.match(/\b((?:19|20)\d{2})[./-](0?[1-9]|1[0-2])\b\s*\(\s*\d+\s*년차\s*\)/);
    if (withAgeYm) return withAgeYm[1].slice(2);

    const ymMatches = Array.from(
      cleaned.matchAll(/(?:^|[^\d./-])((?:19|20)\d{2})[./-](0?[1-9]|1[0-2])(?![./-]?\d)/g)
    );
    if (ymMatches.length) return ymMatches[0][1].slice(2);

    const yMatch = cleaned.match(/\b((?:19|20)\d{2})\s*년/);
    if (yMatch) return yMatch[1].slice(2);

    return '-';
  }

  function extractRoomsBath(text) {
    const t = String(text == null ? '' : text);
    // 방2화1 · 방2 욕1 · 방2개 욕실1개 · 방3,화1 · 방2·욕1 · 방3 화장실2 (한글 축약 포함)
    const pairMatch = t.match(/방\s*(\d+)\s*개?\s*[,·•\s\/]*\s*(?:욕실|화장실|욕|화)\s*(\d+)\s*개?/);
    if (pairMatch) return `${pairMatch[1]}/${pairMatch[2]}`;

    const slashNumMatch = t.match(/(?:방|룸)\s*(\d+)\s*\/\s*(\d+)/);
    if (slashNumMatch) return `${slashNumMatch[1]}/${slashNumMatch[2]}`;

    // 한글 부동산 축약(원룸·투룸·쓰리룸·포룸·N룸) — 같이 적힌 욕/화 숫자가 있으면 N/M
    const wordRooms = [[/쓰리룸/, '3'], [/투룸/, '2'], [/원룸/, '1'], [/포룸/, '4']];
    for (const [re, n] of wordRooms) {
      if (re.test(t)) {
        const bath = t.match(/(?:욕실|화장실|욕|화)\s*(\d+)\s*개?/);
        return bath ? `${n}/${bath[1]}` : `${n}/-`;
      }
    }
    const numRoomMatch = t.match(/([1-5])\s*룸/);
    if (numRoomMatch) {
      const bath = t.match(/(?:욕실|화장실|욕|화)\s*(\d+)\s*개?/);
      return bath ? `${numRoomMatch[1]}/${bath[1]}` : `${numRoomMatch[1]}/-`;
    }

    const roomOnlyMatch = t.match(/방\s*(\d+)\s*개?/);
    if (roomOnlyMatch) {
      const bath = t.match(/(?:욕실|화장실|욕|화)\s*(\d+)\s*개?/);
      return bath ? `${roomOnlyMatch[1]}/${bath[1]}` : `${roomOnlyMatch[1]}/-`;
    }

    return '-';
  }

  // 단순 반지하(B1/3층 등)는 제외하고, 공부상 반지하 / 사실상 1층·지상층 뉘앙스만 포착
  function detectVirtualFirstFloor(text) {
    const cues = [];

    const patterns = [
      /공부상\s*반지하/g,
      /등기상\s*반지하/g,
      /(?:건축물대장|대장)상\s*반지하/g,
      /반지하\s*\(\s*(?:공부상|등기상|대장상)\s*\)/g,
      /사실상\s*(?:지상|1층|일층)/g,
      /실\s*(?:지상|1층|일층)/g,
      /1층\s*(?:같은|처럼|수준|구조)/g,
      /계단\s*(?:몇\s*개|몇개|1~2개|한두\s*개|적음|조금)/g,
      /반층/g,
      /\b0\.5층\b/g
    ];

    patterns.forEach((re) => {
      const matches = text.match(re);
      if (matches) {
        matches.forEach((m) => {
          const norm = m.replace(/\s+/g, ' ').trim();
          if (!cues.includes(norm)) cues.push(norm);
        });
      }
    });

    if (!cues.length) {
      return { isVirtual1F: false, tag: '', cues: [] };
    }

    const hasOfficialSemiBasement = /(?:공부상|등기상|건축물대장|대장)상?\s*반지하|반지하\s*\(\s*(?:공부상|등기상|대장상)\s*\)/.test(text);
    const tag = hasOfficialSemiBasement ? '공부반지' : '실1층';

    return {
      isVirtual1F: true,
      tag,
      cues
    };
  }

  function findArticleNo(el) {
    if (!el) return null;
    const a = (el.matches && el.matches('a[href*="/articles/"]'))
      ? el
      : (el.querySelector ? el.querySelector('a[href*="/articles/"]') : null);
    if (a) {
      const m = (a.getAttribute('href') || '').match(/\/articles\/(\d+)/);
      if (m) return m[1];
    }
    const nodes = [el].concat(el.querySelectorAll ? Array.from(el.querySelectorAll('[data-nlog-params]')) : []);
    for (const n of nodes) {
      try {
        const j = JSON.parse(n.getAttribute('data-nlog-params') || '{}');
        if (j && j.content_id_origin === 'article_id' && /^\d+$/.test(String(j.content_id))) return String(j.content_id);
      } catch (e) { /* 무시 */ }
    }
    return null;
  }

  function collectListings() {
    const els = Array.from(document.querySelectorAll('li, a, div, article'));
    const rawCards = els.filter(el => {
      const t = (el.innerText || '').trim();
      return t.length > 15 && t.length < 600 && /매매\s*\d/.test(t) && /전용\s*\d+(?:\.\d+)?/.test(t);
    });

    const cards = rawCards.filter(el =>
      !rawCards.some(other => other !== el && el.contains(other))
    );

    const rows = [];
    cards.forEach((card, idx) => {
      const text = (card.innerText || '').replace(/\s+/g, ' ').trim();
      const priceManwon = parsePriceManwon(text);

      const areaMatch = text.match(/전용\s*(\d+(?:\.\d+)?)/);
      const sqm = areaMatch ? parseFloat(areaMatch[1]) : 0;
      const pyeong = sqm > 0 ? +(sqm / 3.305785).toFixed(1) : 0;

      const floorMatch = text.match(/([가-힣A-Za-z0-9-]+\/\d+층)/);
      const floor = floorMatch ? floorMatch[1] : '-';

      const dong = extractDong(text);
      const yearBuilt = extractYearBuilt(text);
      const roomsBath = extractRoomsBath(text);
      const virtual1F = detectVirtualFirstFloor(text);

      const perPyeong = (priceManwon > 0 && pyeong > 0)
        ? Math.round(priceManwon / pyeong)
        : 0;

      if (pyeong > 0 && perPyeong > 0 && priceManwon > 0) {
        rows.push({
          id: idx,
          dong,
          pyeong,
          perPyeong,
          priceManwon,
          floor,
          yearBuilt,
          roomsBath,
          isVirtual1F: virtual1F.isVirtual1F,
          virtual1FTag: virtual1F.tag,
          virtual1FCues: virtual1F.cues,
          sqm,
          articleNo: findArticleNo(card),
          text,
          el: card
        });
      }
    });

    return rows;
  }

  function findListScrollContainer() {
    const sampleCard = collectListings()[0]?.el;
    let cur = sampleCard ? sampleCard.parentElement : null;
    while (cur && cur !== document.body) {
      const style = getComputedStyle(cur);
      const canScroll = (style.overflowY === 'auto' || style.overflowY === 'scroll') && cur.scrollHeight > cur.clientHeight + 50;
      if (canScroll) return cur;
      cur = cur.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  async function autoScrollAndCollect(maxTarget = 250) {
    if (isScrolling) return;
    isScrolling = true;

    // 일반 매물 수집(현재 구)을 시작하면 자동 순회 누적 상태는 초기화되고, 진행 중이던 순회는 무효화된다
    auto25Session++;
    auto25Running = false;
    auto25Stop = false;
    auto25Mode = false;
    auto25Program = 'metro';
    auto25Map.clear();
    auto25Hidden.clear();
    auto25Progress = { idx: 0, name: '', total: 0, done: false, stopped: false, progressLabel: '' };
    auto25CurRatio = 0;
    auto25Resume = null;
    updateAuto25UI();

    const btn = document.getElementById('custom-villa-collector');
    const origText = btn ? btn.textContent : '매물 수집';
    const container = findListScrollContainer();

    let prevCount = 0;
    let noGrowthTries = 0;

    for (let step = 0; step < 80; step++) {
      const currentRows = collectListings();
      if (btn) btn.textContent = `수집중 (${currentRows.length}건)`;

      if (currentRows.length >= maxTarget) break;

      if (currentRows.length === prevCount) {
        noGrowthTries++;
      } else {
        noGrowthTries = 0;
        prevCount = currentRows.length;
      }

      if (noGrowthTries >= 4) break;

      container.scrollTop = container.scrollHeight;
      await new Promise(r => setTimeout(r, 700));
    }

    if (btn) btn.textContent = origText;
    isScrolling = false;

    const finalRows = collectListings();
    isMinimized = false;
    renderPanel(finalRows);

    // 매물 수집이 끝나면 미조회 매물이 있을 때만 공시가 순차조회를 자동 시작 (실행 중이면 ■ 중지 버튼으로 멈출 수 있음)
    if (!gongsiRunning && lastRows.some(r => r.articleNo && !gongsiSettled(r.articleNo))) {
      runAllGongsi();
    }
  }

  function formatManwon(val) {
    if (val >= 10000) {
      const uk = Math.floor(val / 10000);
      const rem = val % 10000;
      return rem > 0 ? `${uk}억 ${rem.toLocaleString()}` : `${uk}억`;
    }
    return val.toLocaleString();
  }

  function formatFloorCell(r) {
    const v = getVirtualInfo(r);
    const fl = escHtml(r.floor || '-');
    if (!v.isVirtual1F) return fl;
    return `${fl}<br><span class="v1f-badge">${escHtml(v.tag)}</span>`;
  }

  // ── 평수 셀: 전 모드·전 유형 통일 표기 — 윗줄 `건물 XX.X평` · 아랫줄 `대지 XX.X평` ──
  //  · 빌라류(A05·A06·A07·C02): 건물 = 전용면적(r.sqm · r.pyeong) · 대지 = spaceInfo.landSpace
  //  · 토지 기준 행(C03·D05·C04·F01): 건물 = 연면적(floorSpace → 없으면 supplySpace · 전유부 대지지분 보정 행은 통매매가 아니라 건물 -) · 대지 = 대지면적/대지지분(r.pyeong)
  //  · 실제 API 값(> 0)이 없으면 추측하지 않고 `건물 -` · `대지 -` · 정렬 기준 r.pyeong 은 그대로(빌라류 전용평수 · 토지 기준 행 대지평수)
  const SQM_PER_PYEONG = 3.305785;
  function fmtAreaSqm(v) {
    const n = Math.round(Number(v) * 10) / 10;
    return Number.isFinite(n) && n > 0 ? String(n) : '';
  }
  function areaInfoFor(r) {
    if (!r) return { isLand: false, bldSqm: 0, bldPyeong: null, landSqm: 0, landPyeong: null };
    const isLand = !!r.type1;
    let bldSqm = 0, landSqm = 0, bldPyeong = null, landPyeong = null;
    if (isLand) {
      if (!r.landShareNote) {
        const fs = Number(r.floorSqm) || 0;
        const ss = Number(r.supplySqm) || 0;
        bldSqm = fs > 0 ? fs : (ss > 0 ? ss : 0);
      }
      const p = Number(r.pyeong) || 0;
      if (p > 0) {
        landPyeong = p;
        landSqm = Number(r.landAreaSqm) || Number(r.landSqm) || 0;
      }
    } else {
      const sqm = Number(r.sqm) || 0;
      const p = Number(r.pyeong) || 0;
      if (p > 0) { bldPyeong = p; bldSqm = sqm; }
      else if (sqm > 0) { bldSqm = sqm; }
      const ls = Number(r.landSqm) || 0;
      if (ls > 0) { landSqm = ls; landPyeong = +(ls / SQM_PER_PYEONG).toFixed(1); }
    }
    if (bldPyeong == null && bldSqm > 0) bldPyeong = +(bldSqm / SQM_PER_PYEONG).toFixed(1);
    return { isLand: isLand, bldSqm: bldSqm, bldPyeong: bldPyeong, landSqm: landSqm, landPyeong: landPyeong };
  }
  function areaCellInfo(r) {
    const a = areaInfoFor(r);
    const bldTxt = a.bldPyeong != null ? `건물 ${a.bldPyeong.toFixed(1)}평` : '건물 -';
    const landTxt = a.landPyeong != null ? `대지 ${a.landPyeong.toFixed(1)}평` : '대지 -';
    const parts = [];
    if (a.bldPyeong != null) {
      const sq = fmtAreaSqm(a.bldSqm);
      parts.push(`건물${a.isLand ? ' 연면적' : ''} ${a.bldPyeong.toFixed(1)}평${sq ? ` (${sq}㎡)` : ''}`);
    }
    if (a.landPyeong != null) {
      const sq = fmtAreaSqm(a.landSqm);
      parts.push(`대지 ${a.landPyeong.toFixed(1)}평${sq ? ` (${sq}㎡)` : ''}`);
    }
    return {
      html: `<div class="area-main">${bldTxt}</div><div class="area-sub">${landTxt}</div>`,
      tip: parts.join(' · ')
    };
  }

  // 목록 카드 + 상세 중개사 설명을 합쳐 실1층/공부반지 판정 (상세 설명이 있으면 함께 반영)
  function getVirtualInfo(r) {
    const desc = r.articleNo ? detailDescCache.get(r.articleNo) : null;
    if (desc) {
      const merged = detectVirtualFirstFloor(`${r.text || ''} ${desc}`);
      if (merged.isVirtual1F) return merged;
      if (r.isVirtual1F) return { isVirtual1F: true, tag: r.virtual1FTag, cues: r.virtual1FCues || [] };
      return merged;
    }
    return { isVirtual1F: r.isVirtual1F, tag: r.virtual1FTag || '', cues: r.virtual1FCues || [] };
  }

  // ── 강조 배지 3종 통일 (2027-01-02 사용자: "행을 강조해줘. 보기좋게. / 일단 공시가가 130% 이하이면 강조. / 위치가 좋으면 강조." · "반지하 500 이하도 강조. 평당가." · "색은 통일." · "서울이랑 비슷한 급지만 경기도 인천도 통일" · "행 색깔 그건 빼자 / 걍 강조니까 괜찬ㄹ을듯") ──
  //  ① isGongsi130: 실조회 공시가 비율(gongsiRatio) 존재 + 130% 이하 → 공시가·비율 칸에 `130↓` 배지 + 같은 톤 비율 칩
  //  ② isPrimeArea: 2026 급지표 최상급/상급 지역(premiumGrade2026) → `동` 칸 배지(최상급/상급 · 숫자 없음) 유지
  //  ③ isSemi500: 반지하·지층 + 평당가 500만 원 이하 — 서울 전체 + 경기·인천 서울급 핵심 동 화이트리스트(GYEONGGI_CORE_DONGS 139곳 · INCHEON_CORE_DONGS 27곳 = 166곳 · isMetroCoreDong) 빌라류(A05·A06·A07·C02)만 → 평당가 칸에 `반지하 500↓` 배지
  //  · 행 전체 배경색·왼쪽 강조 바는 넣지 않는다 (일반 흰색/기본 hover 행 유지 · 2027-01-02 사용자 확정) — 각 칸의 배지·글씨 강조만, 색은 통일된 토스 블루 톤(배경 #eff6ff · 테두리 #3b82f6 · 글자 #1d4ed8 · 동 이름 #1e40af)
  //  · 조건이 2~3개 겹쳐도 배지는 각 칸에 모두 표시
  //  · 반지하·지층 판정: 층 표기 B1/N층·지하·지층·반지하(parseFloorSpec kind 'under') 또는 기존 저/N층 반지하 우선 규칙(kind 'band' low) ·
  //    설명 글에 지하 단서(hasUndergroundCue)가 있어도 해당 — 단 설명에 '반지하 아님 · 1층 · 지상' 같은 명시적 부정(hasExplicitNotUnder)이 있으면 지상층으로 본다
  const SEMI_500_MAX_PYEONG_PRICE = 500;
  const SEMI_500_TIP = '서울·경기·인천 핵심 동 빌라 반지하(지층·저층) + 평당가 500만 원 이하 강조 표시';
  const GONGSI_130_MAX_RATIO = 130;
  const GONGSI_130_TIP = '공시가 비율 130% 이하 강조 표시';
  const PRIME_AREA_TIP = '2026 급지표 최상급·상급 지역 강조 표시';

  // 반지하·지층 매물인가 — 빌라류(A05·A06·A07·C02)만 true (type1 / 토지 기준 행은 false)
  function isSemiBasementRow(r) {
    if (!r) return false;
    if (r.type1) return false;
    const rt = String(r.realEstateType || '').toUpperCase();
    if (TYPE3_TYPES.indexOf(rt) < 0) return false;
    const desc = (r.articleNo && typeof detailDescCache !== 'undefined') ? (detailDescCache.get(r.articleNo) || '') : '';
    const text = `${r.text || ''} ${r.featureDesc || ''} ${r.articleName || ''} ${desc}`;
    const spec = parseFloorSpec(r.floor || '');
    const underByFloor = spec.kind === 'under';
    const lowBand = spec.kind === 'band' && spec.band === 'low';
    if (underByFloor || lowBand) return !hasExplicitNotUnder(text);   // 명시적 부정('반지하 아님·1층·지상')이면 지상층으로 본다
    return hasUndergroundCue(text);
  }

  // 반지하 500↓ 강조 지역 — 서울 전체 + 경기·인천 서울급 핵심 동 화이트리스트(166곳)만. 지방(유형1·3)·경기·인천 비핵심 동은 false
  function isSemi500AreaPass(r) {
    const sido = sidoShort(r && r.sido || '');
    if (sido === '서울') return true;
    if (sido === '경기' || sido === '인천') return isMetroCoreDong(r);
    return false;
  }

  // 반지하·지층 + 평당가 500만 원 이하 강조 대상인가 (서울·경기·인천 핵심 동 빌라류만)
  function isSemi500Row(r) {
    if (!r) return false;
    if (!isSemi500AreaPass(r)) return false;
    if (!isSemiBasementRow(r)) return false;
    const pp = Number(r.perPyeong);
    if (!Number.isFinite(pp) || pp <= 0) return false;
    return pp <= SEMI_500_MAX_PYEONG_PRICE;
  }

  // 공시가 비율(호가 ÷ 공시가 × 100) — 저장된 gongsiRatio 또는 실조회 캐시(gongsiCache done)에서. 없으면 0
  function gongsiRatioOf(r) {
    if (!r) return 0;
    const direct = Number(r.gongsiRatio);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const g = r.articleNo ? gongsiCache.get(r.articleNo) : null;
    if (!g || g.status !== 'done' || !(g.price > 0)) return 0;
    const ratio = Number(r.priceManwon) / Number(g.price) * 100;
    return Number.isFinite(ratio) && ratio > 0 ? ratio : 0;
  }

  // 강조 ① 실조회 공시가 비율이 존재하고 130% 이하인가
  function isGongsi130(r) {
    const ratio = gongsiRatioOf(r);
    return ratio > 0 && ratio <= GONGSI_130_MAX_RATIO;
  }

  // 강조 ② 2026 급지표 최상급/상급 지역(위치가 좋은 동)인가
  function isPrimeArea(r) {
    return !!premiumGrade2026(r);
  }

  // 강조 ON/OFF — 세 조건 중 하나라도 해당하면 true (행 배경은 칠하지 않고 칸별 배지만)
  function isHighlightRow(r) {
    return isGongsi130(r) || isPrimeArea(r) || isSemi500Row(r);
  }

  // 행 툴팁 문구 — 강조 사유 + 실1층 단서 + 클릭 안내
  function highlightTitleBits(r) {
    const v = getVirtualInfo(r);
    const bits = [];
    if (v.isVirtual1F && v.cues.length) bits.push(v.cues.join(', '));
    if (isGongsi130(r)) bits.push(GONGSI_130_TIP);
    if (isPrimeArea(r)) bits.push(PRIME_AREA_TIP);
    if (isSemi500Row(r)) bits.push(SEMI_500_TIP);
    if (r.articleNo) bits.push('클릭하면 새 탭에서 매물 상세가 열립니다');
    return bits;
  }

  // 행 툴팁을 현재 데이터 기준으로 다시 맞춘다 (공시가 조회 완료·태그 갱신 때 호출 — 행 배경 강조 없음)
  function refreshRowTip(tr, r) {
    if (!tr || !r) return;
    const bits = highlightTitleBits(r);
    if (bits.length) tr.title = bits.join(' · ');
    else tr.removeAttribute('title');
  }

  function formatGongsiManwon(val) {
    if (val >= 10000) {
      const uk = Math.floor(val / 10000);
      const rem = val % 10000;
      return rem > 0 ? `${uk}억 ${rem.toLocaleString()}만` : `${uk}억`;
    }
    return `${val.toLocaleString()}만`;
  }

  function ratioValue(priceManwon, gongsiManwon) {
    if (!gongsiManwon) return 0;
    return priceManwon / gongsiManwon * 100;
  }

  function ratioTextOf(priceManwon, gongsiManwon) {
    const ratio = ratioValue(priceManwon, gongsiManwon);
    if (!ratio) return '-';
    const rounded = Math.round(ratio * 10) / 10;
    return (rounded % 1 === 0) ? `${Math.round(rounded)}%` : `${rounded.toFixed(1)}%`;
  }

  function ratioClassOf(priceManwon, gongsiManwon) {
    const ratio = ratioValue(priceManwon, gongsiManwon);
    if (ratio <= 100) return 'gs-ratio-low';
    if (ratio <= 110) return 'gs-ratio-mid';
    return 'gs-ratio-high';
  }

  function gongsiCellHtml(r) {
    // 서울 갭 1억↓(r.gapMode)도 서울 25개구 자동과 똑같이 실조회 공시가·비율을 그대로 보여 준다 — 130% 이하는 130↓ 배지, 공시가 없음은 '공시가 없음'
    if (r && r.type1) return `<span class="gs-none" title="단독·다가구·전원주택·상가주택·재개발은 호별 공시가가 제공되지 않습니다">-</span>`;
    if (!r.articleNo) {
      return `<span class="gs-none" title="매물번호를 찾지 못했습니다. 목록에서 '매물목록 펼치기' 후 다시 수집해 주세요.">―</span>`;
    }
    const g = gongsiCache.get(r.articleNo);
    if (!g) {
      return `<button type="button" class="gs-btn" title="이 매물의 공시가 조회 (호가 대비 비율 포함)">조회</button>`;
    }
    if (g.status === 'loading') return `<span class="gs-wait">조회중…</span>`;
    if (g.status === 'error') {
      return `<button type="button" class="gs-btn gs-btn-err" title="${escHtml((g.error || '조회 실패') + ' · 다시 조회')}">재시도</button>`;
    }
    if (g.status === 'none') {
      // 공시가 없음은 그대로 두고, 같은 건물·전용면적 과거 매매 실거래가 있으면 2번째 줄에 참고로만 표시 (공시가 아님)
      return `<span class="gs-none" title="${escHtml(g.reason || '공시가 정보 없음')}">공시가 없음</span>${pastDealCellHtml(r, g)}`;
    }
    const amount = `${g.prefix || ''}${formatGongsiManwon(g.price)}`;
    const ratioNum = ratioValue(r.priceManwon, g.price);
    const ratio = ratioTextOf(r.priceManwon, g.price);
    const is130 = ratioNum > 0 && ratioNum <= GONGSI_130_MAX_RATIO;
    const cls = is130 ? 'gs-ratio-130' : ratioClassOf(r.priceManwon, g.price);
    const badge130 = is130 ? `<span class="gs-130-badge" title="${escHtml(GONGSI_130_TIP)}">130↓</span>` : '';
    return `<div class="gs-amount">${escHtml(amount)}</div><div class="gs-ratio ${cls}" title="${escHtml(g.basis || '')}">${ratio}</div>${badge130}`;
  }

  // ── 공시가 없음 빌라: 같은 건물·같은 전용면적 과거 매매 실거래 참고 표시 (2027-01-02) ──
  //  · 공시가 실조회 결과가 '없음'(공시가 미제공·0원)이고 빌라류(A05·A06·A07·C02)이면서 complexNumber·pyeongTypeNumber 가 있을 때만
  //    GET /front-api/v1/complex/villa/realPricePage?complexNumber=..&pyeongTypeNumber=..&size=5&tradeType=A1&page=0 를 호출한다(비로그인 200 · 실측 work_tmp/past_transactions_probe.md)
  //  · 공시가가 이미 있는 매물은 추가 요청 0회 · complexNumber:pyeongTypeNumber 단위 메모리 캐시(pastDealCache)로 같은 건물·평형 중복 호출 방지
  //  · 해제(isCanceled) 제외 · dealPrice > 0 · 전용면적 ±2㎡ 이내 · 최신순 → 대표 1건 + 최근 최대 3건 툴팁
  //  · 표시는 '공시가 · 비율' 칸의 2번째 줄(과거 1.65억 ('22·3층)) — 1번째 줄 '공시가 없음' 유지 · isGongsi130()·applyAuto25Filter() 판정에는 절대 반영하지 않는다(순수 참고용)
  const PAST_DEAL_AREA_TOL_SQM = 2;            // 전용면적 매칭 허용 오차 (±2㎡)
  const PAST_DEAL_TOOLTIP_MAX = 3;             // 툴팁에 남기는 최근 실거래 최대 건수
  const PAST_DEAL_TIP_HEAD = '같은 건물·면적 과거 매매 실거래 참고 (공시가 아님)';
  const PAST_DEAL_TYPES = ['A05', 'A06', 'A07', 'C02'];   // 빌라류만 (type1·토지 기준 행 제외)

  function pastDealCacheKey(complexNumber, pyeongTypeNumber) {
    return `${complexNumber}:${pyeongTypeNumber}`;
  }

  // 과거 실거래 대상 행인가 — 빌라류(A05·A06·A07·C02)만 (토지 기준 type1 행은 제외)
  function isVillaPastDealRow(r) {
    if (!r || r.type1) return false;
    const rt = String(r.realEstateType || '').toUpperCase();
    return PAST_DEAL_TYPES.indexOf(rt) >= 0;
  }

  // 매물 전용면적(㎡) — exclusiveSqm 우선, 없으면 sqm(카드 전용면적). 없으면 0 → 면적 필터 없이 전체 중 최신
  function pastDealAreaSqmOfRow(r) {
    if (!r) return 0;
    const ex = Number(r.exclusiveSqm);
    if (Number.isFinite(ex) && ex > 0) return ex;
    const sq = Number(r.sqm);
    return (Number.isFinite(sq) && sq > 0) ? sq : 0;
  }

  // 과거 매매 실거래 목록 정리 — 해제(isCanceled) 제외 · dealPrice > 0 · 최신순(tradeDate 내림차순 · 같은 날은 sequence 내림차순)
  function normalizePastRealPriceList(list) {
    const arr = Array.isArray(list) ? list : [];
    const out = [];
    arr.forEach(d => {
      if (!d || d.isCanceled === true) return;
      const price = Number(d.dealPrice) || 0;
      if (!(price > 0)) return;
      const date = String(d.tradeDate || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}/.test(date)) return;
      const fl = (d.floor === null || d.floor === undefined || d.floor === '') ? null : Number(d.floor);
      out.push({
        tradeDate: date.slice(0, 10),
        exclusiveSpace: Number(d.exclusiveSpace) || 0,
        floor: (fl === null || !Number.isFinite(fl)) ? null : fl,
        dealPrice: price,
        tradeCategory: d.tradeCategory ? String(d.tradeCategory) : '',
        sequence: Number(d.sequence) || 0
      });
    });
    out.sort((a, b) => (a.tradeDate < b.tradeDate ? 1 : a.tradeDate > b.tradeDate ? -1 : (b.sequence - a.sequence)));
    return out;
  }

  // 전용면적 ±2㎡ 이내 매칭 — 매물 전용면적 정보가 없을 때만(0) 전체 중 최신
  function pickPastDealsForArea(list, areaSqm) {
    const arr = Array.isArray(list) ? list : [];
    const a = Number(areaSqm) || 0;
    if (!(a > 0)) return arr.slice();
    return arr.filter(d => Math.abs((Number(d.exclusiveSpace) || 0) - a) <= PAST_DEAL_AREA_TOL_SQM + 1e-9);
  }

  // 매물에 맞는 과거 실거래 요약 — 대표 1건(최신) + 최근 최대 3건(툴팁) · 없으면 null
  function matchPastDealForRow(list, row) {
    const matched = pickPastDealsForArea(list, pastDealAreaSqmOfRow(row));
    if (!matched.length) return null;
    return {
      rep: matched[0],
      recent: matched.slice(0, PAST_DEAL_TOOLTIP_MAX),
      matchedCount: matched.length
    };
  }

  // 금액(원) → '1.65억' / '1억' / '9,900만'
  function formatPastDealPrice(dealPriceWon) {
    const won = Number(dealPriceWon) || 0;
    if (!(won > 0)) return '-';
    if (won >= 100000000) {
      const eok = Math.round(won / 1000000) / 100;
      return `${eok.toFixed(2).replace(/\.?0+$/, '')}억`;
    }
    return `${Math.round(won / 10000).toLocaleString('ko-KR')}만`;
  }

  // 계약연도 2자리 — '2022-05-03' → "'22"
  function formatPastDealYear(tradeDate) {
    const s = String(tradeDate || '');
    return /^\d{4}/.test(s) ? `'${s.slice(2, 4)}` : '';
  }

  // 층 표기 — 3 → '3층' · 0 → '지하' · -1 → 'B1층' · 없음 → ''
  function pastDealFloorText(floor) {
    if (floor === null || floor === undefined || floor === '') return '';
    const f = Number(floor);
    if (!Number.isFinite(f)) return '';
    if (f > 0) return `${f}층`;
    if (f < 0) return `B${Math.abs(f)}층`;
    return '지하';
  }

  function pastDealTooltipLine(d) {
    if (!d) return '';
    const bits = [String(d.tradeDate || ''), `${(Number(d.exclusiveSpace) || 0).toFixed(2)}㎡`];
    const fl = pastDealFloorText(d.floor);
    if (fl) bits.push(fl);
    bits.push(formatPastDealPrice(d.dealPrice));
    let line = bits.join(' · ');
    if (d.tradeCategory) line += ` (${d.tradeCategory})`;
    return line;
  }

  function pastDealTooltipText(summary) {
    const recent = (summary && Array.isArray(summary.recent)) ? summary.recent : [];
    if (!recent.length) return '';
    return [PAST_DEAL_TIP_HEAD].concat(recent.slice(0, PAST_DEAL_TOOLTIP_MAX).map(pastDealTooltipLine)).join('\n');
  }

  // '공시가 · 비율' 칸 2번째 줄 — 과거 1.65억 ('22·3층) · 회색 서브 텍스트 · 툴팁에 최근 3건
  function pastDealCellHtml(r, g) {
    const summary = g && g.pastDeal;
    const rep = summary && summary.rep;
    if (!rep) return '';
    const year = formatPastDealYear(rep.tradeDate);
    const fl = pastDealFloorText(rep.floor);
    const metaBits = [year, fl].filter(Boolean).join('·');
    const meta = metaBits ? `(${metaBits})` : '';
    const tip = pastDealTooltipText(summary) || PAST_DEAL_TIP_HEAD;
    return `<div class="gs-past" title="${escHtml(tip)}"><span class="gs-past-main">과거 ${escHtml(formatPastDealPrice(rep.dealPrice))}</span>${meta ? ` <span class="gs-past-meta">${escHtml(meta)}</span>` : ''}</div>`;
  }

  // 상세 HTML(dehydrated React Query state)에서 단지·평형 키 추출 — key·communalComplexInfo 의 complexNumber·pyeongTypeNumber
  //  · 이스케이프된 큰따옴표(\") · 일반 큰따옴표 모두 허용 · key 처럼 complexNumber 바로 뒤에 pyeongTypeNumber 가 오면 그 쌍을 먼저 읽는다
  function extractComplexKeyFromDetailHtml(html) {
    const s = String(html == null ? '' : html);
    const out = { complexNumber: 0, pyeongTypeNumber: 0 };
    let m = s.match(/\\*"complexNumber\\*"\s*:\s*(\d+)\s*,\s*\\*"pyeongTypeNumber\\*"\s*:\s*(\d+)/);
    if (m) {
      out.complexNumber = parseInt(m[1], 10) || 0;
      out.pyeongTypeNumber = parseInt(m[2], 10) || 0;
    }
    if (!out.pyeongTypeNumber) {
      m = s.match(/\\*"pyeongTypeNumber\\*"\s*:\s*(\d+)/);
      if (m) out.pyeongTypeNumber = parseInt(m[1], 10) || 0;
    }
    if (!out.complexNumber) {
      m = s.match(/\\*"complexNumber\\*"\s*:\s*(\d+)/);
      if (m) out.complexNumber = parseInt(m[1], 10) || 0;
    }
    return out;
  }

  function captureDetailMeta(articleNo, html) {
    if (!articleNo) return;
    detailMetaCache.set(articleNo, extractComplexKeyFromDetailHtml(html));
  }

  // complexNumber:pyeongTypeNumber 단위 캐시(pastDealCache) — 같은 건물·평형은 한 번만 요청
  async function fetchPastDealEntry(complexNumber, pyeongTypeNumber) {
    const key = pastDealCacheKey(complexNumber, pyeongTypeNumber);
    if (pastDealCache.has(key)) return pastDealCache.get(key);
    let entry;
    try {
      const j = await fetchJsonApi(`/front-api/v1/complex/villa/realPricePage?complexNumber=${complexNumber}&pyeongTypeNumber=${pyeongTypeNumber}&size=5&tradeType=A1&page=0`);
      const raw = (j && j.result && Array.isArray(j.result.realPriceList)) ? j.result.realPriceList : [];
      entry = { status: 'done', list: normalizePastRealPriceList(raw), totalCount: Number(j && j.result && j.result.totalCount) || 0 };
    } catch (e) {
      entry = { status: 'error', list: [], error: (e && e.message) ? e.message : '조회 실패' };
    }
    pastDealCache.set(key, entry);
    return entry;
  }

  // 공시가 '없음' 빌라류 행에만 같은 건물·전용면적 과거 매매 실거래 요약을 result.pastDeal 로 붙인다 (공시가가 있으면 호출 전에 걸러 추가 요청 0회)
  //  · 순수 참고용 — result.status 는 'none' 그대로라 isGongsi130()·applyAuto25Filter() 판정은 바뀌지 않는다
  async function attachPastDealForNoneRow(row, result, complexNumber, pyeongTypeNumber) {
    if (!result || result.status !== 'none') return;
    if (!isVillaPastDealRow(row) || !complexNumber || !pyeongTypeNumber) return;
    try {
      const pastEntry = await fetchPastDealEntry(complexNumber, pyeongTypeNumber);
      if (pastEntry && pastEntry.status === 'done') {
        const pastSummary = matchPastDealForRow(pastEntry.list, row);
        if (pastSummary) result.pastDeal = pastSummary;
      }
    } catch (e) { /* 과거 실거래는 참고용 — 실패해도 공시가 없음 표시는 그대로 둔다 */ }
  }

  // ── 실거래 추정가 ────────────────────────────────────────
  function rhMonthsText(months) {
    if (!Array.isArray(months) || !months.length) return '';
    const a = String(months[0]), b = String(months[months.length - 1]);
    if (a.length < 6 || b.length < 6) return '';
    if (a.slice(0, 4) === b.slice(0, 4)) return `${a.slice(0, 4)}.${a.slice(4, 6)}~${b.slice(4, 6)}`;
    return `${a.slice(0, 4)}.${a.slice(4, 6)}~${b.slice(0, 4)}.${b.slice(4, 6)}`;
  }

  function rhAreaBand(sqm) {
    const a = Number(sqm) || 0;
    if (!(a > 0)) return '';
    if (a < 30) return 'S';
    if (a < 50) return 'M';
    return 'L';
  }

  function rhAgeBand(yearBuilt) {
    const s = String(yearBuilt == null ? '' : yearBuilt).trim();
    if (!/^\d{2}$/.test(s)) return '';
    const yy = parseInt(s, 10);
    const nowYY = new Date().getFullYear() % 100;
    const year = yy <= nowYY ? 2000 + yy : 1900 + yy;
    if (year >= 2016) return 'N';
    if (year >= 2006) return 'Mid';
    return 'O';
  }

  // 네이버 원문 시도 정규화 — '전남광주통합특별시'·'서울특별시'·'충청북도' 같은 원문 표기를 짧은 시도명으로 맞춘다
  //  · '전남광주통합특별시' → '광주' (sh_estimate·핵심지 CORE_DONGS_BY_GU 는 광주/전남 분리, rh_estimate 는 아래 rhSidoNorm 이 '전남광주'로 합침)
  function sidoShort(sido) {
    const s = String(sido == null ? '' : sido).trim();
    if (!s) return '';
    const map = {
      '서울특별시': '서울', '부산광역시': '부산', '대구광역시': '대구', '인천광역시': '인천',
      '광주광역시': '광주', '대전광역시': '대전', '울산광역시': '울산', '세종특별자치시': '세종',
      '경기도': '경기', '강원특별자치도': '강원', '강원도': '강원', '충청북도': '충북', '충청남도': '충남',
      '전북특별자치도': '전북', '전라북도': '전북', '전남광주통합특별시': '광주',
      '전라남도': '전남', '경상북도': '경북', '경상남도': '경남', '제주특별자치도': '제주'
    };
    return map[s] || s;
  }

  // rh_estimate.json 시도 키: 광주·전남은 통합특별시 키 '전남광주' 하나만 있다
  function rhSidoNorm(sido) {
    const s = sidoShort(sido);
    if (!s) return '';
    if (s === '광주' || s === '전남' || s === '전남광주') return '전남광주';
    return s;
  }

  function rhDongIndex() {
    if (rhDongMap) return rhDongMap;
    rhDongMap = new Map();
    if (rhData && rhData.data) {
      Object.keys(rhData.data).forEach(k => {
        // 지방 3단 키(시도|구군|동)는 동 이름만으로 구를 역추정하는 이 인덱스에서 뺀다(수도권 2단 키 구군|동만 사용)
        if (k.split('|').length !== 2) return;
        const i = k.indexOf('|');
        if (i < 0) return;
        const gu = k.slice(0, i), dong = k.slice(i + 1);
        if (!rhDongMap.has(dong)) rhDongMap.set(dong, []);
        rhDongMap.get(dong).push(gu);
      });
    }
    return rhDongMap;
  }

  // 행의 구 이름: 자동 순회 행은 guName 그대로, 단일 구 수집 행은 동 이름으로 구를 역추정
  function rhGuForRow(r) {
    if (r.guName) return r.guName;
    const dong = r.dongShort || r.dong || '';
    if (!dong || dong === '-') return null;
    const cands = rhDongIndex().get(dong) || [];
    if (cands.length === 1) return cands[0];
    if (cands.length > 1) {
      const pageText = (document.body && document.body.innerText) ? document.body.innerText : '';
      const hit = cands.filter(gu => gu && pageText.indexOf(gu) >= 0);
      if (hit.length === 1) return hit[0];
    }
    return null;
  }

  // 같은 시군구(시도|구군) 연립·다세대 평당가(all.med) 중간값 — 1년·5년 실거래가 모두 0건이거나 표본이 3건 미만이라
  //  기준값이 없는 ⭐ 핵심지 동의 폴백 벤치마크(유형3 지방 전용). 읍·면·리(조치원읍·○○리 등)는 뺀 동·가 동들만 모아 동별 all.med 의 중간값을 쓴다.
  //  · 지방 3단 키(시도|구군|동) · 수도권 2단 키(구군|동) 모두 같은 방식. rhData 가 바뀌면 캐시를 새로 만든다.
  let rhGuBenchData = null;
  let rhGuBenchCache = null;
  function rhGuBench(r, guArg) {
    if (!rhData || !rhData.data) return null;
    const sido = rhSidoNorm((r && r.sido) || '');
    const gu = String(guArg || (r && r.guName) || '').trim();
    if (!sido || !gu) return null;
    const local = !METRO_SIDO.has(sido);
    const pk = local ? (sido + '|' + gu) : gu;
    if (rhGuBenchData !== rhData) { rhGuBenchData = rhData; rhGuBenchCache = {}; }
    if (Object.prototype.hasOwnProperty.call(rhGuBenchCache, pk)) return rhGuBenchCache[pk];
    const prefix = pk + '|';
    const vals = [];
    let trades = 0;
    const all = rhData.data;
    for (const k in all) {
      if (k.indexOf(prefix) !== 0) continue;
      const dongName = k.slice(prefix.length);
      if (isEupMyeonRiName(dongName)) continue;
      const rec = all[k];
      const med = rec && rec.all ? Number(rec.all.med) : 0;
      if (!(med > 0)) continue;
      vals.push(med);
      trades += Number(rec.all.n) || 0;
    }
    let bench = null;
    if (vals.length) {
      vals.sort((a, b) => a - b);
      const mid = Math.floor(vals.length / 2);
      const med = (vals.length % 2) ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
      bench = { med: Math.round(med), bucket: 'gu', n: vals.length, dongs: vals.length, allMed: Math.round(med), allN: trades, fallback: 'gu' };
    }
    rhGuBenchCache[pk] = bench;
    return bench;
  }

  // ── 무딱지 + 층 3단 분리(B 반지하 / 1F 1층 / G 2층+) ───────────────────
  //  · rh_estimate.json 은 재개발·모아타운 구역(지번 본번 일치) 거래를 뺀 '무딱지' 기준으로 집계되고,
  //    각 버킷에 층별 키(band|age|B/1F/G · band|B/1F/G)가 함께 들어 있다.
  //  · 반지하·1층 전용 버킷이 없으면 2층+ 기준값 × (1 − floorAdj)(구 → 시도 → 전국 기본값)로 보정한다.
  const RH_FLOOR_LABEL = { B: '반지하', '1F': '1층', G: '2층+' };
  const RH_FLOOR_ADJ_DEFAULT = { B: 0.28, '1F': 0.22 };   // floorAdj 데이터가 없는 구버전·합성 데이터용 전국 기본값

  function rhIsMetroSido(sido) {
    if (typeof METRO_SIDO !== 'undefined' && METRO_SIDO && typeof METRO_SIDO.has === 'function') return METRO_SIDO.has(sido);
    return sido === '서울' || sido === '인천' || sido === '경기';
  }

  // 매물 층 분류 — isSemiBasementRow(반지하·지층·저/N층 반지하 우선 · '반지하 아님' 제외) → B
  //  · 1층(층 표기 '1/N층' 또는 설명 '실1층'·'사실상 1층') → 1F · 그 외(2층 이상·층 미상) → G
  function rhFloorClass(r) {
    if (!r) return 'G';
    if (typeof isSemiBasementRow === 'function') {
      try { if (isSemiBasementRow(r)) return 'B'; } catch (e) { /* 슬라이스 테스트 환경 — 아래 간이 판정 */ }
    } else {
      // isSemiBasementRow 를 함께 싣지 않은 테스트 슬라이스용 간이 판정(같은 규칙)
      const rt = String(r.realEstateType || '').toUpperCase();
      const villa = (rt === 'A05' || rt === 'A06' || rt === 'A07' || rt === 'C02') && !r.type1;
      if (villa) {
        const f0 = String(r.floor || '').replace(/\s+/g, '');
        const txt0 = `${r.text || ''} ${r.featureDesc || ''} ${r.articleName || ''}`;
        const NEG = '(?:반\\s*지\\s*하|공부\\s*반\\s*지|지\\s*하\\s*층|지\\s*층|지\\s*하)\\s*(?:은|는|이|가|도)?\\s*(?:아님|아닙니다|아니|아니라|아니다|아닌|없음|없다|제외|빼고|[xX×])';
        const neg = new RegExp(NEG).test(txt0);
        const underFloor = /^(?:B|b|지하|지층|지|반지하|비|－|-|−)/.test(f0) || /^(?:저|저층|하층|아래층)(?:\/|$)/.test(f0);
        const underCue = /반\s*지\s*하|공부\s*반\s*지|지\s*하\s*층|지\s*층|(?:^|[^가-힣A-Za-z])B\s*1\s*(?:층|\/|호)/i.test(txt0);
        if ((underFloor || underCue) && !neg) return 'B';
      }
    }
    let spec = null;
    if (typeof parseFloorSpec === 'function') {
      try { spec = parseFloorSpec(r.floor || ''); } catch (e) { spec = null; }
    }
    const f1 = String(r.floor || '').replace(/\s+/g, '');
    const ground1 = spec ? (spec.kind === 'ground' && spec.num === 1) : /^1(?:\/|층|$)/.test(f1);
    if (ground1) return '1F';
    const text = `${r.text || ''} ${r.featureDesc || ''} ${r.articleName || ''}`;
    if (/(?:^|[^0-9가-힣A-Za-z])실\s*1\s*층/.test(text) || /사실상\s*(?:1\s*층|일\s*층|지상)/.test(text)) return '1F';
    return 'G';
  }

  // 할인율 보정 계수 조회 — 구(수도권 구군 / 지방 시도|구군) → 시도 → 전국 기본값
  function rhFloorAdjFor(sido, gu, fc) {
    if (fc !== 'B' && fc !== '1F') return null;
    const fa = (rhData && rhData.floorAdj) ? rhData.floorAdj : null;
    const guKey = rhIsMetroSido(sido) ? gu : (sido + '|' + gu);
    if (fa) {
      const g = fa.byGu && fa.byGu[guKey];
      if (g && typeof g[fc] === 'number' && isFinite(g[fc])) return { rate: g[fc], source: 'gu', label: gu, pairs: (fc === 'B' ? g.pairsB : g.pairs1F) || 0 };
      const s = fa.bySido && fa.bySido[sido];
      if (s && typeof s[fc] === 'number' && isFinite(s[fc])) return { rate: s[fc], source: 'sido', label: sido, pairs: (fc === 'B' ? s.pairsB : s.pairs1F) || 0 };
      const d = fa.default || RH_FLOOR_ADJ_DEFAULT;
      if (typeof d[fc] === 'number' && isFinite(d[fc])) return { rate: d[fc], source: 'default', label: '전국 기본', pairs: 0 };
    }
    return { rate: RH_FLOOR_ADJ_DEFAULT[fc], source: 'default', label: '전국 기본', pairs: 0 };
  }

  // 2층+ 기준 버킷에 (1 − floorAdj)를 곱한 새 버킷 — n·구간(p25~p75)도 같은 비율로 스케일
  function rhScaleBucketFloorAdj(baseBucket, fc, sido, gu) {
    const adj = rhFloorAdjFor(sido, gu, fc);
    if (!adj) return null;
    const rate = Math.max(0, Math.min(0.6, Number(adj.rate) || 0));
    const mul = 1 - rate;
    const med = Number(baseBucket.med) || 0;
    const p25 = baseBucket.p25 != null ? Number(baseBucket.p25) : med;
    const p75 = baseBucket.p75 != null ? Number(baseBucket.p75) : med;
    return {
      bucket: Object.assign({}, baseBucket, { med: Math.round(med * mul), p25: Math.round(p25 * mul), p75: Math.round(p75 * mul) }),
      floorAdjApplied: Object.assign({ floor: fc }, adj),
      floorAdjRate: rate,
      floorAdjBaseMed: Math.round(med)
    };
  }

  // 실거래 추정 기준 버킷: 동네 × 면적대 × 연식대(표본 n≥3) → 면적대 → 동네 전체 순.
  //  · 5년 보충(y5:true) 동은 반환값에 y5:true · win:'5y' 를 붙여 툴팁에 '5년 실거래 기준' 을 적는다.
  //  · 지방 ⭐ 핵심지 동이 1년·5년 모두 기준값이 없으면(0건 · 표본 3건 미만) 같은 시군구 동 중간값(rhGuBench · fallback:'gu')으로 폴백한다.
  //  · 수도권 3개 버튼(서울·경기·인천) 동도 1년·5년 모두 기준값이 없으면 같은 시군구 동 중간값(rhGuBench · fallback:'gu')으로 폴백한다.
  //  · 지방 비핵심 동은 기존과 동일(폴백 없음).
  function rhEstimateFor(r) {
    if (!rhData || !rhData.data) return null;
    let dong = r.dongShort || r.dong || '';
    if (!dong || dong === '-') return null;
    const coreDong = coreDongOfRow(r);
    if (coreDong && coreDong.indexOf(' ') >= 0 && dong === coreDong.split(' ').pop()) dong = coreDong;   // '북수리' → '배방읍 북수리' (실거래 3단 키)
    const sidoArg = arguments.length > 1 ? arguments[1] : '';
    const sido = rhSidoNorm(sidoArg || r.sido || '');
    let gu, key;
    if (sido) {
      gu = r.guName || rhGuForRow(r);
      if (!gu) return null;
      key = (sido === '서울' || sido === '인천' || sido === '경기') ? (gu + '|' + dong) : (sido + '|' + gu + '|' + dong);
    } else {
      gu = rhGuForRow(r);
      if (!gu) return null;
      key = gu + '|' + dong;
    }
    const rec = rhData.data[key];
    const localCore = !!sido && !METRO_SIDO.has(sido) && !!coreDong;
    const metroRow = !!sido && METRO_SIDO.has(sido);   // 수도권 3개 버튼: 5년도 0건(또는 표본 3건 미만)인 동도 구 중간값 폴백
    const fc = rhFloorClass(r);
    const floorMeta = { floorClass: fc, floorLabel: RH_FLOOR_LABEL[fc] };
    const y5Meta = rec && rec.y5 ? { y5: true, win: '5y' } : {};
    const zoneMeta = rec && rec.zoneFallback ? { zoneFallback: true } : {};

    function withFloorAdj(base, baseBucket) {
      const scaled = rhScaleBucketFloorAdj(baseBucket, fc, sido, gu);
      if (!scaled) return Object.assign(base, floorMeta, y5Meta, zoneMeta);
      return Object.assign(base, floorMeta, y5Meta, zoneMeta, scaled, { floorKey: base.floorKey || 'legacy' });
    }

    if (!rec) {
      if (localCore || metroRow) {
        const gb = rhGuBench(r, gu);
        if (gb) {
          const out = { bucket: gb, dong, gu, kind: 'gu', band: '', age: '', fallback: 'gu', floorKey: 'gu' };
          return fc === 'G' ? Object.assign(out, floorMeta) : withFloorAdj(out, gb);
        }
      }
      return null;
    }
    const band = rhAreaBand(r.sqm);
    const age = rhAgeBand(r.yearBuilt);

    function legacyPick() {
      const tries = [];
      if (band && age) tries.push({ key: band + '|' + age, kind: 'precise', band, age });
      if (band) tries.push({ key: band, kind: 'area', band, age: '' });
      tries.push({ key: 'all', kind: 'all', band: '', age: '' });
      for (const t of tries) {
        const b = rec[t.key];
        if (b && b.n >= 3 && b.med > 0) return Object.assign({ bucket: b, dong, gu }, t);
      }
      return null;
    }
    function pickG() {
      const tries = [];
      if (band && age) tries.push({ key: band + '|' + age + '|G', kind: 'floor', band, age, floorKey: 'age' });
      if (band) tries.push({ key: band + '|G', kind: 'floorArea', band, age: '', floorKey: 'area' });
      for (const t of tries) {
        const b = rec[t.key];
        if (b && b.n >= 3 && b.med > 0) return Object.assign({ bucket: b, dong, gu, floorBucket: true }, t);
      }
      const lg = legacyPick();
      return lg ? Object.assign(lg, { floorKey: 'legacy' }) : null;
    }
    function pickFloorDirect(fcx) {
      const tries = [];
      if (band && age) tries.push({ key: band + '|' + age + '|' + fcx, kind: 'floor', band, age, floorKey: 'age' });
      if (band) tries.push({ key: band + '|' + fcx, kind: 'floorArea', band, age: '', floorKey: 'area' });
      for (const t of tries) {
        const b = rec[t.key];
        if (b && b.n >= 3 && b.med > 0) return Object.assign({ bucket: b, dong, gu, floorBucket: true }, t);
      }
      if (band && age) {
        const keyB = band + '|' + age + '|' + fcx;
        const b = rec[keyB];
        if (b && b.n >= 1 && b.med > 0) {
          return Object.assign({ bucket: b, dong, gu, floorBucket: true, floorLowSample: true },
            { key: keyB, kind: 'floor', band, age, floorKey: 'age' });
        }
      }
      return null;
    }

    // 2층 이상·층 미상 → G 우선 → 기존(층 혼합) 버킷 → 없으면 구 중간값 폴백
    if (fc === 'G') {
      const g = pickG();
      if (g) return Object.assign(g, floorMeta, y5Meta, zoneMeta);
    } else {
      // 반지하(B)·1층(1F) → 전용 버킷 우선(n≥3 → n=1~2 참고) · 과대 역전 상한 · 없으면 G 기준 × (1 − floorAdj)
      const direct = pickFloorDirect(fc);
      if (direct) {
        const caps = [];
        const gBase = pickG();
        if (gBase && gBase.bucket && Number(gBase.bucket.med) > 0) caps.push(Number(gBase.bucket.med));
        if (band && age) {
          const ba = rec[band + '|' + age];
          if (ba && ba.n >= 3 && ba.med > 0) caps.push(Number(ba.med));
          const gba = rec[band + '|' + age + '|G'];
          if (gba && gba.n >= 3 && gba.med > 0) caps.push(Number(gba.med));
        }
        if (caps.length) {
          const capMed = Math.min.apply(null, caps);
          if (Number(direct.bucket.med) > capMed) {
            direct.bucket = Object.assign({}, direct.bucket, {
              med: capMed,
              p25: Math.min(Number(direct.bucket.p25) || capMed, capMed),
              p75: Math.min(Number(direct.bucket.p75) || capMed, capMed)
            });
            direct.floorCapped = true;
            direct.floorCapMed = capMed;
          }
        }
        return Object.assign(direct, floorMeta, y5Meta, zoneMeta);
      }
    }

    // 기준(G 또는 기존 혼합) 버킷 — 없으면 구 중간값 폴백 → 그래도 없으면 표본 부족
    let base = pickG();
    if (!base && (localCore || metroRow)) {
      const gb = rhGuBench(r, gu);
      if (gb) {
        const dongN = rec.all ? (Number(rec.all.n) || 0) : 0;
        const out = { bucket: gb, dong, gu, kind: 'gu', band: '', age: '', fallback: 'gu', floorKey: 'gu' };
        if (dongN > 0 && dongN < 3) { out.lowSample = true; out.dongN = dongN; }   // n=1·2건 착시 방지 — 구 중간값 추정치로 안전 폴백
        base = out;
      }
    }
    if (!base) return Object.assign({ insufficient: true, dong, gu }, floorMeta);
    if (fc === 'G') return Object.assign(base, floorMeta, y5Meta, zoneMeta);
    // B·1F 인데 전용 버킷이 없으면 G 기준 × (1 − floorAdj.B / floorAdj.1F)
    return withFloorAdj(base, base.bucket);
  }

  function rhFormatEok(manwon) {
    const v = Number(manwon) || 0;
    if (v >= 10000) {
      const eok = v / 10000;
      const txt = (eok >= 10 ? (Math.round(eok * 10) / 10).toFixed(1) : eok.toFixed(2));
      return txt.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') + '억';
    }
    return Math.round(v).toLocaleString() + '만';
  }

  function rhDiffInfo(priceManwon, estManwon) {
    if (!(estManwon > 0)) return null;
    const diff = (priceManwon - estManwon) / estManwon * 100;
    const rounded = Math.round(diff * 10) / 10;
    let text, cls;
    if (rounded === 0) text = '0%';
    else text = (rounded < 0 ? '-' : '+') + Math.abs(rounded).toFixed(1) + '%';
    if (rounded <= -10) cls = 'rh-diff-low';             // 저평가 (초록)
    else if (rounded < 0) cls = 'rh-diff-lowmild';        // 약저평가 (파랑)
    else if (rounded <= 10) cls = 'rh-diff-highmild';     // 약고평가 (회색)
    else cls = 'rh-diff-high';                            // 고평가 (빨강)
    return { diff: rounded, text, cls };
  }

  // 행의 실거래추정가(만원) — 표본 부족이거나 동네가 안 맞으면 0 (rhCellHtml 과 같은 계산)
  function rhEstimateManwonFor(r) {
    const e = rhEstimateFor(r);
    if (!e || e.insufficient || !e.bucket) return 0;
    const pyeong = (Number(r.sqm) > 0) ? (Number(r.sqm) / 3.305785) : (Number(r.pyeong) || 0);
    const est = Math.round(e.bucket.med * pyeong);
    return est > 0 ? est : 0;
  }

  // 읍·면·리 지역(법정동)인지 — 공백으로 나눈 토큰이 '읍'·'면'·'리'로 끝날 때만 참.
  // '오리동'·'면목동'·'신읍동'·'가리봉동'처럼 '동'으로 끝나는 이름은 건드리지 않는다.
  function isEupMyeonRiName(name) {
    const v = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
    if (!v) return false;
    return v.split(' ').some(tok => /(?:읍|면|리)$/.test(tok));
  }

  // 빌라류(A05 연립·A06 다세대·A07 도생·C02 빌라) 근린생활시설(근생) 단서 — 2027-01-02 사용자: "근린생활시설 빌라는 빼라 모두"
  //  · 제목(articleName) · 한줄소개(featureDesc) · 상세설명(articleDescription) · 용도 필드(buildingUse · buildingPrincipalUse)에
  //    근린생활시설 · 근생 · 근생빌라 · 근생주택 · 1종근생 · 2종근생 이 있으면 표에 넣지 않는다 (모두 '근린생활시설' 또는 '근생' 을 포함)
  //  · "근생 아님" · "근린생활시설 아님" 같은 명시적 부정은 지운 뒤에 본다
  //  · 빌라류만 — 진짜 상가주택(D05)·단독/다가구(C03)·전원주택(C04)·재개발(F01)은 1층 상가가 본래 용도라 건드리지 않는다
  const GEUNSAENG_NEG_RE = /근(?:린\s*생활\s*시설|생(?:빌라|주택|건물|상가)?)\s*(?:은|는|이|가)?\s*(?:아님|아니|아닌|아니라|아니고|없음|없다|없는|불가|제외|빼고|무|X|x)/g;
  function geunsaengVillaCue(text) {
    const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!t) return '';
    const cleaned = t.replace(GEUNSAENG_NEG_RE, ' ');
    const m = cleaned.match(/(근린\s*생활\s*시설|근생)/);
    return m ? m[0] : '';
  }
  // 행 기준 — 빌라류(A05·A06·A07·C02)만 제목·한줄소개·텍스트·용도(+ extraText: 상세 설명 HTML 글)에서 근생 단서를 찾는다. 없으면 ''
  function villaGeunsaengCue(r, extraText) {
    if (!r) return '';
    const rt = String(r.realEstateType || '').toUpperCase();
    if (['A05', 'A06', 'A07', 'C02'].indexOf(rt) < 0) return '';   // 빌라류만 — 연립 A05·다세대 A06·도생 A07·빌라 C02 (상가주택 D05·단독/다가구 C03 등은 그대로)
    const own = [r.articleName, r.featureDesc, r.text, r.useType, extraText].filter(Boolean).join(' ');
    return geunsaengVillaCue(own);
  }
  // 상세 HTML 의 용도 필드(buildingUse · buildingPrincipalUse) 값만 뽑는다 — { "buildingUse":"근린생활시설" } · 이스케이프(\") 허용
  function extractUseTypeFromDetailHtml(html) {
    const s = String(html == null ? '' : html);
    const out = [];
    const re = /\\*"(?:buildingUse|buildingPrincipalUse)\\*"\s*:\s*\\*"([^"\\]{1,40})/g;
    let m;
    while ((m = re.exec(s))) out.push(m[1]);
    return out.join(' ').trim();
  }

  // 선호 핵심지(⭐) 판별 — 시도|시군구|법정동 쌍 매칭 (동명이인 타 구·타 시도 0건)
  //  · 대구 북구 대현동 O · 서울 서대문구 대현동 X / 울산 남구 삼산동 O · 인천 부평구 삼산동 X / 대구 수성구 대흥동 O · 대전 중구 대흥동 X
  //  · '남포동4가'·'삼덕동2가' 같은 숫자+가 변형도 같은 권역으로 본다
  //  · 아산시 배방읍 북수리·장재리는 '북수리'·'장재리'만 와도 매칭(읍·면·리 예외)
  function coreDongListFor(sido, gu) {
    const s = sidoShort(sido);
    const g = String(gu == null ? '' : gu).trim();
    if (!s || !g) return null;
    return CORE_DONGS_BY_GU[s + '|' + g] || null;
  }
  function coreDongMatchIn(list, name) {
    const v = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
    if (!v || !list) return '';
    for (const d of list) {
      if (v === d) return d;
      if (d.indexOf(' ') >= 0 && v === d.split(' ').pop()) return d;   // '배방읍 북수리' ← '북수리'
      if (v.length > d.length && v.startsWith(d) && /^\d+가$/.test(v.slice(d.length))) return d;
    }
    return '';
  }
  function isCoreDong(name, gu, sido) {
    const list = coreDongListFor(sido, gu);
    if (!list) return false;
    return !!coreDongMatchIn(list, name);
  }
  // 행(r) 기준 ⭐ 핵심지 판별 — (r.sido, r.guName, r.dongShort||r.dong) 쌍으로 대조하고 매칭된 법정동 이름을 돌려준다
  function coreDongOfRow(r) {
    if (!r) return '';
    let name = String(r.dongShort || r.dong || '').replace(/\s+/g, ' ').trim();
    if (!name || name === '-') return '';
    const list = coreDongListFor(r.sido, r.guName);
    if (!list) return '';
    let hit = coreDongMatchIn(list, name);
    if (!hit && name.indexOf(' ') >= 0) hit = coreDongMatchIn(list, name.split(' ').pop());
    return hit || '';
  }

  // 유형1·유형3 표시 동 범위: 지방 핵심 11개 시 52개 구 중 ⭐ 선호 핵심지 70곳(CORE_DONGS_BY_GU) 동만 표시
  function typeScopeDongPass(r) {
    if (!r) return false;
    return !!coreDongOfRow(r);
  }

  // 유형 모드 정렬용 할인율(%, 음수일수록 싸다)
  function rowDiscountPct(r) {
    if (!r) return 0;
    if (r.type1) return Number.isFinite(r.landDiff) ? r.landDiff : 0;
    const est = rhEstimateManwonFor(r);
    if (!(est > 0)) return 0;
    const d = rhDiffInfo(r.priceManwon, est);
    return d ? d.diff : 0;
  }

  function shKeyForRow(r) {
    if (!r) return '';
    const sido = sidoShort(r.sido || '');
    const gu = String(r.guName || '').trim();
    let dong = String(r.dongShort || r.dong || '').trim();
    if (!sido || !gu || !dong || dong === '-') return '';
    const coreDong = coreDongOfRow(r);
    if (coreDong && coreDong.indexOf(' ') >= 0 && dong === coreDong.split(' ').pop()) dong = coreDong;   // '북수리' → '배방읍 북수리' (sh 3단 키)
    return sido + '|' + gu + '|' + dong;
  }

  function shRecForRow(r) {
    if (!shData || !shData.data) return null;
    const key = shKeyForRow(r);
    if (!key) return null;
    return shData.data[key] || null;
  }

  function type1KindOfRow(r) {
    const bt = String((r && r.buildingType) || '').toUpperCase();
    if (bt.indexOf('C0302') === 0) return '다가구';
    if (bt.indexOf('C0301') === 0) return '단독';
    const t = `${(r && r.articleName) || ''} ${(r && r.text) || ''}`;
    if (/다가구/.test(t)) return '다가구';
    if (/단독/.test(t)) return '단독';
    return '';
  }

  // 유형1 토지 평당가 문턱 — 동네 전체(all) 중간값이 700만 원을 넘는 지역만 본다.
  //  단 ⭐ 선호 핵심지 70곳(CORE_DONGS_BY_GU · coreDongOfRow)은 700만 원 문턱을 해제한다 — 동네 기준 대비 -30% 이하이면 통과.
  //  ⭐ 핵심지 동은 최근 1년 실거래가 0건이어도 건너뛰지 않는다 — 1년 0건 동은 sh_estimate.json 의 5년 보충(y5:true)을 보고,
  //  그래도 5년 0건이면 같은 시군구 동 중간값(type1GuBench) 폴백으로 실거래추정을 채워 무조건 표시한다.
  //  수도권 3개 버튼(서울·경기·인천): 경기·인천은 서울급 핵심 동 화이트리스트(metroSeoulGradePass · isMetroCoreDong)가 따로 자르고,
  //  서울은 기존처럼 700만 문턱(1년·5년 실거래 표본이 있는 동) · 표본이 0건이면 구 중간값 폴백으로 넘긴다.
  function type1LandMedPass(r, rec) {
    if (coreDongOfRow(r)) return true;   // ⭐ 핵심지 70곳(시도|시군구|법정동 쌍): 700만 원 문턱 해제 + 표본 0건이어도 빼지 않음
    const sido = rhSidoNorm((r && r.sido) || '');
    if (METRO_SIDO.has(sido)) {
      if (sido === '서울' && rec && rec.all && Number(rec.all.med) > 0) return Number(rec.all.med) > TYPE1_MIN_LAND_MED;
      return true;   // 경기·인천(서울급 컷 별도) · 서울 표본 0건(구 중간값 폴백)
    }
    if (!rec || !rec.all || !(Number(rec.all.med) > 0)) return false;
    return Number(rec.all.med) > TYPE1_MIN_LAND_MED;
  }

  // 같은 시군구(시도|시군구) 동들의 토지 평당가(all.med) 중간값 — 1년·5년 실거래가 모두 0건인 ⭐ 핵심지 동의 폴백 벤치마크.
  //  · 읍·면·리(조치원읍·○○리 등)는 뺀 동·가 동들만 모아 동별 all.med 의 중간값을 쓴다(세종시처럼 읍·면·리가 많은 구에서 도시 동 기준이 흐려지지 않게).
  //  · shData 가 바뀌면 캐시를 새로 만든다.
  let type1GuBenchData = null;
  let type1GuBenchCache = null;
  function type1GuBench(r) {
    if (!shData || !shData.data) return null;
    const sido = sidoShort((r && r.sido) || '');
    const gu = String((r && r.guName) || '').trim();
    if (!sido || !gu) return null;
    if (type1GuBenchData !== shData) { type1GuBenchData = shData; type1GuBenchCache = {}; }
    const pk = sido + '|' + gu;
    if (Object.prototype.hasOwnProperty.call(type1GuBenchCache, pk)) return type1GuBenchCache[pk];
    const prefix = pk + '|';
    const vals = [];
    let trades = 0;
    const all = shData.data;
    for (const k in all) {
      if (k.indexOf(prefix) !== 0) continue;
      const dongName = k.slice(prefix.length);
      if (isEupMyeonRiName(dongName)) continue;
      const rec = all[k];
      const med = rec && rec.all ? Number(rec.all.med) : 0;
      if (!(med > 0)) continue;
      vals.push(med);
      trades += Number(rec.all.n) || 0;
    }
    let bench = null;
    if (vals.length) {
      vals.sort((a, b) => a - b);
      const mid = Math.floor(vals.length / 2);
      const med = (vals.length % 2) ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
      bench = { med: Math.round(med), bucket: 'gu', n: vals.length, dongs: vals.length, allMed: Math.round(med), allN: trades, fallback: 'gu' };
    }
    type1GuBenchCache[pk] = bench;
    return bench;
  }

  // 동네 토지 평당가 기준: 단독/다가구 버킷 표본 3건 이상 우선 → 없으면 all.med
  //  · 동네 전체(all) 중간값이 700만 원을 넘는 지역만 본다(⭐ 선호 핵심지 70곳·수도권은 type1LandMedPass 에서 문턱 해제/별도 컷).
  //  · 5년 보충(y5:true) 동은 bench.y5 = true 로 표시해 툴팁에 '5년 실거래 기준' 을 적는다.
  //  · ⭐ 핵심지 동·수도권 3개 버튼 동에 1년·5년 기준값이 없으면 같은 시군구 동 중간값(type1GuBench · fallback:'gu')으로 폴백한다.
  function type1BenchForRow(r) {
    const rec = shRecForRow(r);
    if (!type1LandMedPass(r, rec)) return null;
    const core = !!coreDongOfRow(r);
    const sido = rhSidoNorm((r && r.sido) || '');
    const metroLowSample = (sido === '경기' || sido === '인천');   // 경기·인천: n=1·2건 1건 착시 방지 — 구 중간값 추정치로 안전 폴백
    const recMed = (rec && rec.all) ? Number(rec.all.med) : 0;
    if (rec && recMed > 0) {
      const kind = r.type1Kind || type1KindOfRow(r);
      const order = kind === '다가구' ? ['다가구', '단독', 'all'] : ['단독', '다가구', 'all'];
      const extra = rec.y5 ? { y5: true, win: '5y' } : {};
      for (const b of order) {
        const x = rec[b];
        if (x && x.n >= 3 && x.med > 0) {
          return Object.assign({ med: Number(x.med), bucket: b, n: Number(x.n), allMed: recMed, allN: Number(rec.all.n || 0) }, extra);
        }
      }
      const dongN = Number(rec.all.n || 0);
      if (metroLowSample && rec.all && dongN > 0 && dongN < 3) {
        const gb = type1GuBench(r);
        if (gb) return Object.assign({}, gb, { lowSample: true, dongN: dongN });   // 표본 3건 미만 → 구 중간값 추정치로 안전 폴백(1건 착시 방지)
        return null;
      }
      return Object.assign({ med: recMed, bucket: 'all', n: dongN, allMed: recMed, allN: dongN }, extra);
    }
    if (core || METRO_SIDO.has(sido)) return type1GuBench(r);   // 5년도 0건인 ⭐ 핵심지·수도권 동 → 같은 시군구 동 중간값 폴백(없으면 null → 실거래추정 '-')
    return null;
  }

  function type1PreFilterPass(r) {
    if (!r || !r.type1) return false;
    if (r.type1Evaluated) return !!r.type1Pass;
    r.type1Evaluated = true;
    r.type1Pass = false;
    const coreRow = !!coreDongOfRow(r);
    if ((isEupMyeonRiName(r.dongShort) || (!r.dongShort && isEupMyeonRiName(r.dong))) && !coreRow) return false;   // 읍·면·리는 동·가 매물만 (⭐ 핵심지 아산시 배방읍 북수리·장재리는 허용)
    if (!shData || !shData.data) return false;
    const core = coreRow || METRO_SIDO.has(rhSidoNorm((r && r.sido) || ''));
    const rec = shRecForRow(r);
    if (!type1LandMedPass(r, rec)) return false;   // ⭐ 선호 핵심지 70곳은 700만 원 문턱 해제 + 표본 0건이어도 빼지 않음
    if (!(Number(r.landAreaSqm) > 0) || !(Number(r.pyeong) >= TYPE1_MIN_PYEONG)) return false;
    if (!(r.priceManwon > 0)) return false;
    if (r.priceCapManwon && r.priceManwon > r.priceCapManwon) return false;
    const bench = type1BenchForRow(r);
    const listingPp = r.priceManwon / r.pyeong;
    if (!bench) {
      // ⭐ 핵심지·수도권 동인데 구 중간값조차 없음 → 실거래추정 '-' 로 두고 물건은 그대로 표시
      if (!core) return false;
      r.landBench = null;
      r.landDiff = null;
      r.landPerPyeongExact = listingPp;
      r.type1Pass = true;
      return true;
    }
    const diff = (listingPp - bench.med) / bench.med * 100;
    const diffRounded = Math.round(diff * 10) / 10;
    if (!bench.fallback) {
      if (!(listingPp <= bench.med * 0.70)) return false; // 매물 토지 평당가 ≤ 동네 기준 × 0.70 (-30% 이하)
      if (!(diffRounded <= TYPE1_MIN_DISCOUNT)) return false;
    }
    // bench.fallback === 'gu': 5년 실거래도 0건인 ⭐ 핵심지·수도권 동 — 표본 부족으로 놓치지 않도록 구 중간값 추정으로 무조건 통과(-30% 문턱 없음)
    r.landBench = bench;
    r.landDiff = diffRounded;
    r.landPerPyeongExact = listingPp;
    r.type1Pass = true;
    return true;
  }

  // (참고) 동네 토지 평당가 기준 셀 — 표에서는 평당가·실거래추정 셀로 나뉘어 쓰이고, 이 함수는 계산 검증용으로 유지
  function landPriceCellHtml(r) {
    const b = r && r.landBench;
    if (!b) return `<span class="gs-none" title="동네 토지 평당가 표본 부족">-</span>`;
    const exact = Number(r.landPerPyeongExact) || (r.priceManwon / r.pyeong);
    const d = rhDiffInfo(exact, b.med);
    if (!d) return `<span class="gs-none">-</span>`;
    const medTxt = formatGongsiManwon(Math.round(b.med));
    const bucketTxt = b.bucket === 'all' ? '전체' : b.bucket;
    const y5Txt = b.y5 ? '5년 실거래 기준 · ' : '';
    const tip = b.fallback === 'gu'
      ? `${r.guName || ''} ${r.dongShort || ''} ${b.lowSample ? `동 실거래 ${b.dongN}건(표본 3건 미만)` : '동 5년 0건'} → 구 중간값 추정치 · 동 ${b.n}곳 토지 평당가 중간값 ${medTxt} · 매물 토지 평당가 ${Math.round(exact).toLocaleString()}만`
      : `${y5Txt}동네 토지 평당가 ${medTxt} (${bucketTxt} ${b.n}건 중간값 · 전체 ${b.allN}건 ${formatGongsiManwon(Math.round(b.allMed))}) · 매물 토지 평당가 ${Math.round(exact).toLocaleString()}만 · 호가 ÷ 대지면적`;
    return `<div class="rh-cell" title="${escHtml(tip)}"><div class="rh-amount">동네 ${escHtml(medTxt)}</div><div class="rh-diff ${d.cls}">${d.text}</div></div>`;
  }

  // 연식(2자리 '12' → 2012, '94' → 1994) → 4자리 준공연도. 없으면 0
  function rowFullYearBuilt(r) {
    const s = String(r && r.yearBuilt != null ? r.yearBuilt : '').trim();
    if (/^\d{2}$/.test(s)) {
      const yy = parseInt(s, 10);
      const nowYY = new Date().getFullYear() % 100;
      return yy <= nowYY ? 2000 + yy : 1900 + yy;
    }
    if (/^(?:19|20)\d{2}$/.test(s)) return parseInt(s, 10);
    return 0;
  }

  // 사용승인일 10년 이상인지 — 현재연도 - 준공연도 >= 10 (2027년에는 2017년 이하 준공 · 2018년 이후 준공은 뺌)
  // 연식을 알 수 없는 행(연식 '-')은 10년 이상을 확인할 수 없으므로 통과하지 않는다.
  //  · 수도권 4개 버튼(서울 25개구 자동 · 경기 22개 자동 · 인천 5개 자동 · 서울 갭 1억↓) 공통 — 2027-01-02 사용자: "연식 15년 이상 넣자." → "아. 10년 ㄱㄱ"
  function rowAge10Pass(r) {
    if (!r) return false;
    const y = rowFullYearBuilt(r);
    if (y > 0) return (new Date().getFullYear() - y) >= METRO_MIN_APPROVAL_ELAPSED_YEAR;
    const a = Number(r.approvalElapsedYear);
    return r.approvalElapsedYear != null && Number.isFinite(a) && a >= METRO_MIN_APPROVAL_ELAPSED_YEAR;
  }

  // 단독·다가구·전원주택·상가주택·재개발 매물의 대지(대지지분) 계산.
  //  · 전유부(전용면적 exclusiveSpace)가 따로 오면 → 대지 × 전유부 ÷ 연면적 = 우리 대지지분으로 계산(전체 대지면적을 쓰지 않는다)
  //  · 층(B1·3층 등) 매매이거나, 다층 건물(2층↑)인데 연면적이 대지보다 작으면(1개 층 수준) → 부분/호실 매매로 보고 표시하지 않는다
  //  · 설명에 호실·부분매매·층만·세대만·지분매매 단서가 있어도 표시하지 않는다
  function landSaleFromRow(r) {
    const land = Number(r && r.landSqm) || 0;
    const fs = Number(r && r.floorSqm) || 0;
    const ex = Number(r && r.exclusiveSqm) || 0;
    if (!(land > 0)) return { ok: false, reason: '대지면적 없음' };
    const tgt = String(r && r.targetFloor != null ? r.targetFloor : '').trim();
    const total = Number(r && r.totalFloor) || 0;
    const desc = String((r && r.text) || '');
    const partCue = /(호실|층\s*만|부분\s*매매|세대\s*만|지분\s*매매)/.test(desc);
    // 층 표기(floorInfo: 'B1/8층'·'3/4층'·'저/4층')의 앞부분이 특정 층이면 부분 매매 — targetFloor가 '-'로 와도 floorInfo가 지하·특정 층이면 부분 매매다
    const flHead = String((r && r.floor) || '').split('/')[0].replace(/층$/, '').trim();
    const partFloor = (!!flHead && flHead !== '-' && flHead !== '전체') || (!!tgt && tgt !== '-' && tgt !== '전체');
    if (ex > 0 && ex < land) {
      const share = fs > 0 ? land * ex / fs : ex;
      if (!(share > 0)) return { ok: false, reason: '전유부 대지지분 계산 불가' };
      return { ok: true, mode: 'share', landSqm: share, wholeLandSqm: land, note: `전유부 ${ex}㎡ ÷ 연면적 ${fs}㎡ × 대지 ${land}㎡ = 대지지분 ${share.toFixed(1)}㎡` };
    }
    if (partFloor) return { ok: false, reason: `층 부분 매매(${tgt})` };
    if (partCue) return { ok: false, reason: '부분 매매 단서' };
    if (total >= 2 && fs > 0 && fs < land) return { ok: false, reason: `${total}층 건물인데 연면적 ${fs}㎡ < 대지 ${land}㎡ (1개 층 수준)` };
    return { ok: true, mode: 'whole', landSqm: land, wholeLandSqm: land, note: '' };
  }

  // 유형1 위장·부분매매 단서 — 목록 요약(articleName + articleFeatureDescription) 기준. 없으면 ''
  function type1FakeTextCue(r) {
    if (!r) return '';
    const name = String(r.articleName || '');
    if (/아파트/.test(name)) return '매물명 아파트';
    const feat = String(r.featureDesc || '');
    const own = name + ' ' + feat;
    const m1 = own.match(TYPE1_FAKE_SUMMARY_RE);
    if (m1) return '위장 단서: ' + m1[0];
    const m2 = own.match(TYPE1_PARTIAL_RE);
    if (m2) return '부분 매매 단서: ' + m2[0];
    return '';
  }

  // 유형1 위장·부분매매 단서 — 상세 중개사 설명(ArticleRealtorDescription) 기준. 없으면 ''
  function type1FakeDetailCue(desc) {
    const d = String(desc || '');
    if (!d) return '';
    const m1 = d.match(TYPE1_FAKE_DETAIL_RE);
    if (m1) return '상세 위장 단서: ' + m1[0];
    const m2 = d.match(TYPE1_PARTIAL_RE);
    if (m2) return '상세 부분 매매 단서: ' + m2[0];
    return '';
  }

  // 유형1 구조적 부분매매 — 연면적이 대지의 1.5배를 넘는데 토지 평당가가 동네 기준 대비 -75% 이하. 없으면 ''
  function type1FakeStructural(r) {
    if (!r) return '';
    const land = Number(r.landAreaSqm) || 0;
    const fs = Number(r.floorSqm) || 0;
    const d = Number(r.landDiff);
    if (land > 0 && fs > land * 1.5 && Number.isFinite(d) && d <= -75) {
      return `구조적 부분 매매: 연면적 ${Math.round(fs)}㎡ > 대지 ${Math.round(land)}㎡×1.5 · ${d}%`;
    }
    return '';
  }

  // 유형1 위장·부분매매 필터 적용 대상 유형인지(단독/다가구 C03 · 전원주택 C04 · 상가주택 D05)
  function type1CueTarget(r) {
    return !!r && TYPE1_CUE_TYPES.indexOf(String(r.realEstateType || '').toUpperCase()) >= 0;
  }

  // 서울급 핵심 동 컷(경기·인천 전용 · 2027-01-02 사용자 확정) — 구 숫자 컷(1,132만/평)을 대체하는 법정동 화이트리스트.
  //  · 경기·인천은 isMetroCoreDong(r)(시군구 + 법정동 쌍)에 있는 핵심 동만 남긴다(빌라류·단독/다가구·전원주택·상가주택·재개발 모두).
  //  · 사리현동·산황동·문봉동·설문동·성석동·지영동·중산동 같은 외곽·농지·전원 동은 n=1 고가 거래가 있어도 100% 차단 — 시군구+동 쌍 매칭이라 타 구 같은 이름 동도 섞이지 않는다.
  //  · 서울·지방 행은 그대로 통과(기존 동작 유지).
  function metroSeoulGradePass(r) {
    if (!r) return true;
    const sido = rhSidoNorm((r && r.sido) || '');
    if (sido !== '경기' && sido !== '인천') return true;
    return isMetroCoreDong(r);
  }

  // 자동 순회 3개 모드(서울·경기·인천) 전용 사전 필터 — 표에 넣고 공시가를 조회하기 전에 여기서 먼저 거른다.
  //  · 읍·면·리 법정동 매물
  //  · 전용면적 AUTO25_MIN_PYEONG(10평) 미만
  //  · 수도권 고정 행(r.metroFixed): 사용승인일 10년 이상(2017년 이하 준공)만 — 연식 미확인('-')은 통과 못 함
  //  · 빌라류(A05·A06·A07·C02): 제목·한줄소개·용도에 근린생활시설(근생) 단서가 있으면 뺌 (명시적 부정은 통과 · 상가주택 D05 등 비빌라류는 그대로)
  //  · 경기·인천: 서울급 핵심 동 화이트리스트(isMetroCoreDong · 시군구+법정동 쌍 · 경기 139곳·인천 27곳 = 166곳) 통과한 동만 — 빌라류·단독/다가구·전원주택·상가주택·재개발 모두
  //  · 토지 기준 행(r.type1: 단독/다가구·전원주택·상가주택·재개발)은 동네 토지 평당가 기준(type1PreFilterPass)
  //  · 빌라류는 실거래추정가 대비 AUTO25_MIN_RH_DISCOUNT(-30%) 보다 덜 싼 매물(표시 비율 > -30.0%) 또는 실거래추정가 없음(표본 부족 '-')
  //  · 5년 보충(y5) 동은 5년 실거래 기준으로 비교하고, 5년도 0건인 수도권 동은 구 중간값 추정치로 표본 부족 시 -30% 문턱 없이 통과
  // rh_estimate.json 이 아직/실패로 없으면 실거래 조건은 건너뛰고 평수 조건만 본다.
  function auto25PreFilterPass(r) {
    if (!r) return false;
    const coreRow = !!coreDongOfRow(r);
    if ((isEupMyeonRiName(r.dongShort) || (!r.dongShort && isEupMyeonRiName(r.dong))) && !coreRow) return false; // 읍·면·리는 동·가 매물만 남긴다 (⭐ 핵심지 아산시 배방읍 북수리·장재리는 허용)
    if (!(Number(r.pyeong) >= AUTO25_MIN_PYEONG)) return false;
    if (r.priceCapManwon && r.priceManwon > r.priceCapManwon) return false;
    if (r.metroFixed && !rowAge10Pass(r)) return false;   // 사용승인일 10년 이상(2017년 이하 준공)만 — 4개 버튼(서울·경기·인천·서울 갭) 공통
    if (villaGeunsaengCue(r)) return false;               // 빌라류 근린생활시설(근생) 뺌 — 상가주택(D05)·단독/다가구(C03) 등 비빌라류는 그대로
    if (!metroSeoulGradePass(r)) return false;            // 경기·인천: 서울급 핵심 동 화이트리스트(isMetroCoreDong)만 남긴다
    if (r.type1) return type1PreFilterPass(r);            // 단독/다가구·전원주택·상가주택·재개발: 토지 평당가 기준
    if (!rhData || !rhData.data) return true;
    const localCore = !!r.sido && !METRO_SIDO.has(rhSidoNorm(r.sido)) && coreRow;
    const metroRow = !!r.sido && METRO_SIDO.has(rhSidoNorm(r.sido));
    const e = rhEstimateFor(r);
    if (e && e.fallback === 'gu') return true;             // ⭐ 핵심지·수도권 동 5년 0건 → 구 중간값 추정치: 표본 부족으로 -30% 문턱 없이 통과
    if ((localCore || metroRow) && (!e || e.insufficient)) return true;  // 구 중간값조차 없음 → 실거래추정 '-' 로 두고 물건은 그대로 표시
    const est = rhEstimateManwonFor(r);
    if (!(est > 0)) return false;
    const d = rhDiffInfo(r.priceManwon, est);
    return !!d && d.diff <= AUTO25_MIN_RH_DISCOUNT;
  }

  // ── 서울 갭 1억↓ — 전세 승계 실측 파싱 · 갭 계산 (6번째 버튼) ─────────────
  //  실측 근거(2027-01-02 fin.land.naver.com · 매물 2669335910 중계동 동신 나동 매매 9,500만):
  //   · 상세 페이지 HTML(/articles/매물번호)의 서버 데이터 priceInfo 에 { price(매매가, 원), previousDeposit(기전세금, 원), previousMonthlyRent(기월세, 원) } 가 들어 있다
  //     (화면 '기본 정보'에도 매매가 9,500만원 · 기전세금 5,800만원 으로 표시 · 매물 소개에 '전세금: 5800만원 (세안고 매입)' · 실측 previousDeposit 58000000 · previousMonthlyRent 0)
  //   · previousMonthlyRent > 0 이면 월세(반전세) 승계라서 뺀다 · previousDeposit 0 이면 빈집(공실·입주가능)이라서 뺀다
  //   · 상세 가격정보에 기전세금이 없을 때만 상세 설명 글(articleDescription) + 목록 요약(articleFeatureDescription)에서 전세 승계 문구와 금액을 파싱한다
  //   · 금액이 실제로 파싱돼 갭 <= 1억이 확인되는 물건만 통과한다 (거짓 숫자로 채우지 않는다)
  const gapJeonseCache = new Map();   // articleNo → { ok, depositMan, source, reason } 상세 기전세금 확인 결과

  // 서울 갭 1억↓ 네이버 요청 필터 — 매매 · 유형 8종 · 매매가 3억 이하 · 사용승인일 10년 이상 (화면 URL 필터 무시)
  function buildSeoulGapFilter() {
    return {
      tradeTypes: ['A1'],
      realEstateTypes: METRO_FIXED_TYPES.slice(),
      dealPrice: { max: SEOUL_GAP_MAX_PRICE_MAN * 10000 },
      approvalElapsedYear: { min: METRO_MIN_APPROVAL_ELAPSED_YEAR }
    };
  }

  // 한국식 금액 표기 → 만 원 정수. '2억 5천'→25000 · '1억8천'→18000 · '2.3억'→23000 · '1억 5,000'→15000 · '5,800만원'→5800 · '18,000'→18000
  function parseGapAmountManwon(raw) {
    const s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!s) return null;
    let m = s.match(/^(\d+(?:\.\d+)?)\s*억(?:\s*(\d[\d,]*(?:\.\d+)?)\s*(천)?\s*(만)?)?/);
    if (m) {
      let man = Math.round(Number(m[1]) * 10000);
      if (m[2] != null) {
        const n2 = Number(String(m[2]).replace(/,/g, ''));
        if (m[3] === '천') man += Math.round(n2 * 1000);
        else if (m[4] === '만' || n2 >= 100) man += Math.round(n2);
        else man += Math.round(n2 * 1000);   // '2억 5' → 5천
      }
      return man;
    }
    m = s.match(/^(\d+(?:\.\d+)?)\s*천\s*만?/);
    if (m) return Math.round(Number(m[1]) * 1000);
    m = s.match(/^(\d[\d,]*(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1].replace(/,/g, ''));
      return Number.isFinite(n) ? Math.round(n) : null;
    }
    return null;
  }

  // '전세 놓을시/전세 가능/전세로 전환' 같은 예정·가능 표현은 승계가 아니다 — 금액 파싱 전에 지운다
  const GAP_FUTURE_JEONSE_RE = /전세\s*(?:놓을\s*(?:시|때)?|놓으면|놓고|놓기|놓는|가능|예정|전환|로\s*(?:전환|임대|돌)|받아|구하|문의)[^.,;。\n)]{0,20}/g;
  // 월세·반전세만 있는 매물 (보증금 1000/50 같은 슬래시 표기도 월세)
  const GAP_MONTHLY_TEXT_RE = /(반\s*전세|월세|단기\s*임대|보증금\s*\d[\d,]*\s*(?:만?\s*원?)?\s*\/\s*\d)/;
  // 금액 표기 — '2억 5천' · '2.3억' · '1억8천' · '1억 5,000' · '5,800만원' · '5천' · '18,000'
  const GAP_AMOUNT_SRC = '(\\d+(?:\\.\\d+)?\\s*억(?:\\s*\\d[\\d,]*(?:\\.\\d+)?\\s*(?:천|만)?)?|\\d+(?:\\.\\d+)?\\s*천\\s*만?|\\d[\\d,]*(?:\\.\\d+)?\\s*만\\s*원?|\\d[\\d,]{2,})';
  // 전세 승계 문구 + 금액 — '전세 2억 5천' · '전세2억' · '보증금 1억8천' · '전세안고 2.3억' · '전세끼고 18,000' · '임차인 전세 1억 5,000' · '기전세금 5,800만'
  const GAP_JEONSE_TEXT_RE = new RegExp('(?:전세\\s*보증금|전세금|임차인\\s*전세|세입자\\s*전세|기전세금|전세|보증금|세\\s*안고|세\\s*끼고)\\s*(?:를\\s*)?(?:안고|안은|끼고|낀|승계|인수|매입|매도|포함)?\\s*[:：]?\\s*' + GAP_AMOUNT_SRC);
  const GAP_EMPTY_HOUSE_RE = /(공실|입주\s*가능|즉시\s*입주|즉시입주|비어\s*있)/;

  // 상세 설명 글에서 전세 승계 보증금 파싱 — 월세(반전세) · 전세 놓을시/가능 같은 예정 표현 · 빈집은 뺀다
  function parseGapJeonseFromText(text) {
    const t = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!t) return { ok: false, reason: '설명 글 없음' };
    if (GAP_MONTHLY_TEXT_RE.test(t)) return { ok: false, reason: '월세(반전세) 승계' };
    const cleaned = t.replace(GAP_FUTURE_JEONSE_RE, ' ');
    const m = cleaned.match(GAP_JEONSE_TEXT_RE);
    if (!m) {
      if (GAP_EMPTY_HOUSE_RE.test(t)) return { ok: false, reason: '빈집(공실·입주가능)' };
      return { ok: false, reason: '전세 승계 문구 없음' };
    }
    const amt = parseGapAmountManwon(m[1]);
    if (!(amt > 0)) return { ok: false, reason: '전세보증금 금액 미확인' };
    return { ok: true, depositMan: amt, source: 'text' };
  }

  // 상세 HTML 서버 데이터 priceInfo 실측 파싱 — { priceWon, previousDepositWon, previousMonthlyRentWon } (없으면 null)
  //  실제 HTML 은 이스케이프가 겹쳐 있어 \\\"previousDeposit\\\":58000000 형태이고, 백슬래시 개수를 가리지 않고 읽는다
  function parseGapPriceInfoFromHtml(html) {
    const s = String(html == null ? '' : html);
    if (s.indexOf('previousDeposit') < 0) return null;
    const mDep = s.match(/\\*"previousDeposit\\*"\s*:\s*(-?\d+)/);
    if (!mDep) return null;
    const mPrice = s.match(/priceInfo\\*"\s*:\s*\{\s*\\*"price\\*"\s*:\s*(\d+)/);
    const mMon = s.match(/\\*"previousMonthlyRent\\*"\s*:\s*(-?\d+)/);
    return {
      priceWon: mPrice ? (Number(mPrice[1]) || 0) : 0,
      previousDepositWon: Math.max(0, Number(mDep[1]) || 0),
      previousMonthlyRentWon: mMon ? Math.max(0, Number(mMon[1]) || 0) : 0
    };
  }

  // 상세 HTML 에서 매물 소개(articleDescription) · 목록 요약(articleFeatureDescription) 글 추출 (이스케이프 복원)
  function extractGapTextFromHtml(html) {
    const s = String(html == null ? '' : html);
    const clean = (x) => String(x || '').replace(/\\+n/g, ' ').replace(/\\+"/g, '"').replace(/\\+/g, ' ').replace(/\s+/g, ' ').trim();
    const mDesc = s.match(/articleDescription\\*"\\*:\s*\\*"([\s\S]*?)\\+",\\+"isAddressExposed/);
    const mFeat = s.match(/articleFeatureDescription\\*"\\*:\s*\\*"([\s\S]*?)\\+",\\+"articleDescription/);
    return [clean(mFeat ? mFeat[1] : ''), clean(mDesc ? mDesc[1] : '')].filter(Boolean).join(' ');
  }

  // 전세 승계 판정 — 상세 priceInfo 실측(기전세금) 우선, 없으면 설명 글 파싱. 성공 시 { ok:true, depositMan, source:'api'|'text' }
  function judgeGapJeonse(priceInfo, text) {
    if (priceInfo && priceInfo.previousDepositWon > 0) {
      if (priceInfo.previousMonthlyRentWon > 0) return { ok: false, reason: '월세(반전세) 승계' };
      return { ok: true, depositMan: Math.round(priceInfo.previousDepositWon / 10000), source: 'api' };
    }
    return parseGapJeonseFromText(text);
  }

  // 갭 = 매매가 - 전세보증금 (만 원)
  function gapManOf(priceManwon, depositMan) {
    return Math.round(Number(priceManwon) || 0) - Math.round(Number(depositMan) || 0);
  }

  // 갭 1억 이하 통과 — 전세보증금이 확인(> 0)되고 갭 <= 1억 (무갭·역전세도 갭이 1억 이하면 통과)
  function gapPasses(priceManwon, depositMan) {
    const d = Math.round(Number(depositMan) || 0);
    if (!(d > 0)) return false;
    return gapManOf(priceManwon, depositMan) <= SEOUL_GAP_MAX_GAP_MAN;
  }

  // 서울 갭 1억↓ 사전 필터 — 읍·면·리 뺌 · 전용 10평 이상 · 매매가 3억 이하 · 사용승인일 10년 이상 · 빌라류 근린생활시설(근생) 뺌 (prepareMetroFixedRow 뒤에 부른다)
  function gapPreFilterPass(r) {
    if (!r) return false;
    if (isEupMyeonRiName(r.dongShort) || (!r.dongShort && isEupMyeonRiName(r.dong))) return false;   // 읍·면·리 매물은 뺌
    if (!(Number(r.pyeong) >= AUTO25_MIN_PYEONG)) return false;                                      // 전용 10평 이상
    if (!(Number(r.priceManwon) > 0)) return false;
    if (Number(r.priceManwon) > SEOUL_GAP_MAX_PRICE_MAN) return false;                               // 매매가 3억 이하
    if (!rowAge10Pass(r)) return false;                                                              // 사용승인일 10년 이상 (연식 미확인도 뺌)
    if (villaGeunsaengCue(r)) return false;                                                          // 빌라류 근린생활시설(근생) 뺌 — 상가주택(D05) 등 비빌라류는 그대로
    return true;
  }

  // 금액 표기 — 1억 이상 '2.85억' · 1억 미만 '8,500만'
  function gapAmountText(manwon) {
    const v = Math.round(Number(manwon) || 0);
    if (Math.abs(v) >= 10000) {
      const eok = Math.round(v / 100) / 100;
      return `${eok}억`;
    }
    return `${v.toLocaleString()}만`;
  }

  // 가격 셀(서울 갭 1억↓ 모드) — 매매 · 전세 · 갭 배지 3줄
  function gapPriceCellHtml(r) {
    if (!r) return '-';
    const dep = Number(r.jeonseDepositMan) || 0;
    const gap = Number.isFinite(Number(r.gapMan)) ? Number(r.gapMan) : gapManOf(r.priceManwon, dep);
    const gapTxt = gap < 0 ? `역전세 ${gapAmountText(-gap)}` : `갭 ${gapAmountText(gap)}`;
    const srcTxt = r.jeonseSource === 'text' ? '상세 설명 글 파싱' : '상세 기전세금 실측';
    const tip = `매매 ${gapAmountText(r.priceManwon)} − 전세보증금 ${gapAmountText(dep)} = 갭 ${gapAmountText(gap)} (${srcTxt})`;
    return `<div class="gp-deal">매매 ${escHtml(gapAmountText(r.priceManwon))}</div>`
      + `<div class="gp-jeonse">전세 ${escHtml(gapAmountText(dep))}</div>`
      + `<div class="gp-gap${gap < 0 ? ' gp-gap-neg' : ''}" title="${escHtml(tip)}">${escHtml(gapTxt)}</div>`;
  }

  function rhHeaderTitle() {
    const monthsTxt = rhData ? rhMonthsText(rhData.months) : '';
    const base = '국토부 연립·다세대 매매 실거래가(중개거래만 · 해제 뺌) 최근 12개월 중간값 기준 추정가 · 호가 ÷ 추정가'
      + (monthsTxt ? ` (${monthsTxt})` : '')
      + ' · 무딱지 기준(재개발·모아타운 구역 지번 거래 뺌) · 층 3단 분리(반지하/1층/2층+) · 반지하·1층 전용 표본 부족 시 구·시도 할인율 보정';
    if (typeof auto25Program !== 'undefined' && auto25Program === 'type3') {
      return base + ' · ⭐ 핵심지 동 1년 0건은 5년 실거래 기준(2022~2026)으로 보충 · 5년도 0건인 ⭐ 핵심지 동은 동 5년 0건 → 구 중간값 추정치(같은 시군구 동 중간값 · 읍·면·리 뺌 · -30% 문턱 없이 표시 · 구 중간값도 없으면 실거래추정 -)';
    }
    if (typeof auto25Program !== 'undefined' && (auto25Program === 'metro' || auto25Program === 'seoulgap')) {   // 서울 25개구 자동 · 서울 갭 1억↓: 같은 실거래추정(5년 보충·구 중간값 폴백) 기준
      return base + ' · 수도권(서울·경기·인천) 1년 0건 동은 5년 실거래 기준(2022~2026)으로 보충 · 5년도 0건인 동은 동 5년 0건 → 구 중간값 추정치(같은 시군구 동 중간값 · 읍·면·리 뺌 · -30% 문턱 없이 표시 · 구 중간값도 없으면 실거래추정 -) · 실거래 표본 3건 미만인 동은 1건 착시 방지로 구 중간값 추정치로 안전 폴백';
    }
    return base;
  }

  // 토지 기준 행(단독·다가구·전원주택·상가주택·재개발) 실거래추정 셀 — 동네 토지 평당가 중간값 × 대지 평수 = 추정가, 호가 ÷ 추정가 = 할인율
  function landEstimateCellHtml(r) {
    const b = r && r.landBench;
    if (!b) return `<span class="rh-none" title="동 5년 실거래 0건 · 같은 시군구 중간값도 없어 추정하지 못했습니다">-</span>`;
    const pyeong = Number(r.pyeong) || 0;
    const est = Math.round(b.med * pyeong);
    const d = rhDiffInfo(r.priceManwon, est);
    if (!d) return `<span class="rh-none" title="토지 평당가 표본 부족">-</span>`;
    const medTxt = formatGongsiManwon(Math.round(b.med));
    const bucketTxt = b.bucket === 'all' ? '전체' : b.bucket;
    const tail = ` × 대지 ${pyeong}평 = 추정 ${formatGongsiManwon(est)} · 호가 ${formatGongsiManwon(r.priceManwon)}${r.landShareNote ? ' · ' + r.landShareNote : ''}`;
    let tip;
    if (b.fallback === 'gu') {
      const why = b.lowSample ? `동 실거래 ${b.dongN}건(표본 3건 미만)` : '동 5년 0건';
      tip = `${r.guName || ''} ${r.dongShort || ''} ${why} → 구 중간값 추정치 · ${r.guName || ''} 동 ${b.n}곳 토지 평당가 중간값 ${medTxt} (읍·면·리 뺌 · ${b.allN}건)${tail}`;
    } else if (b.y5) {
      tip = `5년 실거래 기준 (2022.01~2026.12 · 1년 0건 동 보충) · ${r.guName || ''} ${r.dongShort || ''} 동네 토지 평당가 ${medTxt} (${bucketTxt} ${b.n}건 중간값 · 전체 ${b.allN}건 ${formatGongsiManwon(Math.round(b.allMed))})${tail}`;
    } else {
      tip = `${r.guName || ''} ${r.dongShort || ''} 동네 토지 평당가 ${medTxt} (${bucketTxt} ${b.n}건 중간값 · 전체 ${b.allN}건 ${formatGongsiManwon(Math.round(b.allMed))})${tail}`;
    }
    return `<div class="rh-cell" title="${escHtml(tip)}"><div class="rh-amount">${escHtml(rhFormatEok(est))}</div><div class="rh-diff ${d.cls}">${d.text}</div></div>`;
  }

  function rhCellHtml(r) {
    // 서울 갭 1억↓(r.gapMode)도 서울 25개구 자동과 똑같이 실거래추정을 보여 준다 — 단독·다가구·전원주택·상가주택·재개발은 토지 평당가 기준(landEstimateCellHtml)
    if (r && r.type1) return landEstimateCellHtml(r);
    if (!rhData) {
      if (rhError) return `<span class="rh-none" title="${escHtml('실거래 통계를 불러오지 못했습니다 · ' + rhError)}">-</span>`;
      return `<span class="rh-wait">불러오는 중…</span>`;
    }
    const e = rhEstimateFor(r);
    if (!e || e.insufficient) {
      const sidoNo = rhSidoNorm((r && r.sido) || '');
      const localCoreNo = !!(r && r.sido && (rhIsMetroSido(sidoNo) || (!rhIsMetroSido(sidoNo) && coreDongOfRow(r))));
      const noneTip = localCoreNo ? '동 5년 0건 → 구 중간값도 없어 실거래추정 -' : '실거래 표본 부족';
      return `<span class="rh-none" title="${escHtml(noneTip)}">-</span>`;
    }
    const b = e.bucket;
    const pyeong = (Number(r.sqm) > 0) ? (Number(r.sqm) / 3.305785) : (Number(r.pyeong) || 0);
    const est = Math.round(b.med * pyeong);
    const d = rhDiffInfo(r.priceManwon, est);
    if (!d) return `<span class="rh-none" title="실거래 표본 부족">-</span>`;
    const monthsTxt = rhMonthsText(rhData.months);
    const fcLabel = e.floorLabel || RH_FLOOR_LABEL[e.floorClass] || '';
    let what;
    if (e.kind === 'precise' || e.kind === 'floor') what = `${RH_AREA_LABEL[e.band]}·${RH_AGE_LABEL[e.age]}`;
    else if (e.kind === 'area' || e.kind === 'floorArea') what = RH_AREA_LABEL[e.band];
    else what = '동네 전체';
    const fmtM = (v) => Math.round(Number(v) || 0).toLocaleString();
    const rngTxt = (b.p25 != null && b.p75 != null) ? ` (p25 ${fmtM(b.p25)}~p75 ${fmtM(b.p75)}만)` : '';
    const head = (e.y5 ? '5년 실거래 기준 (2022.01~2026.12 · 1년 0건 동 보충) · ' : '') + '무딱지 기준';
    const zoneTxt = e.zoneFallback ? ' · 구역 빼면 0건 → 전체 거래 폴백' : '';
    const adjPct = e.floorAdjApplied ? Math.round((Number(e.floorAdjRate) || 0) * 1000) / 10 : 0;
    const adjSrc = e.floorAdjApplied
      ? (e.floorAdjApplied.source === 'gu' ? `구 ${e.floorAdjApplied.label} 중간값(표본 ${e.floorAdjApplied.pairs}쌍)`
        : (e.floorAdjApplied.source === 'sido' ? `시도 ${e.floorAdjApplied.label} 중간값(표본 ${e.floorAdjApplied.pairs}쌍)` : '전국 기본값'))
      : '';
    let tip;
    if (e.fallback === 'gu') {
      const why = e.lowSample ? `동 실거래 ${e.dongN}건(표본 3건 미만)` : '동 5년 0건';
      tip = `${head} · ${e.dong} · ${why} → 구 중간값 추정치 · ${e.gu} 동 ${b.n}곳 연립·다세대 평당가 중간값 ${fmtM(b.med)}만${rngTxt} (읍·면·리 뺌 · ${b.allN}건) · 표본 부족으로 -30% 문턱 없이 통과`;
      if (fcLabel) tip += ` · ${fcLabel}${e.floorAdjApplied ? ` · 할인율 보정 ${adjPct}% 적용 (${adjSrc})` : ''}`;
    } else if (e.floorAdjApplied) {
      tip = `${head} · ${e.dong} · ${what} ${fcLabel} 실거래 없음 → 2층+ 기준 평당 ${fmtM(e.floorAdjBaseMed)}만 × (1 − ${adjPct}%) = 평당 ${fmtM(b.med)}만 · 할인율 보정 ${adjPct}% 적용 (${adjSrc}) · 기준 표본 ${b.n}건${rngTxt}${monthsTxt ? ` (${monthsTxt}, 중개거래)` : ' (중개거래)'}${zoneTxt}`;
    } else {
      const lowTxt = e.floorLowSample ? ` (표본 ${b.n}건 참고 — 3건 미만)` : '';
      tip = `${head} · ${e.dong} · ${what} ${fcLabel} 실거래 ${b.n}건 중간값 기준${lowTxt} · 평당 ${fmtM(b.med)}만${rngTxt}${monthsTxt ? ` (${monthsTxt}, 중개거래)` : ' (중개거래)'}${zoneTxt}`;
      if (e.floorCapped) tip += ` · ${fcLabel} 값이 2층+ 기준보다 높아 상한 적용(${fmtM(e.floorCapMed)}만)`;
    }
    return `<div class="rh-cell" title="${escHtml(tip)}"><div class="rh-amount">${escHtml(rhFormatEok(est))}</div><div class="rh-diff ${d.cls}">${d.text}</div></div>`;
  }

  function refreshRhCells() {
    lastRows.forEach((r, idx) => {
      const tr = rowElByIndex(idx);
      if (!tr) return;
      const td = tr.querySelector('td.c-rh');
      if (td) td.innerHTML = rhCellHtml(r);
    });
  }

  // 패널이 열릴 때 한 번만 실거래 통계 JSON을 받아 메모리에 캐시
  function ensureRhData() {
    if (rhData || rhAttempted) return rhLoading;
    rhAttempted = true;
    rhLoading = fetch(RH_ESTIMATE_URL)
      .then(res => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(j => {
        if (!j || !j.data) throw new Error('형식 오류');
        rhData = j;
        rhDongMap = null;
        rhError = '';
      })
      .catch(e => { rhError = (e && e.message) ? e.message : '불러오기 실패'; })
      .then(() => { rhLoading = null; refreshRhCells(); });
    return rhLoading;
  }

  // 유형1 단독·다가구: sh_estimate.json(국토부 단독·다가구 실거래 토지 평당가) 1회 lazy fetch
  function ensureShData() {
    if (shData || shAttempted) return shLoading;
    shAttempted = true;
    shLoading = fetch(SH_ESTIMATE_URL)
      .then(res => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(j => {
        if (!j || !j.data) throw new Error('형식 오류');
        shData = j;
        shError = '';
      })
      .catch(e => { shError = (e && e.message) ? e.message : '불러오기 실패'; })
      .then(() => { shLoading = null; if (auto25Mode && auto25Program === 'type1') rerenderAuto25(); });
    return shLoading;
  }

  // ── 역세권(직선 1,000m = 1km 이내) — data/stations.json 전철역 좌표 ──
  // 두 좌표(위도·경도) 사이 직선거리(m) — Haversine (지구 반지름 6,371km)
  function haversineMeters(lat1, lng1, lat2, lng2) {
    const toRad = (d) => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
      + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function ensureStationsData() {
    if (stationsData || stationsAttempted) return stationsLoading;
    stationsAttempted = true;
    stationsLoading = fetch(STATIONS_URL)
      .then(res => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(j => {
        if (!j || !Array.isArray(j.stations)) throw new Error('형식 오류');
        stationsData = j.stations.filter(s => Array.isArray(s) && s.length >= 3 && Number.isFinite(Number(s[1])) && Number.isFinite(Number(s[2])));
        stationsError = '';
      })
      .catch(e => { stationsError = (e && e.message) ? e.message : '불러오기 실패'; })
      .then(() => { stationsLoading = null; refreshStationCells(); });
    return stationsLoading;
  }

  // 매물 좌표(row.lat=위도, row.lng=경도)에서 가장 가까운 역 1개 — 같은 이름 환승역이 여러 항목이어도 최소거리 1개만 남긴다
  function nearestStation(lat, lng) {
    if (!Array.isArray(stationsData) || !stationsData.length) return null;
    const la = Number(lat), ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la === 0 || ln === 0) return null;
    let best = null;
    for (let i = 0; i < stationsData.length; i++) {
      const s = stationsData[i];
      const dist = haversineMeters(la, ln, Number(s[1]), Number(s[2]));
      if (!best || dist < best.dist) best = { name: s[0], dist };
    }
    return best;
  }

  function rowHasCoords(r) {
    if (!r) return false;
    const la = Number(r.lat), ln = Number(r.lng);
    return Number.isFinite(la) && Number.isFinite(ln) && la !== 0 && ln !== 0;
  }

  // 역세권 상태 — 직선 1,000m(1km) 이내 = `수유 320m`(초록 글씨) · 1km 밖/좌표 없음 = `-`
  function stationInfoFor(r) {
    const noCoord = { state: 'nocoord', tip: '위치 좌표 없음', html: '<span class="st-none" title="위치 좌표 없음">-</span>' };
    if (!rowHasCoords(r)) return noCoord;
    if (!Array.isArray(stationsData) || !stationsData.length) {
      const msg = stationsError ? '역 정보를 불러오지 못했습니다' : '역 정보 불러오는 중';
      return { state: stationsError ? 'error' : 'loading', tip: msg, html: `<span class="st-none" title="${msg}">-</span>` };
    }
    const near = nearestStation(r.lat, r.lng);
    if (!near) return noCoord;
    const meters = Math.round(near.dist);
    if (meters <= STATION_NEAR_M) {
      const tip = `${near.name}역 ${meters}m (직선 1km 이내 · OSM 좌표 기준)`;
      return { state: 'near', tip, html: `<span class="st-near" title="${escHtml(tip)}">${escHtml(near.name)} ${meters}m</span>` };
    }
    const tip = `가장 가까운 역: ${near.name}역 ${meters}m`;
    return { state: 'far', tip, html: `<span class="st-none" title="${escHtml(tip)}">-</span>` };
  }

  // 역세권 줄만 그린 HTML (기존 검증용 함수 이름 유지)
  function stationCellHtml(r) {
    return stationInfoFor(r).html;
  }

  // ── 핵심 앵커(대학·대기업·특구·백화점·법원) 직선거리 1km 이내 — `역세권/재개발` 열에 역·재개발과 함께 줄바꿈으로 표시 ──
  //  좌표 실측: Kakao Map 입출구 · Google Maps places · OpenStreetMap(Overpass · barrier=gate / entrance=main) 2027-01-02 조회
  //  · 대학 7곳과 대기업·IT·특구 6곳은 캠퍼스·부지가 커서 단일 중심점 대신 실제 출입구(정문·북문·동문·서문·쪽문·후문·경비실·경계 지점)를
  //    여러 개(gates) 넣고, 매물 좌표에서 가장 가까운 출입구 1곳까지의 직선거리(최소값)를 쓴다 — 예: 셀 `경북대 180m`, 툴팁 `경북대 북문 기준 직선거리`
  //  · 백화점·복합몰·지방법원은 단일 건물 규모라 기존 단일 좌표 그대로(출입구 이름 없음 → 툴팁 `핵심 앵커 기준 직선거리`)
  //  · 형식 ① 다중 출입구: ['이름', '대학'|'기업', '정식명', [['문 이름', 위도, 경도], …]]
  //  · 형식 ② 단일 좌표:   ['이름', 위도, 경도, '몰'|'법원', '정식명']
  //  · 셀에는 1km 이내 가장 가까운 앵커 1개만 `경북대 420m` 처럼 표시(역세권과 같은 초록 st-near 스타일)
  const ANCHOR_NEAR_M = 1000;
  const NEAR_ANCHORS = [
    // 대학 7곳 — 출입구(문) 여러 곳 (쪽문·후문 포함)
    ['부산대', '대학', '부산대학교 부산캠퍼스', [
      ['정문', 35.231627, 129.084020], ['북문', 35.235489, 129.082862], ['후문', 35.228595, 129.085258],
      ['서쪽 출입구', 35.226131, 129.077940], ['남서쪽 출입구', 35.226721, 129.076698]
    ]],
    ['부경대', '대학', '국립부경대학교 대연·용당캠퍼스', [
      ['대연캠퍼스 정문', 35.133360, 129.101188], ['대연캠퍼스 동문', 35.133901, 129.102074],
      ['대연캠퍼스 서쪽 출입구', 35.134703, 129.097866], ['대연캠퍼스 남쪽 출입구', 35.128438, 129.099257],
      ['대연캠퍼스 북서쪽 출입구', 35.137291, 129.095211], ['용당캠퍼스 정문', 35.118759, 129.096455]
    ]],
    ['경북대', '대학', '경북대학교 대구캠퍼스', [
      ['정문', 35.885506, 128.614497], ['북문', 35.892257, 128.609407], ['제2북문', 35.894925, 128.612353],
      ['서문', 35.888454, 128.604019], ['동문', 35.888385, 128.616442]
    ]],
    ['충남대', '대학', '충남대학교 대덕캠퍼스', [
      ['정문', 36.362668, 127.344854], ['서문', 36.369883, 127.340487], ['동문', 36.367178, 127.352059]
    ]],
    ['KAIST', '대학', 'KAIST 본원', [
      ['정문', 36.365839, 127.363846], ['서문(쪽문)', 36.364195, 127.358784],
      ['북문', 36.375372, 127.364308], ['동문', 36.373448, 127.366762]
    ]],
    ['전남대', '대학', '전남대학교 광주캠퍼스', [
      ['정문', 35.172898, 126.905066], ['서문', 35.172246, 126.897998], ['후문', 35.172935, 126.903460],
      ['후문(남)', 35.174988, 126.912627], ['동문', 35.176714, 126.912216], ['후문(북)', 35.176662, 126.912385]
    ]],
    ['전북대', '대학', '전북대학교 전주캠퍼스', [
      ['정문(신정문)', 35.841272, 127.131735], ['구정문(서문)', 35.844171, 127.127523], ['북문', 35.849447, 127.128418],
      ['동문', 35.844188, 127.136438], ['사대부고 쪽문', 35.847251, 127.137124], ['덕진 쪽문', 35.845856, 127.125644]
    ]],
    // 대기업·IT·특구 6곳 — 부지 출입구·경계 지점 여러 곳
    ['삼성전자 기흥', '기업', '삼성전자 기흥사업장', [
      ['정문(K1)', 37.228852, 127.080342], ['후문', 37.227370, 127.071700], ['북동쪽 출입구', 37.232154, 127.090203],
      ['남서쪽 출입구', 37.222268, 127.077911], ['남동쪽 출입구', 37.220588, 127.080341]
    ]],
    ['삼성전자 천안', '기업', '삼성전자·삼성디스플레이 천안캠퍼스', [
      ['정문', 36.841834, 127.119945], ['후문', 36.846620, 127.114880],
      ['서쪽 출입구(디스플레이)', 36.841493, 127.115099], ['남서쪽 출입구(C3)', 36.842402, 127.113803]
    ]],
    ['삼성전자 온양', '기업', '삼성전자 온양캠퍼스(NanoCity)', [
      ['북쪽 출입구', 36.768854, 127.063577], ['캠퍼스 정문', 36.765960, 127.062996]
    ]],
    ['SK하이닉스 청주', '기업', 'SK하이닉스 청주사업장', [
      ['4공장 정문', 36.654730, 127.430692], ['청주캠퍼스', 36.651991, 127.430859], ['청주4캠퍼스', 36.655333, 127.432010],
      ['청주3캠퍼스', 36.646421, 127.429622], ['청주2캠퍼스', 36.649266, 127.424369]
    ]],
    ['판교테크노밸리', '기업', '판교테크노밸리', [
      ['진입광장', 37.399583, 127.107103], ['중앙', 37.401589, 127.108436],
      ['이노밸리', 37.403242, 127.100888], ['스타트업캠퍼스', 37.404995, 127.106005]
    ]],
    ['대덕특구', '기업', '대덕연구개발특구', [
      ['대덕연구단지(도룡동)', 36.384798, 127.378089], ['대덕연구개발특구 중심', 36.377605, 127.387698],
      ['대덕밸리 만남의광장', 36.416188, 127.376857], ['대덕테크노밸리(관평동)', 36.424802, 127.400237],
      ['대덕테크노밸리 본사', 36.421570, 127.406904], ['연구개발특구진흥재단', 36.375484, 127.393068]
    ]],
    // 백화점·복합몰 (단일 좌표)
    ['더현대 광주', 35.162054, 126.890646, '몰', '더현대 광주(2029년 5월 예정)'],
    ['더 그레이트 광주', 35.160408, 126.880000, '몰', '더 그레이트 광주(광천터미널 복합화)'],
    ['대구신세계', 35.877797, 128.628965, '몰', '신세계백화점 대구점'],
    ['스타필드 청라', 37.549088, 126.617974, '몰', '스타필드 청라(2027년 12월 예정)'],
    ['스타필드 수원', 37.287482, 126.990837, '몰', '스타필드 수원'],
    ['스타필드 고양', 37.647079, 126.895430, '몰', '스타필드 고양'],
    ['롯데백화점 동탄', 37.200700, 127.098105, '몰', '롯데백화점 동탄점'],
    ['롯데 전주', 35.841064, 127.126180, '몰', '전주종합경기장 복합몰(타임빌라스 전주 예정)'],
    // 법원
    ['부산지법', 35.192783, 129.073599, '법원', '부산지방법원'],
    ['대구지법', 35.862332, 128.628648, '법원', '대구지방법원'],
    ['대전지법', 36.354663, 127.389285, '법원', '대전지방법원'],
    ['울산지법', 35.539345, 129.287506, '법원', '울산지방법원'],
    ['전주지법', 35.842514, 127.074848, '법원', '전주지방법원']
  ];

  // 앵커 항목 → { name, kind, full, gates: [[문 이름, 위도, 경도], …] } 로 정규화(다중 출입구 형식 · 단일 좌표 형식 모두)
  function anchorGates(a) {
    if (Array.isArray(a[3])) {
      return { name: a[0], kind: a[1] || '', full: a[2] || a[0], gates: a[3] };
    }
    return { name: a[0], kind: a[3] || '', full: a[4] || a[0], gates: [['', Number(a[1]), Number(a[2])]] };
  }

  // 매물 좌표에서 가장 가까운 핵심 앵커 1개 (대학·기업·몰·법원 통합 · 거리순 · 출입구가 여러 곳이면 가장 가까운 문 1곳 기준)
  function nearestAnchor(lat, lng) {
    if (!Array.isArray(NEAR_ANCHORS) || !NEAR_ANCHORS.length) return null;
    const la = Number(lat), ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la === 0 || ln === 0) return null;
    let best = null;
    for (let i = 0; i < NEAR_ANCHORS.length; i++) {
      const a = anchorGates(NEAR_ANCHORS[i]);
      for (let j = 0; j < a.gates.length; j++) {
        const g = a.gates[j];
        const dist = haversineMeters(la, ln, Number(g[1]), Number(g[2]));
        if (!best || dist < best.dist) best = { name: a.name, dist, kind: a.kind, full: a.full, gate: g[0] || '' };
      }
    }
    return best;
  }

  // 앵커 상태 — 직선 1,000m(1km) 이내 가장 가까운 앵커 1개만 `경북대 180m`(초록) · 1km 밖/좌표 없음 = none
  function anchorInfoFor(r) {
    if (!rowHasCoords(r)) return { state: 'none', tip: '', html: '' };
    const near = nearestAnchor(r.lat, r.lng);
    if (!near) return { state: 'none', tip: '', html: '' };
    const meters = Math.round(near.dist);
    if (meters > ANCHOR_NEAR_M) return { state: 'far', tip: `가장 가까운 대학·앵커: ${near.name} ${meters}m`, html: '' };
    // 출입구 이름이 있으면(대학·기업) `경북대 북문 기준 직선거리` · 없으면(몰·법원 단일 좌표) `핵심 앵커 기준 직선거리`
    const basis = near.gate ? `${near.name} ${near.gate} 기준 직선거리` : '핵심 앵커 기준 직선거리';
    const tip = `${near.name} ${meters}m (${basis} · 1km 이내 · ${near.full})`;
    return { state: 'near', tip, html: `<span class="st-near an-near" title="${escHtml(tip)}">${escHtml(near.name)} ${meters}m</span>` };
  }

  // ── 재개발·정비구역 — data/redev_zones.json (전국 3,559구역 폴리곤 = 서울 OA-22712 상세 2,079 + 국토교통부 VWorld 비서울 1,480 · CC BY · 2026-12-09 기준) ──
  //  zones 는 우선순위 정렬(재개발 → 재건축 → 신통기획 → 모아타운 → 도심공공 → 정비구역) · polygon=[[[lat,lng],…],…] · r=중심 반경m
  //  stage 에 준공·입주·사용승인이 들어간 완료 단지는 뺀다(진행 중인 정비구역만 표시) · 패널이 열릴 때 한 번만 받는다
  function ensureRedevData() {
    if (redevData || redevAttempted) return redevLoading;
    redevAttempted = true;
    redevLoading = fetch(REDEV_URL)
      .then(res => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(j => {
        if (!j || !Array.isArray(j.zones)) throw new Error('형식 오류');
        const zones = [];
        for (let i = 0; i < j.zones.length; i++) {
          const z = j.zones[i];
          if (!z || !Array.isArray(z.polygon) || !z.polygon.length) continue;
          const stage = String(z.stage || '');
          if (REDEV_DONE_RE.test(stage)) continue;   // 준공·입주·사용승인 완료 단지는 뺀다
          const zLat = Number(z.lat), zLng = Number(z.lng);
          if (!Number.isFinite(zLat) || !Number.isFinite(zLng)) continue;
          zones.push({
            name: String(z.name || ''), kind: String(z.kind || ''), stage: stage, sub: String(z.sub || ''),
            region: String(z.region || ''), gu: String(z.gu || ''), noticeDate: String(z.noticeDate || ''),
            lat: zLat, lng: zLng, r: Number(z.r) || 0, polygon: z.polygon
          });
        }
        redevData = { dataDate: String(j.dataDate || REDEV_DATA_DATE), vworldDataDate: String(j.vworldDataDate || REDEV_VWORLD_DATE), zones: zones };
        redevError = '';
      })
      .catch(e => { redevError = (e && e.message) ? e.message : '불러오기 실패'; })
      .then(() => { redevLoading = null; refreshStationCells(); });
    return redevLoading;
  }

  // 점(lat, lng)이 링 하나(ring=[[lat,lng],…]) 안인지 — 짝수-홀수(ray casting)
  function inRing(lat, lng, ring) {
    if (!Array.isArray(ring) || ring.length < 3) return false;
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const yi = Number(ring[i][0]), xi = Number(ring[i][1]);
      const yj = Number(ring[j][0]), xj = Number(ring[j][1]);
      if (!Number.isFinite(yi) || !Number.isFinite(xi) || !Number.isFinite(yj) || !Number.isFinite(xj)) continue;
      if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  // 폴리곤(링 배열) 판정 — 홀수 개 링 안이면 포함, 구멍(hole)처럼 두 번 겹치면 빠진다
  function inRings(lat, lng, polygon) {
    if (!Array.isArray(polygon)) return false;
    let inside = false;
    for (let k = 0; k < polygon.length; k++) {
      if (inRing(lat, lng, polygon[k])) inside = !inside;
    }
    return inside;
  }

  // 매물 좌표가 들어 있는 첫 번째 구역 1개(우선순위 순서 그대로) — r 반경 선제 필터 후 폴리곤 판정
  function matchRedevZone(lat, lng) {
    if (!redevData || !Array.isArray(redevData.zones)) return null;
    const la = Number(lat), ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || la === 0 || ln === 0) return null;
    const zones = redevData.zones;
    const mPerLat = 111194.93;
    const mPerLng = mPerLat * Math.cos(la * Math.PI / 180) || mPerLat;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.r > 0) {
        const lim = z.r + 10;   // 실측: 모든 꼭짓점이 중심에서 r 이내
        if (Math.abs(z.lat - la) * mPerLat > lim) continue;
        if (Math.abs(z.lng - ln) * mPerLng > lim) continue;
      }
      if (inRings(la, ln, z.polygon)) return z;
    }
    return null;
  }

  // 매물 설명(articleFeatureDescription · 상세 중개사 설명)의 재개발·정비 단서 — 부정·인접 표현이 붙은 것은 뺀다
  //  주의: "재개발 아님·해제·제외·근처·인근·옆·앞·뒤" 처럼 아니라고 말하거나 옆 동네를 가리키는 문구는 단서로 쓰지 않는다
  const REDEV_TEXT_CUES = [
    { re: /재\s*개\s*발/g, kind: '재개발', label: '재개발?' },
    { re: /신속\s*통합\s*기획|신통\s*기획/g, kind: '신통기획', label: '신통기획?' },
    { re: /모아\s*타운/g, kind: '모아타운', label: '모아타운?' },
    { re: /도심\s*공공/g, kind: '도심공공', label: '도심공공?' },
    { re: /정비\s*구역/g, kind: '정비구역', label: '정비구역?' },
    { re: /가로\s*주택\s*정비/g, kind: '가로주택정비', label: '가로주택?' },
    { re: /재정비\s*촉진/g, kind: '재정비촉진', label: '재정비?' }
  ];
  const REDEV_NEG_AFTER_RE = /(?:아님|아닙|아니|아닌|아냐|없음|없다|없어|해제|제외|근처|인근|주변|옆|뒤|건너|반대|앞(?!두))/;
  const REDEV_NEG_BEFORE_RE = /(?:인근|근처|주변|옆|뒤|건너|해제|제외|아님|아닌|아닙|아니)\s*(?:된|되는|하는|중인|한|있던|했던)?\s*$/;

  function redevTextSource(r) {
    if (!r) return '';
    let t = String(r.featureDesc || '');
    const cached = (typeof detailDescCache !== 'undefined' && r.articleNo) ? (detailDescCache.get(r.articleNo) || '') : '';
    const extra = cached || String(r.realtorDesc || '');
    if (extra) t = (t ? t + ' ' : '') + extra;
    return t;
  }

  // 텍스트에서 긍정 재개발 단서 1개(우선순위 순) — 부정·인접 표현이 붙은 꼬리는 건너뛰고 다음 것을 본다
  function findRedevTextCue(text) {
    const t = String(text || '').replace(/\s+/g, ' ');
    if (!t) return null;
    for (let c = 0; c < REDEV_TEXT_CUES.length; c++) {
      const cue = REDEV_TEXT_CUES[c];
      cue.re.lastIndex = 0;
      let m;
      while ((m = cue.re.exec(t))) {
        const after = t.slice(m.index + m[0].length).split(/[.,·/~\n;:!?]/)[0].slice(0, 16);
        const before = t.slice(Math.max(0, m.index - 8), m.index);
        if (REDEV_NEG_AFTER_RE.test(after) || REDEV_NEG_BEFORE_RE.test(before)) continue;
        return { kind: cue.kind, label: cue.label, cue: m[0] };
      }
    }
    return null;
  }

  // 배지 색 — 재개발·재건축·정비구역 = 파랑(#2563eb) · 신통기획·모아타운·도심공공 = 보라(#7c3aed)
  function redevBadgeClass(kind) {
    return (kind === '신통기획' || kind === '모아타운' || kind === '도심공공') ? 'rd-p' : 'rd-b';
  }

  // 재개발 표시 상태 — ① 매물 좌표가 폴리곤 안이면 공식 구역 배지(유형명) ② 아니면 매물 설명 단서 폴백(`재개발?` 등) ③ 없으면 none
  // 비서울 VWorld 구역인가 — region 이 '서울'이 아니면 국토교통부 VWorld 구역(추진단계 정보 없음 · 전부 '정비구역')
  function isVworldRedevZone(z) {
    return !!(z && z.region && z.region !== '서울');
  }

  function redevInfoFor(r) {
    if (!redevData || !Array.isArray(redevData.zones)) {
      return { state: redevError ? 'error' : 'loading', kind: '', badge: '', cls: '', tip: '' };
    }
    const z = rowHasCoords(r) ? matchRedevZone(r.lat, r.lng) : null;
    if (z) {
      let tip;
      if (isVworldRedevZone(z)) {
        const vd = redevData.vworldDataDate || REDEV_VWORLD_DATE;
        const where = [z.region, z.gu].filter(Boolean).join(' ');
        tip = `${z.kind} · ${z.name}${where ? ' (' + where + ')' : ''} · ${z.sub} · 국토교통부 VWorld · ${vd} 기준 (추진단계 정보 없음)`;
      } else {
        const dd = redevData.dataDate || REDEV_DATA_DATE;
        tip = `${z.kind} · ${z.name} (${z.stage || '단계 미기재'}) · ${z.sub} · 서울시 공식 공간정보 기준(${dd})`;
      }
      return { state: 'zone', kind: z.kind, badge: z.kind, cls: redevBadgeClass(z.kind), tip: tip, zone: z };
    }
    const cue = findRedevTextCue(redevTextSource(r));
    if (cue) {
      const tip = `${cue.label} · 설명 단서 "${cue.cue}" · 매물 설명 기준 · 공식 폴리곤 밖 / 확인 필요`;
      return { state: 'text', kind: cue.kind, badge: cue.label, cls: redevBadgeClass(cue.kind) + ' rd-text', tip: tip, cue: cue };
    }
    return { state: 'none', kind: '', badge: '', cls: '', tip: '' };
  }

  function redevBadgeHtml(rd, extraTip) {
    const tip = extraTip ? `${rd.tip} · ${extraTip}` : rd.tip;
    return `<span class="rd-badge ${rd.cls}" title="${escHtml(tip)}">${escHtml(rd.badge)}</span>`;
  }

  // 8번째 열 `역세권/재개발` 셀 — 둘 다 있으면 위아래 2줄(위 역세권 · 아래 재개발 배지), 하나만 있으면 그것만, 둘 다 없으면 `-`
  function stationRedevCellHtml(r) {
    const st = stationInfoFor(r);
    const rd = redevInfoFor(r);
    const hasSt = st.state === 'near';
    const hasRd = rd.state === 'zone' || rd.state === 'text';
    const an = anchorInfoFor(r);
    const hasAn = an.state === 'near';
    const stTipExtra = (st.state === 'far' || st.state === 'nocoord') ? st.tip : '';
    if (hasAn) {
      const parts = [];
      if (hasSt) parts.push(`<div class="st-line">${st.html}</div>`);
      parts.push(`<div class="an-line">${an.html}</div>`);
      if (hasRd) parts.push(`<div class="rd-line">${redevBadgeHtml(rd, hasSt ? '' : stTipExtra)}</div>`);
      if (parts.length === 1) return an.html;
      return parts.join('');
    }
    if (hasSt && hasRd) {
      return `<div class="st-line">${st.html}</div><div class="rd-line">${redevBadgeHtml(rd)}</div>`;
    }
    if (hasSt) return st.html;
    if (hasRd) {
      return redevBadgeHtml(rd, stTipExtra);
    }
    const rdTxt = rd.state === 'loading' ? '재개발 정보 불러오는 중'
      : (rd.state === 'error' ? '재개발 정보를 불러오지 못했습니다' : '재개발 해당 없음');
    const tip = `${st.tip} · ${rdTxt}`;
    return `<span class="st-none" title="${escHtml(tip)}">-</span>`;
  }

  function refreshStationCells() {
    lastRows.forEach((r, idx) => {
      const tr = rowElByIndex(idx);
      if (!tr) return;
      const td = tr.querySelector('td.c-station');
      if (td) td.innerHTML = stationRedevCellHtml(r);
    });
  }

  function apiUrl(path) {
    return GONGSI_API + path;
  }

  async function fetchJsonApi(path) {
    const res = await fetch(apiUrl(path), { credentials: 'include', headers: { 'Accept': 'application/json' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  async function getBuildingHo(complexNumber, buildingNumber) {
    const key = `${complexNumber}|${buildingNumber}`;
    if (buildingHoCache.has(key)) {
      const cached = buildingHoCache.get(key);
      if (cached && cached.error) throw new Error(cached.error);
      return cached;
    }
    try {
      const j = await fetchJsonApi(`/front-api/v1/complex/villa/buildingHo?complexNumber=${complexNumber}&buildingNumber=${buildingNumber}`);
      const groups = Array.isArray(j && j.result) ? j.result : [];
      const hos = [];
      groups.forEach(g => (Array.isArray(g) ? g : []).forEach(h => {
        if (h && h.declaredValue && Number.isFinite(Number(h.declaredValue.price))) {
          hos.push({
            hoName: h.declaredValue.hoName || h.areaName || '',
            price: Math.round(Number(h.declaredValue.price) / 10000),   // 원 → 만원
            baseDate: h.declaredValue.baseDate || '',
            exclusiveSpace: Number(h.exclusiveSpace) || 0,
            supplySpace: Number(h.supplySpace) || 0
          });
        }
      }));
      buildingHoCache.set(key, hos);
      return hos;
    } catch (e) {
      buildingHoCache.set(key, { error: (e && e.message) ? e.message : String(e) });
      throw e;
    }
  }

  // 층 표기 해석 → 지하(B1·지하1·반지하·-1 등) / 지상 숫자 / 저·중·고 층대 / 미상
  function parseFloorSpec(floorText) {
    const raw = String(floorText == null ? '' : floorText).replace(/\s+/g, '');
    if (!raw || raw === '-' || raw === '층') return { kind: 'unknown', num: null, band: '', total: 0 };
    const parts = raw.split('/');
    const head = parts[0] || '';
    let total = 0;
    if (parts.length > 1) {
      const tm = (parts[1] || '').match(/^(\d+)/);
      if (tm) total = parseInt(tm[1], 10) || 0;
    }
    const h = head.replace(/층$/, '');
    if (/^(?:B|b|지하|지층|지|반지하|비|－|-|−)/.test(h)) {
      const nm = h.match(/(\d+)/);
      return { kind: 'under', num: nm ? parseInt(nm[1], 10) : null, band: '', total };
    }
    if (/^\d+$/.test(h)) return { kind: 'ground', num: parseInt(h, 10), band: '', total };
    if (/^(?:저|저층|하층|아래층)$/.test(h)) return { kind: 'band', num: null, band: 'low', total };
    if (/^(?:중|중층|중간층)$/.test(h)) return { kind: 'band', num: null, band: 'mid', total };
    if (/^(?:고|고층|상층|위층)$/.test(h)) return { kind: 'band', num: null, band: 'high', total };
    return { kind: 'unknown', num: null, band: '', total };
  }

  // 호명(hoName) 해석 → 지하 여부·지하 호 번호·지상 층 번호
  // 예: 지하3, 지하03, 지하101, 지01, 지101, B01, B101, 비01, 지층1, 지층B01, 1층101, 101호, 101, 1001, A201, 가동101
  function parseHoName(rawName) {
    const name = String(rawName == null ? '' : rawName).replace(/\s+/g, '');
    const out = { under: false, underNum: null, underPref: null, floor: null };
    if (!name) return out;
    const um = name.match(/^(?:지하|지층|지|비|B)(.*)$/i);
    if (um) {
      const rest = String(um[1] || '').replace(/^B(?=\d)/i, '');
      out.under = true;
      const fm = rest.match(/^0*(\d+)\s*층/);
      if (fm) {
        out.underPref = parseInt(fm[1], 10);
        out.underNum = out.underPref;
      } else {
        const dm = rest.match(/^0*(\d+)$/);
        if (dm) { out.underNum = parseInt(dm[1], 10); out.underPref = out.underNum; }
      }
      return out;
    }
    const fm = name.match(/^0*(\d+)\s*층/);
    if (fm) { out.floor = parseInt(fm[1], 10); return out; }
    const core = name.replace(/^[가-힣A-Za-z]+/, '').replace(/호$/, '');
    if (/^\d+$/.test(core)) {
      const digits = core.replace(/^0+(?=\d)/, '');
      const n = parseInt(digits, 10);
      out.floor = digits.length >= 3 ? Math.floor(n / 100) : n;
    }
    return out;
  }

  // 매물 설명 문구에서 지하·반지하·지층 긍정 단서를 찾는다 ('반지하 아님·반지하X·지하 아님·반지하 빼고' 같은 부정 표현은 먼저 지운다)
  function hasUndergroundCue(text) {
    let t = String(text == null ? '' : text);
    if (!t) return false;
    const NEG = '\\s*(?:은|는|이|가|도)?\\s*(?:아님|아닙니다|아니|아니라|아니다|아닌|없음|없다|제외|빼고|x|X|×)';
    t = t.replace(new RegExp('(?:반\\s*지\\s*하|공부\\s*반\\s*지|지\\s*하\\s*층|지\\s*층|지\\s*하)' + NEG, 'g'), ' ');
    if (/반\s*지\s*하/.test(t)) return true;
    if (/공부\s*반\s*지/.test(t)) return true;
    if (/지\s*하\s*층/.test(t)) return true;
    if (/지\s*층/.test(t)) return true;
    // '지하' 단독: 지하철·지하주차장·지하도·지하상가·지하수 등은 뺀다
    if (/지\s*하(?!\s*(?:철|주차|도로|도|상가|차|수|보관|금융|매장|층))/.test(t)) return true;
    if (/(?:^|[^가-힣A-Za-z])B\s*1\s*(?:층|\/|호)/i.test(t)) return true;
    if (/사실상\s*(?:1\s*층|일\s*층|지상)/.test(t)) return true;
    if (/실\s*1\s*층/.test(t)) return true;
    return false;
  }

  // 매물 설명에 '이 집은 지하·반지하가 아니다'라는 명시적 부정 표현이 있는지
  // 예: '반지하 아님', '반지하X', '지하 아님', '지하 없음', '1층', '지상 1층' → 저층 표기를 지상 저층대로 해석해야 한다
  function hasExplicitNotUnder(text) {
    const t = String(text == null ? '' : text);
    if (!t) return false;
    const NEG = '\\s*(?:은|는|이|가|도)?\\s*(?:아님|아닙니다|아니|아니라|아니다|아닌|없음|없다|제외|빼고|[xX×])';
    if (new RegExp('(?:반\\s*지\\s*하|공부\\s*반\\s*지|지\\s*하\\s*층|지\\s*층|지\\s*하)' + NEG).test(t)) return true;
    // '1층'·'일층'처럼 지상 1층이라고 밝힌 설명 (지하1층·B1층 같은 지하 표기는 지운 뒤에 본다)
    const grounded = t.replace(/(?:지\s*하|지\s*층|반\s*지\s*하|[Bb])\s*\d+\s*층/g, ' ');
    if (/(?:^|[^0-9가-힣A-Za-z])1\s*층/.test(grounded)) return true;
    if (/(?:^|[^0-9가-힣A-Za-z])일\s*층/.test(grounded)) return true;
    return false;
  }

  // 건물의 호별 공시가 목록에서 이 매물의 호(또는 후보 범위)를 찾는다
  function matchGongsiFromHo(hos, row) {
    if (!hos || !hos.length) return null;
    const sqm = Number(row.sqm) || 0;
    const spec = parseFloorSpec(row.floor);
    const parsed = hos.map(h => ({ h, p: parseHoName(h.hoName) }));
    // 매물 설명(row.text + 이미 받아 둔 상세 중개사 설명)에 반지하·지층 단서가 있고 층 표기가 모호하거나 지상 1층이면
    // 지하 호실을 먼저 후보로 본다 (예: '저/4층' + '환한반지하' → 지층1·지층2)
    const cachedDesc = (typeof detailDescCache !== 'undefined' && row.articleNo) ? (detailDescCache.get(row.articleNo) || '') : '';
    const mergedText = `${row.text || ''} ${cachedDesc}`;
    const underCue = hasUndergroundCue(mergedText);
    const notUnder = hasExplicitNotUnder(mergedText);
    const cueEligibleFloor = spec.kind === 'unknown' || spec.kind === 'band' || (spec.kind === 'ground' && spec.num === 1);
    // '저/N층·저층/N층·저' 는 반지하일 수 있다고 보고 본다 — 설명에 '반지하 아님·지하 아님·1층' 같은 명시적 부정 표현이 없으면
    // 건물의 지하(지층·반지하) 호실을 최우선으로 매칭하고, 지하 호실이 없거나 지하 안에 면적이 맞는 호가 없을 때만
    // 기존 지상 저층대(1~⌈N/3⌉층)로 폴백한다.
    const lowBand = spec.kind === 'band' && spec.band === 'low';
    const lowBandUnderFirst = lowBand && !notUnder;
    const cueAllowed = underCue && cueEligibleFloor && !(lowBand && notUnder);

    // 전용면적 일치 후보: 소수 둘째자리까지 같은 호 우선, 없으면 ±1.2㎡ 안에서 최근접
    function areaMatch(list) {
      if (!(sqm > 0) || !list.length) return [];
      const exact = list.filter(h => Math.abs((Number(h.exclusiveSpace) || 0) - sqm) <= 0.005);
      if (exact.length) return exact;
      const diffs = list.map(h => Math.abs((Number(h.exclusiveSpace) || 0) - sqm));
      const minDiff = Math.min.apply(null, diffs);
      if (!(minDiff <= 1.2)) return [];
      return list.filter((h, i) => diffs[i] <= minDiff + 0.25 && diffs[i] <= 1.2);
    }

    // 명확한 층(지하·지상 숫자)에 해당하는 호실 후보 목록(우선순위 순).
    // 지하 2층 이하는 호명에 층 숫자가 있는 후보(예: 지하2·B2·지2)를 먼저 보고, 없으면 지하 호 전체를 본다.
    function floorCandidateLists() {
      const lists = [];
      if (spec.kind === 'under') {
        const all = parsed.filter(x => x.p.under).map(x => x.h);
        if (spec.num != null && spec.num >= 2) {
          const pref = parsed.filter(x => x.p.under && x.p.underPref === spec.num).map(x => x.h);
          if (pref.length) lists.push(pref);
        }
        if (all.length) lists.push(all);
        return lists;
      }
      if (spec.kind === 'ground') {
        const g = parsed.filter(x => !x.p.under && x.p.floor === spec.num).map(x => x.h);
        if (g.length) lists.push(g);
      }
      return lists;
    }

    let cands = [];
    let areaMatched = false;
    let floorMatched = false;
    let floorLabel = '';
    let cueMatched = false;
    let lowUnderMatched = false;

    if (cueAllowed || lowBandUnderFirst) {
      const underHos = parsed.filter(x => x.p.under).map(x => x.h);
      const underArea = areaMatch(underHos);
      if (underArea.length) {
        cands = underArea;
        areaMatched = true;
        floorMatched = true;
        cueMatched = cueAllowed;
        lowUnderMatched = !cueAllowed;
        floorLabel = '지하';
      }
    }

    if (!cands.length && (spec.kind === 'under' || spec.kind === 'ground')) {
      floorLabel = spec.kind === 'under'
        ? (spec.num != null ? `지하${spec.num}층` : '지하')
        : `${spec.num}층`;
      const floorLists = floorCandidateLists();
      let inFloor = [];
      for (let i = 0; i < floorLists.length && !inFloor.length; i++) inFloor = areaMatch(floorLists[i]);
      if (inFloor.length) {
        cands = inFloor; areaMatched = true; floorMatched = true;
      } else {
        // 해당 층 후보 0건이거나 층 안에 같은 면적 호가 없으면 전체 호실 면적 매칭으로 폴백
        cands = areaMatch(hos);
        areaMatched = cands.length > 0;
        floorLabel = '';
      }
    } else if (!cands.length) {
      cands = areaMatch(hos);
      areaMatched = cands.length > 0;
      // 저/중/고 + 총층수: 같은 면적 후보가 2개 이상일 때만 층대로 추가 좁히기(좁힌 후보가 없으면 원래 후보 유지)
      if (spec.kind === 'band' && areaMatched && cands.length > 1 && spec.total > 0) {
        const third = Math.max(1, Math.ceil(spec.total / 3));
        let from = 1;
        let to = 0;
        if (spec.band === 'low') { from = 1; to = Math.min(spec.total, third); }
        else if (spec.band === 'high') { from = Math.max(1, spec.total - third + 1); to = spec.total; }
        else { from = Math.max(2, third); to = Math.min(spec.total - 1, spec.total - third + 1); }
        if (from <= to) {
          // 지하 호실은 위에서 '지하 우선 매칭'으로 먼저 봤다 — 여기까지 왔다면 지하 호실이 없거나 지하 안에 면적이 맞는 호가 없었다는 뜻이라
          // 지상 1~⌈N/3⌉층만으로 좁힌다 (중·고층대는 기존처럼 지상층만)
          const narrowed = cands.filter(h => {
            const p = parseHoName(h.hoName);
            return !p.under && p.floor != null && p.floor >= from && p.floor <= to;
          });
          if (narrowed.length) {
            cands = narrowed;
            floorMatched = true;
            floorLabel = spec.band === 'low'
              ? `저층대 1~${to}층`
              : (spec.band === 'high' ? '고층대' : '중층대') + ` ${from}~${to}층`;
          }
        }
      }
    }
    if (!cands.length) cands = hos.slice();

    const prices = Array.from(new Set(cands.map(h => Number(h.price)))).filter(n => n > 0).sort((a, b) => a - b);
    if (!prices.length) return null;
    const names = Array.from(new Set(cands.map(h => h.hoName).filter(Boolean)));
    const nameList = names.slice(0, 6).join('·') + (names.length > 6 ? ' 외' : '');
    const exSpaces = Array.from(new Set(cands.map(h => Number(h.exclusiveSpace) || 0).filter(n => n > 0)));
    const areaTxt = exSpaces.length === 1 ? ` · 전용 ${exSpaces[0]}㎡` : '';
    const rawDate = (cands.find(h => h.baseDate) || {}).baseDate || '';
    const baseTxt = rawDate ? rawDate.replace(/-/g, '.') : '2026.1.1';

    if (prices.length === 1) {
      const how = cueMatched
        ? '매물설명 반지하 단서 → 지하 호실·전용면적 일치'
        : (lowUnderMatched
            ? '저층 → 지하 호실 우선·전용면적 일치'
            : ((floorMatched && floorLabel)
                ? `층(${floorLabel})·전용면적 일치`
                : (cands.length === 1 ? '전용면적 일치' : '동일 면적 호 공시가 동일')));
      return {
        price: prices[0], min: prices[0], max: prices[0], exact: true, prefix: '',
        hoNames: names,
        basis: `${baseTxt} 공시가 ${formatGongsiManwon(prices[0])}원 · ${nameList}호 (${how}${areaTxt})`
      };
    }
    const min = prices[0];
    const max = prices[prices.length - 1];
    const why = cueMatched
      ? '지하 호실 후보 여럿'
      : (lowUnderMatched
          ? '저층 → 지하 호실 후보 여럿'
          : (floorMatched ? '같은 층·면적 후보 여럿' : (areaMatched ? '층 미표기 등' : '전용면적 일치하는 호 없음')));
    return {
      price: max, min, max, exact: false, prefix: '~',
      hoNames: names,
      basis: `호 특정 불가(${why}) · 후보 ${names.length}세대 공시가 ${formatGongsiManwon(min)}~${formatGongsiManwon(max)} 중 최고 기준 (${nameList}호${areaTxt})`
    };
  }

  function rowElByIndex(idx) {
    const panel = document.getElementById('custom-villa-panel');
    if (!panel) return null;
    return panel.querySelector(`tr.villa-row[data-idx="${idx}"]`);
  }

  function refreshGongsiCells(articleNo) {
    lastRows.forEach((r, idx) => {
      if (r.articleNo !== articleNo) return;
      const tr = rowElByIndex(idx);
      if (!tr) return;
      const td = tr.querySelector('td.c-gongsi');
      if (td) td.innerHTML = gongsiCellHtml(r);
      refreshRowTip(tr, r);
    });
    updateGongsiButtons();
  }

  function refreshTagCells(articleNo) {
    lastRows.forEach((r, idx) => {
      if (r.articleNo !== articleNo) return;
      const tr = rowElByIndex(idx);
      if (!tr) return;
      const v = getVirtualInfo(r);
      tr.classList.toggle('v1f', !!v.isVirtual1F);
      refreshRowTip(tr, r);
      const td = tr.querySelector('td.c-floor');
      if (td) td.innerHTML = formatFloorCell(r);
      const tdSt = tr.querySelector('td.c-station');
      if (tdSt) tdSt.innerHTML = stationRedevCellHtml(r);
    });
  }

  // 상세 페이지 HTML에서 방·욕실 수 추출 — 구조화 필드(roomCount·bathRoomCount) 우선, 없으면 '방수/욕실수 3/1개' 문구 → 중개사 설명
  function extractRoomsBathFromDetailHtml(html, desc) {
    const s = String(html || '');
    let rooms = 0, baths = 0;
    const rm = s.match(/\\?"roomCount\\?"\s*:\s*"?(\d+)"?/);
    const bm = s.match(/\\?"bathRoomCount\\?"\s*:\s*"?(\d+)"?/);
    if (rm) rooms = parseInt(rm[1], 10) || 0;
    if (bm) baths = parseInt(bm[1], 10) || 0;
    if (!(rooms > 0)) {
      const plain = s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      const lbl = plain.match(/방\s*수\s*\/\s*욕실\s*수\s*(\d+)\s*\/\s*(\d+)\s*개?/);
      if (lbl) {
        rooms = parseInt(lbl[1], 10) || 0;
        if (!(baths > 0)) baths = parseInt(lbl[2], 10) || 0;
      }
    }
    if (rooms > 0 && baths > 0) return `${rooms}/${baths}`;
    if (rooms > 0) return `${rooms}/-`;
    if (desc) {
      const fromDesc = extractRoomsBath(desc);
      if (fromDesc && fromDesc !== '-') return fromDesc;
    }
    return '';
  }

  // 표 행의 방/욕실 수가 '-' 이거나 욕실이 '-' (N/-) 일 때 상세 페이지에서 읽은 값으로 채운다
  function backfillRoomsBath(articleNo, value) {
    if (!articleNo || !value || value === '-') return;
    const parts = String(value).split('/');
    const newRooms = parseInt(parts[0], 10) || 0;
    const newBath = (parts[1] && parts[1] !== '-') ? (parseInt(parts[1], 10) || 0) : 0;
    if (!(newRooms > 0)) return;
    let touched = false;
    const upd = (r) => {
      if (!r || r.articleNo !== articleNo) return;
      const cur = String(r.roomsBath || '-');
      const m = cur.match(/^(\d+)\/(\d+|-)$/);
      const curRooms = m ? (parseInt(m[1], 10) || 0) : 0;
      const curBath = (m && m[2] !== '-') ? (parseInt(m[2], 10) || 0) : 0;
      let out = '';
      if (!(curRooms > 0)) out = `${newRooms}/${newBath > 0 ? newBath : '-'}`;
      else if (!(curBath > 0) && newBath > 0 && curRooms === newRooms) out = `${curRooms}/${newBath}`;
      if (!out || out === cur) return;
      r.roomsBath = out;
      touched = true;
    };
    auto25Map.forEach(upd);
    lastRows.forEach(upd);
    if (!touched) return;
    lastRows.forEach((r, idx) => {
      if (r.articleNo !== articleNo) return;
      const tr = rowElByIndex(idx);
      const td = tr && tr.querySelector('td.c-room');
      if (td) td.innerHTML = escHtml(r.roomsBath);
    });
  }

  async function loadDetailDescription(articleNo) {
    if (!articleNo || (detailDescCache.has(articleNo) && detailMetaCache.has(articleNo))) return;
    try {
      const res = await fetch(apiUrl(`/articles/${articleNo}`), { credentials: 'include' });
      if (!res.ok) return;
      const html = await res.text();
      captureDetailMeta(articleNo, html);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      let node = doc.querySelector('[data-sentry-component="ArticleRealtorDescription"]');
      if (!node) node = doc.querySelector('span[class*="description"]');
      const desc = node ? (node.textContent || '').replace(/\s+/g, ' ').trim() : '';
      detailDescCache.set(articleNo, desc);
      // 빌라류 근린생활시설(근생) 단서가 상세 설명·용도 필드(buildingUse)에서 확인되면 표에서 뺀다 — 6개 버튼 공통
      if (auto25Mode) {
        const geunDesc = desc + ' ' + extractUseTypeFromDetailHtml(html);
        let geunHidden = false;
        auto25Map.forEach(rr => {
          if (geunHidden) return;
          if (rr.articleNo === articleNo && !auto25Hidden.has(articleNo) && villaGeunsaengCue(rr, geunDesc)) { auto25Hidden.add(articleNo); geunHidden = true; }
        });
        if (geunHidden) rerenderAuto25();
      }
      const roomsBathDetail = extractRoomsBathFromDetailHtml(html, desc);
      if (roomsBathDetail) backfillRoomsBath(articleNo, roomsBathDetail);
      if (desc) refreshTagCells(articleNo);
    } catch (e) { /* 상세 설명은 보조 정보라 실패해도 무시 */ }
  }

  // 유형1 후보의 상세 중개사 설명(ArticleRealtorDescription)을 읽어 위장·부분매매 단서를 확인 — 없으면 ''
  async function ensureType1DetailCheck(r) {
    if (!r || !r.articleNo) return '';
    if (!detailDescCache.has(r.articleNo)) {
      await loadDetailDescription(r.articleNo);
      await sleep(180 + Math.random() * 180);
    }
    return type1FakeDetailCue(detailDescCache.get(r.articleNo) || '');
  }

  async function lookupGongsiForArticle(articleNo, rowHint) {
    if (!articleNo) return;
    const cached = gongsiCache.get(articleNo);
    if (cached && (cached.status === 'loading' || cached.status === 'done' || cached.status === 'none')) return;
    const row = rowHint || lastRows.find(r => r.articleNo === articleNo);
    if (!row) return;

    gongsiCache.set(articleNo, { status: 'loading' });
    refreshGongsiCells(articleNo);

    let result;
    try {
      // 상세 페이지의 중개사 설명(전체 텍스트)을 먼저 확보 — 반지하 단서 매칭·실1층/공부반지 뱃지에 함께 사용
      await loadDetailDescription(articleNo);
      const meta = detailMetaCache.get(articleNo) || {};
      const tax = await fetchJsonApi(`/front-api/v1/article/tax?articleNumber=${articleNo}`);
      const info = (tax && tax.result && tax.result.articleInfo) || {};
      // complexNumber 는 tax 응답 우선, 없으면 상세 HTML dehydrated state(key) 값 — pyeongTypeNumber 는 상세 HTML 에서만 온다
      const complexNumber = Number(info.complexNumber) || Number(meta.complexNumber) || 0;
      const pyeongTypeNumber = Number(info.pyeongTypeNumber) || Number(meta.pyeongTypeNumber) || 0;
      const buildingNumber = info.buildingNumber;
      if (!complexNumber || !buildingNumber) {
        result = { status: 'none', reason: '네이버부동산에 이 매물의 단지·호별 공시가 정보가 없습니다(빌라/연립 단독 매물 등)' };
      } else {
        const hos = await getBuildingHo(complexNumber, buildingNumber);
        const m = matchGongsiFromHo(hos, row);
        result = m
          ? Object.assign({ status: 'done' }, m)
          : { status: 'none', reason: '이 건물의 호별 공시가가 네이버부동산에 등록되어 있지 않습니다' };
      }
      // 공시가 '없음' 빌라류(A05·A06·A07·C02)만 같은 건물·전용면적 과거 매매 실거래를 참고로 붙인다 (공시가가 있으면 추가 요청 0회)
      if (result.status === 'none') await attachPastDealForNoneRow(row, result, complexNumber, pyeongTypeNumber);
    } catch (e) {
      result = { status: 'error', error: (e && e.message) ? e.message : '조회 실패' };
    }
    gongsiCache.set(articleNo, result);
    // 자동 순회 모드: 공시가 결과가 나온 즉시 130% 초과면 표에서 조용히 제거(깜빡임 없이)
    if (auto25Mode) applyAuto25Filter(row);
    refreshGongsiCells(articleNo);

    // 과다 요청 방지: 건당 0.4~0.8초 간격
    await sleep(400 + Math.random() * 400);

    // 자동 순회 모드: 공시가 비율이 130%를 넘으면 표에서 자동 제외
    if (auto25Mode) applyAuto25Filter(row);
  }

  function gongsiSettled(articleNo) {
    const g = gongsiCache.get(articleNo);
    return !!(g && (g.status === 'done' || g.status === 'none'));
  }

  function updateGongsiButtons() {
    const btn = document.getElementById('btn-gongsi-all');
    const prog = document.getElementById('villa-gongsi-progress');
    const total = lastRows.length;
    const looked = lastRows.filter(r => r.articleNo && gongsiSettled(r.articleNo)).length;

    if (btn) {
      if (gongsiRunning) {
        btn.textContent = gongsiStop ? '중지 중…' : `■ 중지 (${gongsiProgress.done}/${gongsiProgress.total})`;
        btn.style.background = '';
        btn.className = 'vp-btn vp-btn-stop';
      } else {
        const allSettled = total > 0 && lastRows.filter(r => r.articleNo).every(r => gongsiSettled(r.articleNo));
        btn.textContent = allSettled ? '공시가 다시 조회' : '공시가 순차조회';
        btn.style.background = '';
        btn.className = allSettled ? 'vp-btn vp-btn-secondary' : 'vp-btn vp-btn-primary';
      }
    }
    if (prog) {
      if (auto25Running || (auto25Mode && auto25Progress.done)) {
        prog.style.display = '';
        prog.textContent = auto25ProgressLine();
      } else if (gongsiRunning) {
        const pct = gongsiProgress.total ? Math.round(gongsiProgress.done / gongsiProgress.total * 100) : 0;
        prog.style.display = '';
        prog.textContent = `공시가 조회 중 ${gongsiProgress.done}/${gongsiProgress.total} (${pct}%) · 건당 0.4~0.8초 간격`;
      } else if (looked > 0) {
        prog.style.display = '';
        prog.textContent = `공시가 조회 ${looked}/${total}건 완료`;
      } else {
        prog.style.display = 'none';
        prog.textContent = '';
      }
    }
    updateAuto25UI();
  }

  async function runAllGongsi() {
    if (gongsiRunning) {
      gongsiStop = true;
      updateGongsiButtons();
      return;
    }
    const withArticle = lastRows.filter(r => r.articleNo);
    const allSettled = withArticle.length > 0 && withArticle.every(r => gongsiSettled(r.articleNo));
    if (allSettled) {
      withArticle.forEach(r => gongsiCache.delete(r.articleNo));
      if (auto25Mode) {
        auto25Hidden.clear();
        renderPanel(Array.from(auto25Map.values()));
      } else {
        renderPanel(cachedRawRows);
      }
    }
    const targets = lastRows.filter(r => r.articleNo && !r.type1 && !gongsiSettled(r.articleNo));
    if (!targets.length) return;

    gongsiRunning = true;
    gongsiStop = false;
    gongsiProgress = { done: 0, total: targets.length };
    updateGongsiButtons();

    let done = 0;
    for (const t of targets) {
      if (gongsiStop) break;
      await lookupGongsiForArticle(t.articleNo, t);
      if (auto25Mode) applyAuto25Filter(t);
      done++;
      gongsiProgress = { done, total: targets.length };
      updateGongsiButtons();
    }
    gongsiRunning = false;
    gongsiStop = false;
    if (auto25Mode && !auto25Running) rerenderAuto25();
    updateGongsiButtons();
  }

  // ── 지역 자동 순회 (서울·인천·경기) ─────────────────────
  function auto25RangeParam(v) {
    if (!v) return undefined;
    const m = String(v).trim().match(/^(\d+)?\s*-\s*(\d+)?$/);
    if (!m) return undefined;
    const min = m[1] ? Number(m[1]) : undefined;
    const max = m[2] ? Number(m[2]) : undefined;
    return (min == null && max == null) ? undefined : { min, max };
  }

  function auto25ListParam(v) {
    if (!v) return [];
    return String(v).split(/[-~,]/).map(s => s.trim()).filter(Boolean);
  }

  // 수도권 3개 버튼(서울·경기·인천) 고정 필터 — 화면 URL 필터와 상관없이 항상 이 값으로 조회한다.
  //  매매(A1) · 빌라=연립 A05·다세대 A06·도시형생활주택 A07·빌라 C02 · 재개발 F01 · 단독/다가구 C03 · 전원주택 C04 · 상가주택 D05
  //  매매가 1억 5,000만 원 이하(METRO_FIXED_MAX_PRICE_MAN = 15000) · 사용승인일 10년 이상(approvalElapsedYear min 10 = 경과연수 10년 이상)
  function buildAuto25Filter() {
    return {
      tradeTypes: ['A1'],
      realEstateTypes: METRO_FIXED_TYPES.slice(),
      dealPrice: { max: METRO_FIXED_PRICE_WON },
      approvalElapsedYear: { min: METRO_MIN_APPROVAL_ELAPSED_YEAR }
    };
  }

  // 수도권 3개 버튼 행 준비: 고정 조건 표시 + 단독/다가구·전원주택·상가주택·재개발 행은 토지 평당가 기준(type1) 행으로 바꾼다
  function prepareMetroFixedRow(r) {
    if (!r) return false;
    r.metroFixed = true;
    r.priceCapManwon = Math.round(METRO_FIXED_PRICE_WON / 10000);
    const rt = String(r.realEstateType || '').toUpperCase();
    if (METRO_LAND_TYPES.indexOf(rt) >= 0) {
      r.type1 = true;
      const ls = landSaleFromRow(r);
      if (!ls.ok) return false;   // 전유부 보정 불가·층/호실 부분 매매는 표시하지 않는다
      if (!(ls.landSqm > 0)) return false;
      r.landAreaSqm = ls.landSqm;
      r.pyeong = +(ls.landSqm / 3.305785).toFixed(1);
      if (!(r.pyeong > 0)) return false;
      r.perPyeong = Math.round(r.priceManwon / r.pyeong);
      r.type1Kind = type1KindOfRow(r);
      r.landShareNote = ls.note || '';
    }
    return true;
  }

  function auto25RowFromItem(item, guName, sido) {
    if (!item) return null;
    // 목록 응답 항목은 { representativeArticleInfo, duplicatedArticleInfo } 묶음 형태
    const info = item.representativeArticleInfo || item;
    const articleNo = info.articleNumber != null ? String(info.articleNumber) : '';
    if (!articleNo) return null;

    const pi = info.priceInfo || {};
    const priceWon = Number(pi.dealPrice != null ? pi.dealPrice : (info.dealPrice != null ? info.dealPrice : 0)) || 0;
    const priceManwon = Math.round(priceWon / 10000);
    if (!(priceManwon > 0)) return null;

    const si = info.spaceInfo || {};
    const exclusiveSqm = Number(si.exclusiveSpace != null ? si.exclusiveSpace : (si.exclusiveArea != null ? si.exclusiveArea : 0)) || 0;
    const landSqm = Number(si.landSpace) || 0;
    const floorSqm = Number(si.floorSpace) || 0;
    const supplySqm = Number(si.supplySpace) || 0;
    const contractSqm = Number(si.contractSpace) || 0;
    const sqm = exclusiveSqm > 0 ? exclusiveSqm : (floorSqm > 0 ? floorSqm : (landSqm > 0 ? landSqm : (supplySqm > 0 ? supplySqm : contractSqm)));
    const pyeong = sqm > 0 ? +(sqm / 3.305785).toFixed(1) : 0;
    if (!(pyeong > 0)) return null;
    const perPyeong = Math.round(priceManwon / pyeong);

    const detail = info.articleDetail || {};
    const fd = detail.floorDetailInfo || {};

    // 층 표기: 목록 카드와 같은 형태(예: 2/2층 · 중층 · 저/4층)
    let floor = '-';
    const fRaw = detail.floorInfo;
    if (typeof fRaw === 'string' && fRaw.trim()) {
      const ft = fRaw.trim();
      floor = /층$/.test(ft) ? ft : `${ft}층`;
    } else if (fd && typeof fd === 'object') {
      const target = (fd.targetFloor != null && fd.targetFloor !== '') ? String(fd.targetFloor) : '';
      const total = (fd.totalFloor != null && fd.totalFloor !== '') ? String(fd.totalFloor)
        : ((fd.groundTotalFloor != null && fd.groundTotalFloor !== '') ? String(fd.groundTotalFloor) : '');
      if (target && total) floor = `${target}/${total}층`;
      else if (fd.floorHeightType) floor = `${fd.floorHeightType}층`;
      else if (target) floor = `${target}층`;
    }

    // 연식(2자리 연도) — buildingConjunctionDate(YYYYMMDD) 또는 approvalElapsedYear(경과연수)
    const bi = info.buildingInfo || {};
    let yearBuilt = '-';
    const elapsedRaw = (bi.approvalElapsedYear != null ? bi.approvalElapsedYear : detail.approvalElapsedYear);
    const elapsedNum = Number(elapsedRaw);
    const approvalElapsedYear = (elapsedRaw != null && elapsedRaw !== '' && Number.isFinite(elapsedNum)) ? elapsedNum : null;
    const ymd = bi.buildingConjunctionDate || bi.useApprovalDate || detail.useApprovalDate || info.useApprovalDate || detail.buildingConjunctionDate || '';
    const ym = String(ymd).match(/(?:19|20)\d{2}/);
    if (ym) {
      yearBuilt = ym[0].slice(2);
    } else if (approvalElapsedYear != null) {
      yearBuilt = String((new Date().getFullYear() - approvalElapsedYear) % 100).padStart(2, '0');
    }

    const text = [info.articleName, info.complexName, info.nonComplexBuildingName, detail.articleFeatureDescription, detail.floorInfo]
      .filter(Boolean).map(String).join(' ').replace(/\s+/g, ' ').trim();
    const featureDesc = String(detail.articleFeatureDescription || '').replace(/\s+/g, ' ').trim();
    const v1 = detectVirtualFirstFloor(text);

    // 방/욕: 항목에 필드가 있으면 그대로, 없으면 카드 텍스트에서 추출(DOM 수집과 같은 기준)
    let roomsBath = '-';
    const rc = info.roomCount != null ? info.roomCount : detail.roomCount;
    const bc = info.bathRoomCount != null ? info.bathRoomCount : detail.bathRoomCount;
    if (rc != null || bc != null) roomsBath = `${rc != null ? rc : '-'}/${bc != null ? bc : '-'}`;
    else roomsBath = extractRoomsBath(text);

    // 이 목록 API의 dongName은 '1동' 같은 건물 동 이름일 수 있어 주소의 행정동(sector, 예: 혜화동)을 우선한다
    const addr = info.address || {};
    // 위치 좌표(실측: representativeArticleInfo.address.coordinates — xCoordinate=경도, yCoordinate=위도)
    const coords = addr.coordinates || {};
    const latNum = Number(coords.yCoordinate);
    const lngNum = Number(coords.xCoordinate);
    const lat = (Number.isFinite(latNum) && latNum !== 0) ? latNum : null;
    const lng = (Number.isFinite(lngNum) && lngNum !== 0) ? lngNum : null;
    let dongRaw = addr.sector ? String(addr.sector).trim() : '';
    if (!/(동|가)$/.test(dongRaw)) {
      const dn = String(info.dongName || '').trim();
      dongRaw = /(동|가)$/.test(dn) ? dn : (dongRaw || dn);
    }
    const dong = dongRaw || '-';

    // 매물 유형(실측 코드: A05 연립·A06 다세대·A07 도생·C02 빌라·F01 재개발·C03 단독/다가구·C04 전원주택·D05 상가주택)
    const rt = String(info.realEstateType || (info.type && info.type.realEstateType) || '').toUpperCase();
    // 용도 필드(건축물용도 buildingUse · buildingPrincipalUse) — 빌라류 근린생활시설(근생) 단서 판정에 쓴다 (없으면 '')
    const useType = [info.buildingUse, info.buildingPrincipalUse, (info.buildingInfo || {}).buildingUse, (info.buildingInfo || {}).buildingPrincipalUse, detail.buildingUse, detail.buildingPrincipalUse].filter(Boolean).map(String).join(' ').replace(/\s+/g, ' ').trim();
    // 층 정보: targetFloor(부분 매매 판별) · totalFloor(총 층수)
    const targetFloor = (fd && fd.targetFloor != null) ? String(fd.targetFloor).trim() : '';
    const totalFloorRaw = (fd && fd.totalFloor != null && fd.totalFloor !== '') ? fd.totalFloor
      : ((fd && fd.groundTotalFloor != null && fd.groundTotalFloor !== '-' && fd.groundTotalFloor !== '') ? fd.groundTotalFloor : 0);
    const totalFloor = Number(totalFloorRaw) || 0;

    return {
      id: articleNo,
      guName,
      sido: sido || '',
      dong: `${guName} ${dong}`,
      dongShort: dong,
      rankDong: dong,
      pyeong,
      perPyeong,
      priceManwon,
      floor,
      lat,
      lng,
      yearBuilt,
      roomsBath,
      isVirtual1F: v1.isVirtual1F,
      virtual1FTag: v1.tag,
      virtual1FCues: v1.cues,
      sqm,
      exclusiveSqm,
      landSqm,
      floorSqm,
      supplySqm,
      contractSqm,
      realEstateType: rt,
      approvalElapsedYear,
      targetFloor,
      totalFloor,
      landShareNote: '',
      buildingType: info.buildingType || (info.articleDetail && info.articleDetail.buildingType) || '',
      useType,
      articleName: info.articleName || '',
      featureDesc,
      articleNo,
      text,
      el: null,
      fromAuto25: true
    };
  }

  function auto25RowRatioDone(r) {
    const g = r && r.articleNo ? gongsiCache.get(r.articleNo) : null;
    if (!g || g.status !== 'done' || !(g.price > 0)) return 0;
    return r.priceManwon / g.price * 100;
  }

  function auto25VisibleRows() {
    const out = [];
    if (auto25Program === 'seoulgap') {   // 서울 갭 1억↓: 표에 담긴 행은 이미 실거래추정 -30%↓ 선필터 · 전세 승계 + 갭 1억 이하 확인을 마쳤고, 공시가 비율 130% 초과는 숨긴다
      auto25Map.forEach((r, no) => {
        if (auto25Hidden.has(no)) return;
        if (auto25RowRatioDone(r) > AUTO25_MAX_RATIO) return;   // 실조회 공시가 비율 130% 초과는 표에 넣지 않음 (공시가 없음·조회 전 0 은 통과)
        out.push(r);
      });
      return out;
    }
    const type1 = auto25Program === 'type1';
    auto25Map.forEach((r, no) => {
      if (auto25Hidden.has(no)) return;
      if (type1) {
        if (!type1PreFilterPass(r)) return; // 단독·다가구: 토지 평당가 조건 미달은 표에 넣지 않음
        out.push(r);
        return;
      }
      if (!auto25PreFilterPass(r)) return; // 10평 미만 · 실거래추정 -30% 이하 아님 · 표본 부족은 표에 넣지 않음
      if (auto25RowRatioDone(r) > AUTO25_MAX_RATIO) return; // 130% 초과는 표에 넣지 않음 (숨김 목록 등록은 applyAuto25Filter가 담당)
      out.push(r);
    });
    return out;
  }

  function auto25ProgressLine() {
    const p = auto25Progress;
    const count = auto25VisibleRows().length;
    if (auto25Running) return `${p.idx}/${p.total} ${p.name} · ${count}건`;
    if (auto25Mode && p.done && !p.stopped) return `${p.progressLabel} 완료 · ${count}건`;
    if (auto25Mode && p.stopped) return `중지 · ${p.idx}/${p.total} ${p.name} · ${count}건`;
    return '';
  }

  function auto25PctValue() {
    const p = auto25Progress;
    if (auto25Running) {
      const raw = Math.floor((p.idx - 1 + auto25CurRatio) / p.total * 100);
      return Math.max(0, Math.min(99, raw));
    }
    if (auto25Mode && p.stopped) {
      const raw = Math.floor((p.idx - 1 + auto25CurRatio) / p.total * 100);
      return Math.max(0, Math.min(100, raw));
    }
    if (auto25Mode && p.done && !p.stopped) return 100;
    return null;
  }

  // ── ▶ 이어서 재개 (■ 중지 후 같은 버튼으로 이어서 조회) ──
  //  조기 중지(stoppedEarly) 시 auto25Resume = { program, region, nextIdx, total, progressLabel } 를 저장한다.
  //  nextIdx 는 다시 시작할 0-based 구 인덱스 — 그 구를 끝까지 마치지 못했으면 그 구(i), 마친 뒤 다음 구로 넘어가기 전에 멈췄으면 i + 1.
  function auto25ResumeMatches(program, regionKey) {
    if (!auto25Resume) return false;
    if (auto25Resume.program !== program) return false;
    if (program === 'metro' && auto25Resume.region !== regionKey) return false;
    return auto25Resume.nextIdx >= 0 && auto25Resume.nextIdx < auto25Resume.total;
  }

  function auto25ResumeButtonText(r) {
    return `▶ 이어서 (${r.nextIdx + 1}/${r.total})`;
  }

  function auto25ResumeTip(r) {
    return `멈춘 ${r.nextIdx + 1}/${r.total} 지점부터 이어서 조회`;
  }

  // 헤더 ▶ 이어서 버튼 — 저장된 프로그램(metro 는 지역, type1·type3 는 유형 모드)으로 이어서 실행
  function resumeAuto25() {
    if (auto25Running || !auto25Resume) return null;
    const r = auto25Resume;
    if (r.program === 'metro') return runAuto25(r.region, { resume: true });
    if (r.program === 'seoulgap') return runSeoulGap({ resume: true });
    return runTypeAuto(r.program, { resume: true });
  }

  function updateAuto25UI() {
    const pctEl = document.getElementById('villa-auto25-pct');
    if (pctEl) {
      const pct = auto25PctValue();
      if (pct == null) { pctEl.style.display = 'none'; pctEl.textContent = ''; }
      else { pctEl.style.display = ''; pctEl.textContent = `${pct}%`; }
    }
    const stopBtn = document.getElementById('btn-stop-auto25');
    if (stopBtn) stopBtn.style.display = auto25Running ? '' : 'none';
    // 헤더 ▶ 이어서(#villa-auto25-resume) — ■ 중지 자리(진행줄 옆)에 조기 중지 상태(!auto25Running && auto25Resume)일 때만 보인다
    const resumeBtn = document.getElementById('villa-auto25-resume');
    if (resumeBtn) {
      const showResume = !auto25Running && !!auto25Resume && auto25Resume.nextIdx < auto25Resume.total;
      resumeBtn.style.display = showResume ? '' : 'none';
      if (showResume) {
        const tip = auto25ResumeTip(auto25Resume);
        resumeBtn.title = tip;
        resumeBtn.setAttribute('data-villa-tip', tip);
      }
    }
    const gongsiBtn = document.getElementById('btn-gongsi-all');
    if (gongsiBtn) gongsiBtn.style.display = (auto25Running || (auto25Mode && auto25Program === 'type1')) ? 'none' : '';
    REGION_KEYS.forEach(key => {
      const region = REGION_SETS[key];
      const btnEl = document.getElementById(region.btnId);
      if (!btnEl) return;
      if (auto25Running && auto25Region === key) {
        btnEl.textContent = '■ 중지';
        btnEl.style.background = '#dc2626';
        btnEl.style.color = '#ffffff';
        btnEl.style.border = '1.5px solid #dc2626';
      } else {
        // 조기 중지된 바로 그 버튼만 ▶ 이어서 (k/N) 로 바뀐다 — 다른 버튼은 기존 텍스트(누르면 처음부터 새로 시작)
        btnEl.textContent = (!auto25Running && auto25ResumeMatches('metro', key)) ? auto25ResumeButtonText(auto25Resume) : region.btnText;
        btnEl.style.background = '#ffffff';
        btnEl.style.color = '#02a84c';
        btnEl.style.border = '1.5px solid #03c75a';
      }
    });
    const gapBtnEl = document.getElementById('custom-villa-gap');
    if (gapBtnEl) {
      if (auto25Running && auto25Program === 'seoulgap') {
        gapBtnEl.textContent = '■ 중지';
        gapBtnEl.style.background = '#dc2626';
        gapBtnEl.style.color = '#ffffff';
        gapBtnEl.style.border = '1.5px solid #dc2626';
      } else {
        gapBtnEl.textContent = (!auto25Running && auto25ResumeMatches('seoulgap', 'seoulgap')) ? auto25ResumeButtonText(auto25Resume) : SEOUL_GAP_NAME;
        gapBtnEl.style.background = '#ffffff';
        gapBtnEl.style.color = '#02a84c';
        gapBtnEl.style.border = '1.5px solid #03c75a';
      }
    }
    const typeBtns = [
      { key: 'type3', id: 'custom-villa-type3', text: TYPE3_NAME },
      { key: 'type1', id: 'custom-villa-type1', text: TYPE1_NAME }
    ];
    typeBtns.forEach(t => {
      const el = document.getElementById(t.id);
      if (!el) return;
      if (auto25Running && auto25Program === t.key) {
        el.textContent = '■ 중지';
        el.style.background = '#dc2626';
        el.style.color = '#ffffff';
        el.style.border = '1.5px solid #dc2626';
      } else {
        el.textContent = (!auto25Running && auto25ResumeMatches(t.key, t.key)) ? auto25ResumeButtonText(auto25Resume) : t.text;
        el.style.background = '#ffffff';
        el.style.color = '#02a84c';
        el.style.border = '1.5px solid #03c75a';
      }
    });
    const prog = document.getElementById('villa-gongsi-progress');
    if (prog && (auto25Running || auto25Mode)) {
      const line = auto25ProgressLine();
      if (line) { prog.style.display = ''; prog.textContent = line; }
    }
  }

  function rerenderAuto25() {
    renderPanel(auto25VisibleRows());
  }

  function applyAuto25Filter(r) {
    if (!auto25Mode || !r || !r.articleNo) return;
    if (auto25Program === 'type1') return;
    if (auto25Hidden.has(r.articleNo)) return;
    if (auto25RowRatioDone(r) > AUTO25_MAX_RATIO) {
      auto25Hidden.add(r.articleNo);
      rerenderAuto25();
    }
  }

  async function fetchAuto25District(gu, filterBase) {
    const out = [];
    let lastInfo = [];
    let seed = '';
    let pageToken = '';
    for (let page = 0; page < 80; page++) {
      if (auto25Stop) break;
      const paging = { size: 30, userChannelType: 'PC', articleSortType: 'DATE_DESC' };
      if (page === 0) {
        paging.lastInfo = [];
      } else {
        if (seed) paging.seed = seed;
        if (pageToken) paging.pageToken = pageToken;
        else paging.lastInfo = lastInfo;
      }
      const body = {
        filter: Object.assign({}, filterBase, { legalDivisionNumbers: [gu.code], legalDivisionType: 'GUN' }),
        articlePagingRequest: paging
      };
      const res = await fetch(apiUrl('/front-api/v1/article/legalDivisionArticleList'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      const result = (j && j.result) || {};
      const list = Array.isArray(result.list) ? result.list : [];
      out.push.apply(out, list);
      if (!seed && result.seed) seed = result.seed;
      if (!result.hasNextPage) break;
      pageToken = result.nextPageToken || '';
      lastInfo = Array.isArray(result.lastInfo) ? result.lastInfo : [];
      if (!pageToken && !lastInfo.length) break;
      await sleep(300 + Math.random() * 300);
    }
    return out;
  }

  async function runAuto25(regionKey, opts) {
    const key = REGION_SETS[regionKey] ? regionKey : 'seoul';
    if (auto25Running && auto25Region === key) { auto25Stop = true; updateAuto25UI(); return; }
    if (auto25Running) {
      // 다른 지역으로 전환: 진행 중인 순회를 안전하게 멈춘 뒤 새로 시작
      auto25Stop = true;
      updateAuto25UI();
      for (let i = 0; i < 100 && auto25Running; i++) await sleep(100);
      if (auto25Running) { auto25Session++; auto25Running = false; }
    }

    const region = REGION_SETS[key];
    // ▶ 이어서 재개 — opts.resume 이거나, 진행 중이 아니고 저장된 중지 지점이 바로 이 서울·경기·인천 버튼일 때
    //  표(auto25Map)·공시가 캐시·숨김 목록(auto25Hidden)을 그대로 두고 nextIdx 구부터 이어서 조회한다
    const wantResume = !!(opts && opts.resume) || (!opts && !auto25Running && auto25ResumeMatches('metro', key));
    const canResume = wantResume && auto25ResumeMatches('metro', key);
    const startIdx = canResume ? auto25Resume.nextIdx : 0;
    const mySession = ++auto25Session;
    auto25Region = key;
    auto25Program = 'metro';
    auto25Mode = true;
    auto25Running = true;
    auto25Stop = false;
    if (!canResume) {
      auto25Map.clear();
      auto25Hidden.clear();
    }
    auto25Resume = null;   // 저장 지점은 여기서 소비한다 — 완주하거나 다른 버튼을 새로 누르면 초기화
    auto25Progress = canResume
      ? { idx: startIdx + 1, name: region.units[startIdx] ? region.units[startIdx].name : '', total: region.units.length, done: false, stopped: false, progressLabel: region.progressLabel }
      : { idx: 0, name: '', total: region.units.length, done: false, stopped: false, progressLabel: region.progressLabel };
    auto25CurRatio = 0;
    let lastCompleted = startIdx - 1;   // 끝까지 마친 마지막 구 인덱스 — 조기 중지 뒤 이어서 시작할 곳은 lastCompleted + 1

    if (gongsiRunning) {
      gongsiStop = true;
      for (let i = 0; i < 20 && gongsiRunning; i++) await sleep(100);
    }
    if (mySession !== auto25Session) return;

    if (isMinimized) setMinimized(false);
    pickedInfo = '';
    rerenderAuto25();
    updateAuto25UI();

    // 사전 필터(10평 이상 · 실거래추정가 대비 -30% 이하)에는 실거래 통계가 필요하다 — 첫 구를 조회하기 전에 한 번 받아 둔다
    if (!rhData) { try { await ensureRhData(); } catch (e) { /* 통계를 못 받으면 실거래 조건 없이 진행 */ } }
    // 단독/다가구·전원주택·상가주택·재개발 행은 토지 평당가 통계(sh_estimate.json)로 비교한다
    if (!shData) { try { await ensureShData(); } catch (e) { /* 통계를 못 받으면 토지 기준 행은 표본 없음으로 걸러진다 */ } }
    if (mySession !== auto25Session) return;

    const filterBase = buildAuto25Filter();

    for (let i = startIdx; i < region.units.length; i++) {
      if (auto25Stop || mySession !== auto25Session) break;
      const gu = region.units[i];
      auto25Progress.idx = i + 1;
      auto25Progress.name = gu.name;
      auto25CurRatio = 0;
      updateAuto25UI();

      let items = [];
      try {
        items = await fetchAuto25District(gu, filterBase);
      } catch (e) {
        items = [];
      }
      if (mySession !== auto25Session) return;
      if (auto25Stop) break;

      const type1Candidates = [];
      items.forEach(it => {
        const r = auto25RowFromItem(it, gu.name, gu.sido || region.sido);
        if (!r) return;
        if (auto25Map.has(r.articleNo)) return; // articleNo 중복 제거
        if (!prepareMetroFixedRow(r)) return;   // 고정 조건 행 준비(단독/다가구 등은 토지 평당가 기준·부분 매매 거르기)
        if (!auto25PreFilterPass(r)) return;   // 10평 미만 · 실거래추정 -30% 이하 아님 · 표본 부족 → 건너뜀
        if (r.type1 && type1CueTarget(r)) { type1Candidates.push(r); return; }
        auto25Map.set(r.articleNo, r);
        if (auto25RowRatioDone(r) > AUTO25_MAX_RATIO) auto25Hidden.add(r.articleNo);
      });
      for (const c of type1Candidates) {
        if (auto25Stop || mySession !== auto25Session) break;
        if (auto25Map.has(c.articleNo)) continue;
        if (type1FakeTextCue(c) || type1FakeStructural(c)) continue;   // 위장 빌라·다세대·부분매매는 표시하지 않음
        const detailCue = await ensureType1DetailCheck(c);
        if (mySession !== auto25Session) return;
        if (detailCue) continue;
        auto25Map.set(c.articleNo, c);
      }
      rerenderAuto25();
      updateAuto25UI();

      // 이 구의 새 매물 공시가 순차조회 (건당 0.4~0.8초)
      const targets = [];
      auto25Map.forEach(r => { if (r.guName === gu.name && r.articleNo && !gongsiSettled(r.articleNo) && auto25PreFilterPass(r)) targets.push(r); });
      let lookedInGu = 0;
      for (const t of targets) {
        if (auto25Stop || mySession !== auto25Session) break;
        if (t.type1) continue;   // 단독/다가구·전원주택·상가주택·재개발은 호별 공시가가 없어 조회를 건너뛴다
        await lookupGongsiForArticle(t.articleNo, t);
        if (mySession !== auto25Session) return;
        applyAuto25Filter(t);
        lookedInGu++;
        if (targets.length) auto25CurRatio = lookedInGu / targets.length;
        updateAuto25UI();
      }
      if (auto25Stop || mySession !== auto25Session) break;
      auto25CurRatio = 1;
      lastCompleted = i;

      // 구 이동 간 2~3초
      await sleep(2000 + Math.random() * 1000);
    }
    if (mySession !== auto25Session) return;

    const stoppedEarly = auto25Stop && auto25Progress.idx < region.units.length;
    auto25Running = false;
    auto25Stop = false;
    auto25Progress.done = true;
    auto25Progress.stopped = stoppedEarly;
    // 조기 중지면 ▶ 이어서 재개 지점 저장 · 완주면 초기화 — 그 구를 마치지 못했으면 그 구(i), 마친 뒤 다음 구로 넘어가기 전이면 i + 1
    auto25Resume = stoppedEarly
      ? { program: auto25Program, region: auto25Region, nextIdx: Math.min(lastCompleted + 1, region.units.length - 1), total: region.units.length, progressLabel: region.progressLabel }
      : null;
    rerenderAuto25();
    updateAuto25UI();
  }

  // ── 유형3 전국 핵심지 · 유형1 단독·다가구 자동 순회 ──
  // 범위: 지방 핵심 11개 시 해당 52개 구 전용 (CORE_SCOPE_UNITS) · 표시 동은 ⭐ 선호 핵심지 70곳만
  async function runTypeAuto(kind, opts) {
    const isType1 = kind === 'type1';
    if (auto25Running && auto25Program === kind) { auto25Stop = true; updateAuto25UI(); return; }
    if (auto25Running) {
      auto25Stop = true;
      updateAuto25UI();
      for (let i = 0; i < 100 && auto25Running; i++) await sleep(100);
      if (auto25Running) { auto25Session++; auto25Running = false; }
    }

    const units = CORE_SCOPE_UNITS;
    // ▶ 이어서 재개 — opts.resume 이거나, 진행 중이 아니고 저장된 중지 지점이 바로 이 유형 버튼일 때
    const wantResume = !!(opts && opts.resume) || (!opts && !auto25Running && auto25ResumeMatches(kind, kind));
    const canResume = wantResume && auto25ResumeMatches(kind, kind);
    const startIdx = canResume ? auto25Resume.nextIdx : 0;
    const mySession = ++auto25Session;
    auto25Region = kind;
    auto25Program = kind;
    auto25Mode = true;
    auto25Running = true;
    auto25Stop = false;
    if (!canResume) {
      auto25Map.clear();
      auto25Hidden.clear();
    }
    auto25Resume = null;   // 저장 지점은 여기서 소비한다 — 완주하거나 다른 버튼을 새로 누르면 초기화
    auto25Progress = canResume
      ? { idx: startIdx + 1, name: units[startIdx] ? units[startIdx].name : '', total: units.length, done: false, stopped: false, progressLabel: isType1 ? TYPE1_NAME : TYPE3_NAME }
      : { idx: 0, name: '', total: units.length, done: false, stopped: false, progressLabel: isType1 ? TYPE1_NAME : TYPE3_NAME };
    auto25CurRatio = 0;
    let lastCompleted = startIdx - 1;   // 끝까지 마친 마지막 구 인덱스 — 조기 중지 뒤 이어서 시작할 곳은 lastCompleted + 1

    if (gongsiRunning) {
      gongsiStop = true;
      for (let i = 0; i < 20 && gongsiRunning; i++) await sleep(100);
    }
    if (mySession !== auto25Session) return;

    if (isMinimized) setMinimized(false);
    pickedInfo = '';
    rerenderAuto25();
    updateAuto25UI();

    // 사전 필터에 필요한 통계는 첫 구를 조회하기 전에 한 번만 받아 둔다
    if (isType1) {
      if (!shData) { try { await ensureShData(); } catch (e) { /* 통계를 못 받으면 표본 없음으로 진행 */ } }
    } else {
      if (!rhData) { try { await ensureRhData(); } catch (e) { /* 통계를 못 받으면 실거래 조건 없이 진행 */ } }
    }
    if (mySession !== auto25Session) return;

    for (let i = startIdx; i < units.length; i++) {
      if (auto25Stop || mySession !== auto25Session) break;
      const gu = units[i];
      const capWon = METRO_SIDO.has(gu.sido) ? PRICE_CAP_METRO_WON : PRICE_CAP_LOCAL_WON;
      const filterBase = {
        tradeTypes: ['A1'],
        realEstateTypes: isType1 ? TYPE1_TYPES.slice() : TYPE3_TYPES.slice(),
        dealPrice: { max: capWon }
      };
      auto25Progress.idx = i + 1;
      auto25Progress.name = gu.name;
      auto25CurRatio = 0;
      updateAuto25UI();

      let items = [];
      try {
        items = await fetchAuto25District(gu, filterBase);
      } catch (e) {
        items = [];
      }
      if (mySession !== auto25Session) return;
      if (auto25Stop) break;

      const type1Candidates = [];
      items.forEach(it => {
        const r = auto25RowFromItem(it, gu.name, gu.sido);
        if (!r) return;
        if (auto25Map.has(r.articleNo)) return;
        if (!typeScopeDongPass(r)) return;   // 비수도권은 ⭐ 선호 핵심지 70곳 동만 (공시가 조회 전에 조용히 생략)
        r.priceCapManwon = Math.round(capWon / 10000);
        if (isType1) {
          r.type1 = true;
          const ls = landSaleFromRow(r);   // 전유부가 있으면 전유부 비율만큼의 대지지분, 층/호실 부분 매매는 표시하지 않음
          if (!ls.ok) return;
          if (!(ls.landSqm > 0)) return;
          r.landAreaSqm = ls.landSqm;
          r.pyeong = +(ls.landSqm / 3.305785).toFixed(1);
          if (!(r.pyeong > 0)) return;
          r.perPyeong = Math.round(r.priceManwon / r.pyeong);
          r.type1Kind = type1KindOfRow(r);
          r.landShareNote = ls.note || '';
          if (!type1PreFilterPass(r)) return;
          if (type1FakeTextCue(r) || type1FakeStructural(r)) return;   // 위장 빌라·다세대·부분매매는 표시하지 않음
          type1Candidates.push(r);
        } else {
          if (!auto25PreFilterPass(r)) return;
          auto25Map.set(r.articleNo, r);
          if (auto25RowRatioDone(r) > AUTO25_MAX_RATIO) auto25Hidden.add(r.articleNo);
        }
      });
      for (const c of type1Candidates) {
        if (auto25Stop || mySession !== auto25Session) break;
        if (auto25Map.has(c.articleNo)) continue;
        const detailCue = await ensureType1DetailCheck(c);
        if (mySession !== auto25Session) return;
        if (detailCue) continue;
        auto25Map.set(c.articleNo, c);
      }
      rerenderAuto25();
      updateAuto25UI();

      if (!isType1) {
        // 이 구의 새 매물 공시가 순차조회 (건당 0.4~0.8초)
        const targets = [];
        auto25Map.forEach(r => { if (r.guName === gu.name && r.articleNo && !gongsiSettled(r.articleNo) && auto25PreFilterPass(r)) targets.push(r); });
        let lookedInGu = 0;
        for (const t of targets) {
          if (auto25Stop || mySession !== auto25Session) break;
          await lookupGongsiForArticle(t.articleNo, t);
          if (mySession !== auto25Session) return;
          applyAuto25Filter(t);
          lookedInGu++;
          if (targets.length) auto25CurRatio = lookedInGu / targets.length;
          updateAuto25UI();
        }
        if (auto25Stop || mySession !== auto25Session) break;
      }
      if (auto25Stop || mySession !== auto25Session) break;   // 유형1: 후보 루프 도중 중지돼도 그 구를 완료로 치지 않는다(이어서 그 구부터)
      auto25CurRatio = 1;
      lastCompleted = i;

      // 구 이동 간 2~3초
      await sleep(2000 + Math.random() * 1000);
    }
    if (mySession !== auto25Session) return;

    const stoppedEarly = auto25Stop && auto25Progress.idx < units.length;
    auto25Running = false;
    auto25Stop = false;
    auto25Progress.done = true;
    auto25Progress.stopped = stoppedEarly;
    // 조기 중지면 ▶ 이어서 재개 지점 저장 · 완주면 초기화 — 그 구를 마치지 못했으면 그 구(i), 마친 뒤 다음 구로 넘어가기 전이면 i + 1
    auto25Resume = stoppedEarly
      ? { program: kind, region: kind, nextIdx: Math.min(lastCompleted + 1, units.length - 1), total: units.length, progressLabel: auto25Progress.progressLabel }
      : null;
    rerenderAuto25();
    updateAuto25UI();
  }

  // ── 서울 갭 1억↓ 자동 순회 (서울 25개구 · 매매가 3억 이하 · 실거래추정 -30%↓ · 전세 승계 · 갭 1억 이하 · 공시가 130%↓) ──
  //  · 서울 25개구 자동과 똑같이 ① 목록 필터(3억 이하 · 10평↑ · 읍·면·리 · 위장/부분매매) ② 실거래추정 -30%↓ 선필터(rh_estimate · sh_estimate · 5년 보충·구 중간값 폴백) ③ 상세 페이지(기전세금 previousDeposit 전세 승계 · 갭 1억 이하 · 방/욕실 백필) ④ 공시가·비율 자동 조회(130% 초과 뺌 · 130↓ 배지 · 공시가 없음 유지) 순으로 확인한다
  //  · 상세 확인 결과 전세 승계(기전세금 > 0 · 기월세 0)이고 갭(매매가 - 전세보증금) <= 1억인 물건만 표(auto25Map)에 담는다
  async function lookupGapJeonse(r) {
    if (!r || !r.articleNo) return null;
    if (gapJeonseCache.has(r.articleNo)) return gapJeonseCache.get(r.articleNo);
    let res;
    try {
      const html = await fetchArticleDetailHtml(r.articleNo);
      const pi = parseGapPriceInfoFromHtml(html);
      const detailText = extractGapTextFromHtml(html);
      const allText = `${r.featureDesc || ''} ${detailText}`.trim();
      if (villaGeunsaengCue(r, detailText + ' ' + extractUseTypeFromDetailHtml(html))) {
        res = { ok: false, reason: '근린생활시설(근생) 빌라' };
      } else if (r.type1 && type1CueTarget(r) && type1FakeDetailCue(detailText)) {
        res = { ok: false, reason: '위장·부분매매 단서' };
      } else {
        res = judgeGapJeonse(pi, allText);
      }
      if (detailText && !detailDescCache.has(r.articleNo)) detailDescCache.set(r.articleNo, detailText);
      // 상세 HTML 을 이미 받았으니 방·욕실 수(구조화 필드 roomCount·bathRoomCount → '방수/욕실수 3/1개' 문구 → 중개사 설명)도 한 번에 채운다
      const rb = extractRoomsBathFromDetailHtml(html, detailText);
      if (rb) { res.roomsBath = rb; backfillRoomsBath(r.articleNo, rb); }
    } catch (e) {
      res = { ok: false, reason: '상세 조회 실패' };
    }
    gapJeonseCache.set(r.articleNo, res);
    await sleep(250 + Math.random() * 200);
    return res;
  }

  async function fetchArticleDetailHtml(articleNo) {
    const res = await fetch(apiUrl(`/articles/${articleNo}`), { credentials: 'include' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    captureDetailMeta(articleNo, html);
    return html;
  }

  async function runSeoulGap(opts) {
    if (auto25Running && auto25Program === 'seoulgap') { auto25Stop = true; updateAuto25UI(); return; }
    if (auto25Running) {
      auto25Stop = true;
      updateAuto25UI();
      for (let i = 0; i < 100 && auto25Running; i++) await sleep(100);
      if (auto25Running) { auto25Session++; auto25Running = false; }
    }

    const units = SEOUL_GU;
    const wantResume = !!(opts && opts.resume) || (!opts && !auto25Running && auto25ResumeMatches('seoulgap', 'seoulgap'));
    const canResume = wantResume && auto25ResumeMatches('seoulgap', 'seoulgap');
    const startIdx = canResume ? auto25Resume.nextIdx : 0;
    const mySession = ++auto25Session;
    auto25Region = 'seoulgap';
    auto25Program = 'seoulgap';
    auto25Mode = true;
    auto25Running = true;
    auto25Stop = false;
    if (!canResume) {
      auto25Map.clear();
      auto25Hidden.clear();
      gapJeonseCache.clear();
    }
    auto25Resume = null;
    auto25Progress = canResume
      ? { idx: startIdx + 1, name: units[startIdx] ? units[startIdx].name : '', total: units.length, done: false, stopped: false, progressLabel: SEOUL_GAP_NAME }
      : { idx: 0, name: '', total: units.length, done: false, stopped: false, progressLabel: SEOUL_GAP_NAME };
    auto25CurRatio = 0;
    let lastCompleted = startIdx - 1;

    if (gongsiRunning) {
      gongsiStop = true;
      for (let i = 0; i < 20 && gongsiRunning; i++) await sleep(100);
    }
    if (mySession !== auto25Session) return;

    if (isMinimized) setMinimized(false);
    pickedInfo = '';
    rerenderAuto25();
    updateAuto25UI();

    // 실거래추정 선필터에 필요한 통계는 첫 구를 조회하기 전에 한 번만 받아 둔다 — 서울 25개구 자동과 같은 기준
    //  · 빌라류: rh_estimate.json(연립·다세대 매매 실거래 중간값) · 단독/다가구·전원주택·상가주택·재개발: sh_estimate.json(토지 평당가)
    if (!rhData) { try { await ensureRhData(); } catch (e) { /* 통계를 못 받으면 실거래 조건 없이 진행 */ } }
    if (!shData) { try { await ensureShData(); } catch (e) { /* 통계를 못 받으면 토지 기준 행은 표본 없음으로 걸러진다 */ } }
    if (mySession !== auto25Session) return;

    const filterBase = buildSeoulGapFilter();
    for (let i = startIdx; i < units.length; i++) {
      if (auto25Stop || mySession !== auto25Session) break;
      const gu = units[i];
      auto25Progress.idx = i + 1;
      auto25Progress.name = gu.name;
      auto25CurRatio = 0;
      updateAuto25UI();

      let items = [];
      try {
        items = await fetchAuto25District(gu, filterBase);
      } catch (e) {
        items = [];
      }
      if (mySession !== auto25Session) return;
      if (auto25Stop) break;

      // 목록 단계 사전 필터 — 읍·면·리 · 10평 미만 · 매매가 3억 초과 · 단독/다가구 위장·부분매매 요약 단서 → 실거래추정 -30%↓ 선필터(상세 페이지·공시가 조회 전에 탈락)
      const cands = [];
      items.forEach(it => {
        const r = auto25RowFromItem(it, gu.name, gu.sido || '서울');
        if (!r) return;
        if (auto25Map.has(r.articleNo)) return;
        if (gapJeonseCache.has(r.articleNo)) return;
        if (!prepareMetroFixedRow(r)) return;
        r.metroFixed = true;
        r.gapMode = true;
        r.priceCapManwon = SEOUL_GAP_MAX_PRICE_MAN;
        if (!gapPreFilterPass(r)) return;
        // 실거래추정 -30%↓ 선필터 — 서울 25개구 자동(auto25PreFilterPass)과 똑같이 빌라류는 rh_estimate(5년 보충·구 중간값 폴백), 단독/다가구·전원주택·상가주택·재개발은 sh_estimate 토지 평당가 기준으로 상세 페이지를 열기 전에 먼저 거른다
        if (!auto25PreFilterPass(r)) return;
        if (r.type1 && type1CueTarget(r) && (type1FakeTextCue(r) || type1FakeStructural(r))) return;
        cands.push(r);
      });

      // 후보별 상세 페이지(기전세금 실측 · 방/욕실 백필) 확인 — 건당 0.25~0.45초
      let checked = 0;
      for (const c of cands) {
        if (auto25Stop || mySession !== auto25Session) break;
        const info = await lookupGapJeonse(c);
        if (mySession !== auto25Session) return;
        checked++;
        if (cands.length) auto25CurRatio = 0.5 * checked / cands.length;
        if (!info || !info.ok) { updateAuto25UI(); continue; }
        if (!gapPasses(c.priceManwon, info.depositMan)) { updateAuto25UI(); continue; }
        c.jeonseDepositMan = info.depositMan;
        c.gapMan = gapManOf(c.priceManwon, info.depositMan);
        c.jeonseSource = info.source;
        if (info.roomsBath) c.roomsBath = info.roomsBath;   // 상세 HTML 에서 읽은 방/욕실 수로 백필
        auto25Map.set(c.articleNo, c);
        rerenderAuto25();
        updateAuto25UI();
      }
      if (auto25Stop || mySession !== auto25Session) break;
      auto25CurRatio = 0.5;

      // 이 구에서 통과한 빌라류 매물의 공시가·비율을 순차 조회 (건당 0.4~0.8초) — 서울 25개구 자동과 같은 방식
      //  · 실조회 공시가 비율 130% 초과는 applyAuto25Filter 가 표(auto25Hidden)에서 빼고, 130% 이하는 130↓ 배지, 공시가 없음은 그대로 둔다
      //  · 단독/다가구·전원주택·상가주택·재개발(type1)은 호별 공시가가 없어 조회를 건너뛴다
      const gapGongsiTargets = [];
      auto25Map.forEach(r => { if (r.guName === gu.name && r.articleNo && !gongsiSettled(r.articleNo) && auto25PreFilterPass(r)) gapGongsiTargets.push(r); });
      let gapLookedInGu = 0;
      for (const t of gapGongsiTargets) {
        if (auto25Stop || mySession !== auto25Session) break;
        if (t.type1) continue;
        await lookupGongsiForArticle(t.articleNo, t);
        if (mySession !== auto25Session) return;
        applyAuto25Filter(t);
        gapLookedInGu++;
        if (gapGongsiTargets.length) auto25CurRatio = 0.5 + 0.5 * gapLookedInGu / gapGongsiTargets.length;
        updateAuto25UI();
      }
      if (auto25Stop || mySession !== auto25Session) break;
      auto25CurRatio = 1;
      lastCompleted = i;

      // 구 이동 간 2~3초
      await sleep(2000 + Math.random() * 1000);
    }
    if (mySession !== auto25Session) return;

    const stoppedEarly = auto25Stop && auto25Progress.idx < units.length;
    auto25Running = false;
    auto25Stop = false;
    auto25Progress.done = true;
    auto25Progress.stopped = stoppedEarly;
    auto25Resume = stoppedEarly
      ? { program: 'seoulgap', region: 'seoulgap', nextIdx: Math.min(lastCompleted + 1, units.length - 1), total: units.length, progressLabel: SEOUL_GAP_NAME }
      : null;
    rerenderAuto25();
    updateAuto25UI();
  }

  function ensurePanelStyle() {
    if (document.getElementById('villa-panel-style')) return;
    const st = document.createElement('style');
    st.id = 'villa-panel-style';
    st.textContent = `
#custom-villa-panel { font-size: 12.5px; font-variant-numeric: tabular-nums; color:#222222; }
#custom-villa-panel * { box-sizing: border-box; }
#custom-villa-panel .vp-handle { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:12px 14px; background:#ffffff; border-bottom:1px solid #e5e8eb; cursor:move; flex-shrink:0; }
#custom-villa-panel .vp-title { display:flex; align-items:center; gap:8px; min-width:0; }
#custom-villa-panel .vp-dots { color:#03c75a; font-size:13px; }
#custom-villa-panel .vp-title strong { font-size:14px; color:#222222; font-weight:800; white-space:nowrap; letter-spacing:-0.2px; }
#custom-villa-panel .vp-count { background:#e8f9ef; color:#02a84c; border:1px solid #c5ecd6; border-radius:999px; padding:1px 8px; font-size:12px; font-weight:700; white-space:nowrap; }
#custom-villa-panel .vp-pct { font-size:11px; font-weight:600; color:#6b7684; font-variant-numeric:tabular-nums; white-space:nowrap; }
#custom-villa-panel .vp-actions { display:flex; align-items:center; gap:6px; flex-shrink:0; }
#custom-villa-panel .vp-btn { background:#ffffff; color:#4e5968; border:1px solid #e5e8eb; border-radius:8px; padding:6px 11px; font-size:12px; font-weight:600; cursor:pointer; white-space:nowrap; transition:background-color 0.12s ease, border-color 0.12s ease; }
#custom-villa-panel .vp-btn:hover { background:#f2f4f6; }
#custom-villa-panel .vp-btn-primary { background:#03c75a; color:#ffffff; border-color:#03c75a; }
#custom-villa-panel .vp-btn-primary:hover { background:#02a84c; border-color:#02a84c; }
#custom-villa-panel .vp-btn-secondary { background:#f2f4f6; color:#4e5968; border-color:#e5e8eb; }
#custom-villa-panel .vp-btn-secondary:hover { background:#e5e8eb; }
#custom-villa-panel .vp-btn-stop { background:#dc2626; color:#ffffff; border-color:#dc2626; }
#custom-villa-panel .vp-btn-stop:hover { background:#b91c1c; border-color:#b91c1c; }
#custom-villa-panel .vp-stats { padding:12px 14px 10px; background:#ffffff; border-bottom:1px solid #e5e8eb; flex-shrink:0; }
#custom-villa-panel .vp-stat-row { display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; }
#custom-villa-panel .vp-stat { background:#f8f9fa; border:1px solid #e5e8eb; border-radius:10px; padding:9px 6px 8px; text-align:center; transition:border-color 0.12s ease, background-color 0.12s ease; }
#custom-villa-panel #card-min-pp { cursor:pointer; }
#custom-villa-panel #card-min-pp:hover { border-color:#0284c7; background:#f0f8fd; }
#custom-villa-panel #card-max-pp { cursor:pointer; }
#custom-villa-panel #card-max-pp:hover { border-color:#c2410c; background:#fff7ed; }
#custom-villa-panel .vp-stat-k { color:#8b95a1; font-size:11.5px; font-weight:500; margin-bottom:3px; }
#custom-villa-panel .vp-stat-v { font-weight:800; font-size:15px; letter-spacing:-0.3px; }
#custom-villa-panel .vp-picked { margin-top:8px; min-height:15px; color:#666d75; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
#custom-villa-panel .vp-progress { margin-top:4px; color:#02a84c; font-size:12px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
#custom-villa-panel #villa-table-wrap { overflow:auto; flex:1; min-height:0; padding:0 0 18px; background:#ffffff; }
#custom-villa-panel table.vp-table { width:100%; min-width:760px; border-collapse:separate; border-spacing:0; table-layout:fixed; }
#custom-villa-panel thead th { position:sticky; top:0; z-index:3; background:#f8f9fa; color:#666d75; font-size:12px; font-weight:700; padding:9px 5px; white-space:nowrap; border-bottom:1px solid #e5e8eb; }
#custom-villa-panel tbody td { padding:8px 5px; font-size:12.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; vertical-align:middle; color:#333d4b; border-bottom:1px solid #f0f2f5; }
#custom-villa-panel th.c-dong, #custom-villa-panel td.c-dong { text-align:left; padding-left:10px; }
#custom-villa-panel th.c-num, #custom-villa-panel td.c-num { text-align:right; }
#custom-villa-panel th.c-floor-h, #custom-villa-panel td.c-floor { text-align:left; }
#custom-villa-panel th.c-station-h, #custom-villa-panel td.c-station { text-align:left; }
#custom-villa-panel td.c-station { white-space:normal; line-height:1.25; word-break:keep-all; }
#custom-villa-panel .st-near { color:#02a84c; font-weight:700; }
#custom-villa-panel .st-none { color:#8b95a1; font-size:12px; }
#custom-villa-panel .st-line, #custom-villa-panel .rd-line, #custom-villa-panel .an-line { line-height:1.3; }
#custom-villa-panel .rd-badge { display:inline-block; padding:0 4px; border-radius:4px; font-size:11px; font-weight:700; line-height:1.5; white-space:nowrap; }
#custom-villa-panel .rd-b { color:#2563eb; background:#eff6ff; border:1px solid #bfdbfe; }
#custom-villa-panel .rd-p { color:#7c3aed; background:#f5f3ff; border:1px solid #ddd6fe; }
#custom-villa-panel .rd-text { border-style:dashed; }
#custom-villa-panel td.c-area { line-height:1.25; }
#custom-villa-panel .area-main { font-size:12px; font-weight:600; color:#333d4b; line-height:1.25; white-space:nowrap; }
#custom-villa-panel .area-sub { font-size:12px; font-weight:600; color:#333d4b; line-height:1.25; white-space:nowrap; }
#custom-villa-panel th.c-gongsi-h, #custom-villa-panel td.c-gongsi { text-align:right; }
#custom-villa-panel th.c-rh-h, #custom-villa-panel td.c-rh { text-align:right; }
#custom-villa-panel th:last-child, #custom-villa-panel td:last-child { padding-right:10px; }
#custom-villa-panel td.c-dong { color:#222222; font-weight:600; }
#custom-villa-panel td.c-pp { color:#0284c7; font-weight:800; }
#custom-villa-panel td.c-price { color:#111111; font-weight:700; }
#custom-villa-panel tr.villa-group td { background:#f5f7f8; border-top:1px solid #e5e8eb; border-bottom:1px solid #e5e8eb; padding:8px 10px; text-align:left; }
#custom-villa-panel tr.villa-group:first-child td { border-top:none; }
#custom-villa-panel .vg-dong { color:#222222; font-weight:800; font-size:12.5px; }
#custom-villa-panel .vg-dong::before { content:''; display:inline-block; width:3px; height:11px; margin-right:6px; border-radius:2px; background:#03c75a; vertical-align:-1px; }
#custom-villa-panel .vg-avg { color:#666d75; font-weight:500; margin-left:6px; font-size:12px; }
#custom-villa-panel .core-star { display:inline-block; margin-left:2px; font-size:10.5px; line-height:1; vertical-align:1px; }
#custom-villa-panel tr.villa-row { background:#ffffff; cursor:pointer; }
#custom-villa-panel tr.villa-row.alt { background:#fafbfc; }
#custom-villa-panel tr.villa-row.v1f { background:#fffdf5; }
#custom-villa-panel tr.villa-row.alt.v1f { background:#fffcf0; }
#custom-villa-panel tr.villa-row:hover { background:#f2f6f4 !important; }
#custom-villa-panel tr.villa-row.selected { background:#eefbf3 !important; box-shadow:inset 3px 0 0 #03c75a; }
#custom-villa-panel tr.villa-row.selected td { border-bottom-color:#d7f2e2; }
#custom-villa-panel .v1f-badge { display:inline-block; margin-top:2px; padding:1px 5px; border-radius:5px; background:#fef3c7; border:1px solid #fde68a; color:#92400e; font-size:11.5px; font-weight:700; line-height:1.35; }
#custom-villa-panel .semi-500-badge { display:inline-block; margin-top:2px; padding:1px 5px; border-radius:5px; background:#eff6ff; border:1px solid #3b82f6; color:#1d4ed8; font-size:11px; font-weight:800; line-height:1.35; white-space:nowrap; }
#custom-villa-panel .gs-130-badge { display:inline-block; margin-left:2px; margin-top:2px; padding:1px 4px; border-radius:5px; background:#eff6ff; border:1px solid #3b82f6; color:#1d4ed8; font-size:10.5px; font-weight:800; line-height:1.3; vertical-align:top; white-space:nowrap; }
#custom-villa-panel .pg-dong { color:#1e40af; font-weight:800; }
#custom-villa-panel .pg-chip { display:inline-block; margin-left:4px; padding:0 5px; border-radius:5px; font-size:10.5px; font-weight:800; line-height:1.55; vertical-align:1px; white-space:nowrap; background:#eff6ff; border:1px solid #3b82f6; color:#1d4ed8; }
#custom-villa-panel .pg-top { background:#eff6ff; color:#1d4ed8; border:1px solid #3b82f6; }
#custom-villa-panel .pg-mid { background:#eff6ff; color:#1d4ed8; border:1px solid #3b82f6; }
#custom-villa-panel .gs-btn { background:#03c75a; color:#ffffff; border:none; border-radius:6px; padding:3px 10px; font-size:12px; font-weight:700; cursor:pointer; }
#custom-villa-panel .gs-btn:hover { background:#02a84c; }
#custom-villa-panel .gs-btn-err { background:#dc2626; }
#custom-villa-panel .gs-btn-err:hover { background:#b91c1c; }
#custom-villa-panel .gs-amount { color:#111111; font-weight:700; font-size:12px; line-height:1.3; }
#custom-villa-panel .gs-ratio { display:inline-block; margin-top:2px; padding:1px 6px; border-radius:999px; font-size:11.5px; font-weight:700; line-height:1.35; }
#custom-villa-panel .gs-ratio-low { background:#e8f9ef; color:#0f8f4d; border:1px solid #bfead1; }
#custom-villa-panel .gs-ratio-mid { background:#fef3c7; color:#b45309; border:1px solid #fde68a; }
#custom-villa-panel .gs-ratio-high { background:#fee2e2; color:#dc2626; border:1px solid #fecaca; }
#custom-villa-panel .gs-ratio-130 { background:#eff6ff; color:#1d4ed8; border:1px solid #3b82f6; }
#custom-villa-panel .gs-wait { color:#0284c7; font-size:12px; font-weight:600; }
#custom-villa-panel .gs-none { color:#8b95a1; font-size:12px; }
#custom-villa-panel .gs-past { margin-top:2px; font-size:11px; color:#8b95a1; line-height:1.3; white-space:nowrap; }
#custom-villa-panel .gs-past-main { color:#6b7684; font-weight:700; }
#custom-villa-panel .gs-past-meta { color:#8b95a1; font-weight:500; }
#custom-villa-panel .rh-cell { display:inline-block; vertical-align:middle; }
#custom-villa-panel .rh-amount { color:#111111; font-weight:700; font-size:12px; line-height:1.3; }
#custom-villa-panel .rh-diff { display:inline-block; margin-top:2px; padding:1px 6px; border-radius:999px; font-size:11.5px; font-weight:700; line-height:1.35; }
#custom-villa-panel .rh-diff-low { background:#e8f9ef; color:#0f8f4d; border:1px solid #bfead1; }
#custom-villa-panel .rh-diff-lowmild { background:#e8f3fd; color:#1d6fd6; border:1px solid #c3ddf8; }
#custom-villa-panel .rh-diff-highmild { background:#f2f4f6; color:#6b7684; border:1px solid #e5e8eb; }
#custom-villa-panel .rh-diff-high { background:#fee2e2; color:#dc2626; border:1px solid #fecaca; }
#custom-villa-panel .rh-wait { color:#0284c7; font-size:12px; font-weight:600; }
#custom-villa-panel .rh-none { color:#8b95a1; font-size:12px; }
#custom-villa-panel #villa-panel-resize-handle { position:absolute; right:4px; bottom:4px; width:14px; height:14px; cursor:nwse-resize; display:flex; align-items:flex-end; justify-content:flex-end; color:#b0b8c1; font-size:11px; line-height:1; }
#custom-villa-panel .gp-deal { font-size:11.5px; font-weight:700; color:#111111; line-height:1.3; white-space:nowrap; }
#custom-villa-panel .gp-jeonse { font-size:11.5px; font-weight:700; color:#0f766e; line-height:1.3; white-space:nowrap; }
#custom-villa-panel .gp-gap { display:inline-block; margin-top:2px; padding:1px 6px; border-radius:999px; font-size:11.5px; font-weight:800; line-height:1.35; white-space:nowrap; background:#e8f9ef; color:#0f8f4d; border:1px solid #bfead1; }
#custom-villa-panel .gp-gap-neg { background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; }
`;
    document.head.appendChild(st);
  }

  function focusRowInTable(row) {
    const panel = document.getElementById('custom-villa-panel');
    if (!panel || !row) return;

    const targetIdx = lastRows.findIndex(item => item === row || item.id === row.id);
    if (targetIdx < 0) return;

    panel.querySelectorAll('tr.villa-row.selected').forEach(tr => {
      tr.classList.remove('selected');
      tr.removeAttribute('data-table-selected');
    });

    const targetTr = panel.querySelector(`tr.villa-row[data-idx="${targetIdx}"]`);
    if (!targetTr) return;

    targetTr.classList.add('selected');
    targetTr.setAttribute('data-table-selected', '1');
    targetTr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function focusListing(row, labelPrefix = '') {
    const target = row.el;
    if (target && document.body.contains(target)) {
      document.querySelectorAll('[data-villa-focused="1"]').forEach(el => {
        el.style.outline = '';
        el.style.backgroundColor = '';
        el.removeAttribute('data-villa-focused');
      });

      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.setAttribute('data-villa-focused', '1');
      target.style.outline = '2px solid #03c75a';
      target.style.backgroundColor = 'rgba(3, 199, 90, 0.10)';
    }

    focusRowInTable(row);

    const prefix = labelPrefix ? `[${labelPrefix}] ` : '';
    const v = getVirtualInfo(row);
    const cueNote = v.isVirtual1F && v.cues.length
      ? ` · [${v.cues.join(', ')}]`
      : '';
    const g = row.articleNo ? gongsiCache.get(row.articleNo) : null;
    const gongsiNote = g && g.status === 'done'
      ? ` · 공시가 ${g.prefix || ''}${formatGongsiManwon(g.price)} (${ratioTextOf(row.priceManwon, g.price)})`
      : '';
    pickedInfo = `${prefix}${row.dong} · ${row.pyeong.toFixed(1)}평 · ${row.perPyeong.toLocaleString()} · ${formatManwon(row.priceManwon)}${gongsiNote} · ${row.floor} · ${row.yearBuilt} · ${row.roomsBath}${cueNote}`;
    const infoEl = document.getElementById('villa-picked-info');
    if (infoEl) infoEl.textContent = pickedInfo;
  }

  function groupAndSortByDong(rows) {
    if (auto25Mode && (auto25Program === 'type3' || auto25Program === 'type1')) {
      const byDongT = new Map();
      rows.forEach(r => {
        const key = r.dong || '-';
        if (!byDongT.has(key)) byDongT.set(key, []);
        byDongT.get(key).push(r);
      });
      const groupsT = Array.from(byDongT.entries()).map(([dong, items]) => {
        const avgPerPyeong = items.length
          ? items.reduce((sum, item) => sum + item.perPyeong, 0) / items.length
          : 0;
        const core = (items[0] && coreDongOfRow(items[0])) ? 1 : 0;
        const sortedItems = [...items].sort((a, b) => {
          const da = rowDiscountPct(a), db = rowDiscountPct(b);
          if (da !== db) return ascSort ? da - db : db - da;
          return ascSort ? a.perPyeong - b.perPyeong : b.perPyeong - a.perPyeong;
        });
        const bestDiff = items.length ? Math.min.apply(null, items.map(rowDiscountPct)) : 0;
        return { dong, core, bestDiff, avgPerPyeong, items: sortedItems };
      });
      groupsT.sort((a, b) => {
        if (a.dong === '-' && b.dong !== '-') return 1;
        if (b.dong === '-' && a.dong !== '-') return -1;
        if (a.core !== b.core) return b.core - a.core;                  // ⭐ 핵심입지 최상단
        if (a.bestDiff !== b.bestDiff) return a.bestDiff - b.bestDiff;  // 할인율 높은(더 싼) 순
        if (b.avgPerPyeong !== a.avgPerPyeong) return b.avgPerPyeong - a.avgPerPyeong;
        return a.dong.localeCompare(b.dong, 'ko');
      });
      return groupsT.flatMap(g =>
        g.items.map(item => ({
          ...item,
          groupAvgPerPyeong: Math.round(g.avgPerPyeong)
        }))
      );
    }
    const byDong = new Map();
    rows.forEach(r => {
      const key = r.dong || '-';
      if (!byDong.has(key)) byDong.set(key, []);
      byDong.get(key).push(r);
    });

    const groups = Array.from(byDong.entries()).map(([dong, items]) => {
      const avgPerPyeong = items.length
        ? items.reduce((sum, item) => sum + item.perPyeong, 0) / items.length
        : 0;
      const sortedItems = [...items].sort((a, b) =>
        ascSort ? a.perPyeong - b.perPyeong : b.perPyeong - a.perPyeong
      );
      const rankKey = (items[0] && items[0].rankDong) || dong;
      const rank = Object.prototype.hasOwnProperty.call(DONG_TIER_RANK, rankKey)
        ? DONG_TIER_RANK[rankKey]
        : 9999;
      const core = (auto25Mode && auto25Program === 'metro' && isMetroCoreDong(items[0] || {})) ? 1 : 0;   // 경기·인천 화이트리스트 ⭐ 핵심 동 먼저
      return { dong, rank, core, avgPerPyeong, items: sortedItems };
    });

    groups.sort((a, b) => {
      if (a.dong === '-' && b.dong !== '-') return 1;
      if (b.dong === '-' && a.dong !== '-') return -1;
      if (a.core !== b.core) return b.core - a.core;                  // 경기·인천: ⭐ 핵심 동 먼저
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (b.avgPerPyeong !== a.avgPerPyeong) return b.avgPerPyeong - a.avgPerPyeong;
      return a.dong.localeCompare(b.dong, 'ko');
    });

    return groups.flatMap(g =>
      g.items.map(item => ({
        ...item,
        groupAvgPerPyeong: Math.round(g.avgPerPyeong)
      }))
    );
  }

  function syncReopenButton(totalCount) {
    let reopenBtn = document.getElementById('custom-villa-reopen-btn');
    if (!isMinimized || !cachedRawRows.length) {
      reopenBtn?.remove();
      return;
    }

    if (!reopenBtn) {
      reopenBtn = document.createElement('button');
      reopenBtn.id = 'custom-villa-reopen-btn';
      reopenBtn.title = '수집된 매물 창 다시 열기';
      reopenBtn.style.cssText = `
        position: fixed; bottom: 186px; right: 60px; z-index: 999999;
        background: #03c75a; color: #ffffff; border: none;
        border-radius: 10px; padding: 9px 14px; font-weight: 700; font-size: 12px;
        cursor: pointer; box-shadow: 0 6px 18px rgba(3, 199, 90, 0.35);
      `;
      reopenBtn.onclick = () => setMinimized(false);
      document.body.appendChild(reopenBtn);
    }
    reopenBtn.textContent = `매물창 열기 (${totalCount}건)`;
  }

  function setMinimized(minimized) {
    isMinimized = minimized;
    const panel = document.getElementById('custom-villa-panel');
    if (panel) {
      panel.style.display = minimized ? 'none' : 'flex';
    }
    syncReopenButton(lastRows.length);
  }

  function enablePanelDragAndResize(panel, handle, resizeHandle) {
    let dragging = false;
    let resizing = false;
    let offsetX = 0;
    let offsetY = 0;
    let startX = 0;
    let startY = 0;
    let startW = 0;
    let startH = 0;

    function lockLeftTop() {
      const rect = panel.getBoundingClientRect();
      panel.style.left = `${rect.left}px`;
      panel.style.top = `${rect.top}px`;
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      return rect;
    }

    handle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      const rect = lockLeftTop();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      document.body.style.userSelect = 'none';
    });

    if (resizeHandle) {
      resizeHandle.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        resizing = true;
        const rect = lockLeftTop();
        startX = e.clientX;
        startY = e.clientY;
        startW = rect.width;
        startH = rect.height;
        document.body.style.userSelect = 'none';
      });
    }

    window.addEventListener('mousemove', (e) => {
      if (dragging) {
        const maxX = Math.max(8, window.innerWidth - panel.offsetWidth - 8);
        const maxY = Math.max(8, window.innerHeight - panel.offsetHeight - 8);
        const nextX = Math.min(maxX, Math.max(8, e.clientX - offsetX));
        const nextY = Math.min(maxY, Math.max(8, e.clientY - offsetY));
        panel.style.left = `${nextX}px`;
        panel.style.top = `${nextY}px`;
      } else if (resizing) {
        const rect = panel.getBoundingClientRect();
        const maxW = Math.min(window.innerWidth * 0.92, window.innerWidth - rect.left - 8);
        const maxH = Math.min(window.innerHeight * 0.92, window.innerHeight - rect.top - 8);
        const nextW = Math.min(Math.max(640, maxW), Math.max(640, startW + (e.clientX - startX)));
        const nextH = Math.min(Math.max(260, maxH), Math.max(260, startH + (e.clientY - startY)));
        panel.style.width = `${nextW}px`;
        panel.style.height = `${nextH}px`;
        panel.style.maxHeight = 'none';
      }
    });

    window.addEventListener('mouseup', () => {
      if (!dragging && !resizing) return;
      dragging = false;
      resizing = false;
      document.body.style.userSelect = '';
    });
  }

  function renderPanel(rows) {
    cachedRawRows = rows;
    const displayRows = groupAndSortByDong(rows);
    lastRows = displayRows;

    let minRow = null;
    let maxRow = null;
    let sumP = 0;

    displayRows.forEach(r => {
      sumP += r.perPyeong;
      if (!minRow || r.perPyeong < minRow.perPyeong) minRow = r;
      if (!maxRow || r.perPyeong > maxRow.perPyeong) maxRow = r;
    });

    const minP = minRow ? minRow.perPyeong : 0;
    const maxP = maxRow ? maxRow.perPyeong : 0;
    const avgP = displayRows.length ? Math.round(sumP / displayRows.length) : 0;
    const isTypeMode = auto25Mode && (auto25Program === 'type3' || auto25Program === 'type1');
    const isType1Mode = auto25Mode && auto25Program === 'type1';
    const isGapMode = auto25Mode && auto25Program === 'seoulgap';
    const panelTitle = isGapMode ? SEOUL_GAP_NAME : (isType1Mode ? TYPE1_NAME : (auto25Mode && auto25Program === 'type3' ? TYPE3_NAME : '매물 수집'));

    ensurePanelStyle();

    let panel = document.getElementById('custom-villa-panel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'custom-villa-panel';
      panel.style.cssText = `
        position: fixed; top: 56px; right: 48px; width: 780px; max-width: 96vw; height: 72vh;
        min-width: 640px; min-height: 260px;
        background: #ffffff; color: #222222; border: 1px solid #e5e8eb;
        border-radius: 12px; z-index: 999999;
        font-family: Pretendard, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans KR", sans-serif;
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.14); overflow: hidden;
        display: ${isMinimized ? 'none' : 'flex'}; flex-direction: column;
      `;
      document.body.appendChild(panel);
    } else {
      panel.style.display = isMinimized ? 'none' : 'flex';
    }

    let prevDong = null;
    const tbodyHtml = displayRows.map((r, i) => {
      const isNewGroup = r.dong !== prevDong;
      prevDong = r.dong;
      const rowCore = isTypeMode
        ? !!coreDongOfRow(r)
        : (auto25Mode && auto25Program === 'metro' && isMetroCoreDong(r));   // 경기·인천 화이트리스트 핵심 동도 ⭐ 수평전개
      const groupCore = rowCore;
      const groupStar = groupCore ? ' <span class="core-star" title="선호 핵심지">⭐</span>' : '';
      const groupHeaderHtml = isNewGroup ? `
        <tr class="villa-group">
          <td colspan="10">
            <span class="vg-dong">${escHtml(r.dong)}${groupStar}</span><span class="vg-avg">평균 ${r.groupAvgPerPyeong.toLocaleString()}</span>
          </td>
        </tr>
      ` : '';

      const v = getVirtualInfo(r);
      const gradeTier = premiumGrade2026(r);
      const semi500 = isSemi500Row(r);
      const rowCls = ['villa-row', (i % 2 === 1 ? 'alt' : ''), (v.isVirtual1F ? 'v1f' : '')].filter(Boolean).join(' ');
      const tipBits = highlightTitleBits(r);
      const titleAttr = tipBits.length
        ? ` title="${escHtml(tipBits.join(' · '))}"`
        : '';
      const area = areaCellInfo(r);
      const areaTitleAttr = area.tip ? ` title="${escHtml(area.tip)}"` : '';

      return `
        ${groupHeaderHtml}
        <tr class="${rowCls}" data-idx="${i}"${titleAttr}>
          <td class="c-dong">${gradeTier ? `<span class="pg-dong">${escHtml(r.dongShort || r.dong)}</span>${premiumBadgeHtml(gradeTier, r)}` : escHtml(r.dongShort || r.dong)}${rowCore ? ' <span class="core-star" title="선호 핵심지">⭐</span>' : ''}</td>
          <td class="c-num c-area"${areaTitleAttr}>${area.html}</td>
          <td class="c-num c-pp"${r.type1 ? ` title="${escHtml('토지 평당가 · 매매가 ÷ 대지 평수' + (r.landShareNote ? ' (' + r.landShareNote + ')' : ''))}"` : (semi500 ? ` title="${escHtml(SEMI_500_TIP)}"` : '')}>${r.perPyeong.toLocaleString()}${semi500 ? `<br><span class="semi-500-badge" title="${escHtml(SEMI_500_TIP)}">반지하 500↓</span>` : ''}</td>
          <td class="c-num c-price">${isGapMode ? gapPriceCellHtml(r) : formatManwon(r.priceManwon)}</td>
          <td class="c-gongsi">${gongsiCellHtml(r)}</td>
          <td class="c-rh">${rhCellHtml(r)}</td>
          <td class="c-floor">${formatFloorCell(r)}</td>
          <td class="c-station">${stationRedevCellHtml(r)}</td>
          <td class="c-num c-year">${escHtml(r.yearBuilt)}</td>
          <td class="c-num c-room">${escHtml(r.roomsBath)}</td>
        </tr>
      `;
    }).join('');

    const prevWrap = panel.querySelector('#villa-table-wrap');
    const prevScrollTop = prevWrap ? prevWrap.scrollTop : 0;
    const prevScrollLeft = prevWrap ? prevWrap.scrollLeft : 0;

    panel.innerHTML = `
      <div id="villa-panel-drag-handle" class="vp-handle">
        <div class="vp-title">
          <span class="vp-dots">⋮⋮</span>
          <strong>${escHtml(panelTitle)}</strong>
          <span class="vp-count">${displayRows.length}건</span>
          <span id="villa-auto25-pct" class="vp-pct"></span>
        </div>
        <div class="vp-actions">
          <button id="villa-auto25-resume" type="button" class="vp-btn vp-btn-primary" style="display:none" title="" data-villa-tip="">▶ 이어서</button>
          <button id="btn-stop-auto25" type="button" class="vp-btn vp-btn-stop" style="display:none" title="자동 순회를 여기서 멈춥니다">■ 중지</button>
          <button id="btn-gongsi-all" type="button" class="vp-btn vp-btn-primary" title="표의 모든 매물 공시가를 건당 0.4~0.8초 간격으로 차례로 조회합니다 (다시 누르면 중지)">공시가 순차조회</button>
          <button id="btn-minimize-panel" type="button" class="vp-btn vp-btn-secondary" title="창 숨기기">숨김</button>
        </div>
      </div>

      <div id="villa-panel-body" style="display:flex; flex-direction:column; flex:1; min-height:0; position:relative;">
        <div class="vp-stats">
          <div class="vp-stat-row">
            <div id="card-min-pp" class="vp-stat" title="클릭 시 최저 평당가 매물 위치 확인">
              <div class="vp-stat-k">최저 평당가</div>
              <div class="vp-stat-v" style="color:#0284c7;">${minP.toLocaleString()}</div>
            </div>
            <div class="vp-stat">
              <div class="vp-stat-k">평균 평당가</div>
              <div class="vp-stat-v" style="color:#111111;">${avgP.toLocaleString()}</div>
            </div>
            <div id="card-max-pp" class="vp-stat" title="클릭 시 최고 평당가 매물 위치 확인">
              <div class="vp-stat-k">최고 평당가</div>
              <div class="vp-stat-v" style="color:#c2410c;">${maxP.toLocaleString()}</div>
            </div>
          </div>
          <div id="villa-picked-info" class="vp-picked">${escHtml(pickedInfo)}</div>
          <div id="villa-gongsi-progress" class="vp-progress" style="display:none;"></div>
        </div>

        <div id="villa-table-wrap">
          <table class="vp-table">
            <colgroup>
              <col style="width:10%">
              <col style="width:11.5%">
              <col style="width:8.5%">
              <col style="width:10.5%">
              <col style="width:12.5%">
              <col style="width:12.5%">
              <col style="width:9%">
              <col style="width:13%">
              <col style="width:6%">
              <col style="width:6.5%">
            </colgroup>
            <thead>
              <tr>
                <th class="c-dong">동</th>
                <th class="c-num">평수</th>
                <th id="th-sort-pp" class="c-num" style="cursor:pointer; color:#0284c7;">평당가 ${ascSort ? '▲' : '▼'}</th>
                <th class="c-num">가격</th>
                <th class="c-gongsi-h" title="네이버부동산 호별 공시가격(2026.1.1) · 호가 ÷ 공시가 (단독·다가구·전원주택·상가주택·재개발은 -) · 공시가 없음 빌라는 같은 건물·면적 과거 매매 실거래를 참고로 표시(공시가 아님)">공시가 · 비율</th>
                <th class="c-rh-h" title="${escHtml(isType1Mode ? '동네 토지 평당가 중간값(단독/다가구 버킷 3건↑ 우선 → 전체) × 매물 대지 평수 = 추정가 · 호가 ÷ 추정가 (음수 = 싼 편) · 1년 0건 동은 5년 실거래 기준(2022~2026) · 5년도 0건인 ⭐ 핵심지 동은 동 5년 0건 → 구 중간값 추정치' : rhHeaderTitle())}">실거래추정</th>
                <th class="c-floor-h">층</th>
                <th class="c-station-h" title="역세권: 가장 가까운 전철역까지 직선거리(Haversine) 1km(1,000m) 이내면 역명·거리 표시(초록) · OSM 전철역 좌표(data/stations.json) 기준 · 1km 밖/좌표 없음은 - ｜ 재개발: 전국 재개발·정비구역 공식 폴리곤 3,559구역(서울 상세 2,079 + 국토교통부 VWorld 비서울 1,480, CC BY · data/redev_zones.json · 서울 2026-09-10 · VWorld 2026-12-09) 안이면 유형 배지(재개발·재건축·신통기획·모아타운·도심공공·정비구역 · 서울은 준공·입주·사용승인 완료 단지 뺌 · 비서울 VWorld는 툴팁에 국토교통부 VWorld · 2026-12-09 기준 (추진단계 정보 없음)) · 폴리곤 밖이면 매물 설명 단서로 '재개발?'(확인 필요) ｜ 대학·핵심 앵커: 1km(1,000m) 이내 가장 가까운 대학(부산대·부경대·경북대·충남대·KAIST·전남대·전북대)·기업·몰·법원 앵커 1곳을 초록 글씨로 이름·거리 표시(예: 경북대 180m — 대학·기업은 출입구(정문·북문·동문·서문·쪽문·후문) 여러 곳 중 가장 가까운 문까지 직선거리이고 툴팁에 어느 문인지 '경북대 북문 기준 직선거리' 로 / 몰·법원은 '핵심 앵커 기준 직선거리' 로 표시) · 역세권·앵커·재개발은 줄바꿈 2~3줄">역세권/재개발</th>
                <th class="c-num">연식</th>
                <th class="c-num">방/욕</th>
              </tr>
            </thead>
            <tbody>
              ${tbodyHtml}
            </tbody>
          </table>
        </div>

        <div id="villa-panel-resize-handle" title="크기 조절">◢</div>
      </div>
    `;

    const newWrap = panel.querySelector('#villa-table-wrap');
    if (newWrap) { newWrap.scrollTop = prevScrollTop; newWrap.scrollLeft = prevScrollLeft; }

    enablePanelDragAndResize(
      panel,
      document.getElementById('villa-panel-drag-handle'),
      document.getElementById('villa-panel-resize-handle')
    );

    const minCard = document.getElementById('card-min-pp');
    const maxCard = document.getElementById('card-max-pp');
    if (minCard && minRow) minCard.onclick = () => focusListing(minRow, '최저');
    if (maxCard && maxRow) maxCard.onclick = () => focusListing(maxRow, '최고');

    panel.querySelectorAll('.villa-row').forEach(tr => {
      tr.onclick = (e) => {
        const idx = parseInt(tr.getAttribute('data-idx'), 10);
        const row = lastRows[idx];
        if (!row) return;
        if (e.target && e.target.closest && e.target.closest('.gs-btn')) {
          lookupGongsiForArticle(row.articleNo, row);
          return;
        }
        focusListing(row);
        // 표 행 클릭 → 해당 매물 상세 페이지를 새 탭으로 바로 연다 (자동 순회로 모은 el:null 행 포함)
        if (row.articleNo) window.open(ARTICLE_URL_BASE + row.articleNo, '_blank', 'noopener');
      };
    });

    const gongsiAllBtn = document.getElementById('btn-gongsi-all');
    if (gongsiAllBtn) gongsiAllBtn.onclick = () => runAllGongsi();
    const stop25Btn = document.getElementById('btn-stop-auto25');
    if (stop25Btn) stop25Btn.onclick = () => { if (auto25Running) { auto25Stop = true; updateAuto25UI(); } };
    const resume25Btn = document.getElementById('villa-auto25-resume');
    if (resume25Btn) resume25Btn.onclick = () => resumeAuto25();   // ■ 중지 후 ▶ 이어서 — 멈춘 지점부터 이어서 조회
    document.getElementById('btn-minimize-panel').onclick = () => {
      hideBtnTip();   // 패널 닫기(최소화) → 툴팁 즉시 숨김
      setMinimized(true);
    };
    document.getElementById('th-sort-pp').onclick = () => {
      ascSort = !ascSort;
      renderPanel(cachedRawRows);
    };

    ensureRhData();
    ensureStationsData();
    ensureRedevData();
    updateGongsiButtons();
    syncReopenButton(displayRows.length);
  }

  // ── 5개 버튼 커스텀 툴팁(#villa-btn-tooltip) ──
  //  브라우저 기본 title 툴팁은 긴 설명을 잘라 버리므로, 5개 버튼의 자세한 설명은 data-villa-tip 에 담고
  //  마우스를 대거나(mouseenter) 키보드로 포커스를 주면(focus) 화면 위에 뜨는 흰 카드로 보여 준다.
  //  · 위치는 버튼 사각형(getBoundingClientRect)을 기준으로 뷰포트 안에 들어오게 위/아래·좌/우를 자동 보정하고,
  //    내용이 화면 높이보다 길면 폭을 넓혀(최대 720px) 높이를 줄인 뒤 max-height:min(70vh,520px) 안에서 스크롤된다.
  //  · 마우스를 버튼에서 떼어 설명글(툴팁) 위로 옮겨도 250ms 지연 안에 툴팁으로 들어오면 닫히지 않고 유지된다 —
  //    툴팁 안에서 휠·스크롤바로 끝까지 읽을 수 있다(pointer-events:auto · overscroll-behavior:contain).
  //  · 다른 버튼으로 바로 옮기면 즉시 그 버튼 설명으로 바뀌고 스크롤은 맨 위로 올라간다(scrollTop=0).
  //  · 버튼 클릭 · Escape 키 · 패널 닫기(최소화) · window resize/scroll 때는 지연 없이 바로 숨긴다.
  const BTN_TIP_HIDE_DELAY_MS = 250;
  let btnTipHideTimer = null;
  let btnTipHovering = false;   // 말풍선(#villa-btn-tooltip) 위에 마우스가 머무는 동안은 스크롤로 닫지 않는다
  function cancelBtnTipHide() {
    if (btnTipHideTimer) { clearTimeout(btnTipHideTimer); btnTipHideTimer = null; }
  }
  function scheduleBtnTipHide() {
    cancelBtnTipHide();
    btnTipHideTimer = setTimeout(() => { btnTipHideTimer = null; hideBtnTip(); }, BTN_TIP_HIDE_DELAY_MS);
  }
  function ensureBtnTipEl() {
    let el = document.getElementById('villa-btn-tooltip');
    if (el) return el;
    // 스크롤바를 깔끔하게(얇은 회색 바 · 트랙 없음) — 인라인 스타일로는 ::-webkit-scrollbar 를 못 정해 style 태그를 한 번만 넣는다
    if (!document.getElementById('villa-btn-tooltip-style')) {
      const st = document.createElement('style');
      st.id = 'villa-btn-tooltip-style';
      st.textContent = '#villa-btn-tooltip::-webkit-scrollbar{width:8px;height:8px;}' +
        '#villa-btn-tooltip::-webkit-scrollbar-track{background:transparent;}' +
        '#villa-btn-tooltip::-webkit-scrollbar-thumb{background:#cfd6dd;border-radius:4px;border:2px solid #ffffff;}' +
        '#villa-btn-tooltip::-webkit-scrollbar-thumb:hover{background:#9aa5b1;}' +
        '#villa-btn-tooltip{scrollbar-width:thin;scrollbar-color:#cfd6dd transparent;}';
      (document.head || document.documentElement).appendChild(st);
    }
    el = document.createElement('div');
    el.id = 'villa-btn-tooltip';
    el.setAttribute('role', 'tooltip');
    el.style.cssText = `
      position: fixed; left: 0; top: 0; display: none; visibility: hidden;
      z-index: 2147483647; box-sizing: border-box; max-width: min(760px, 92vw);
      background: #ffffff; color: #222222; border: 1px solid #d5dae0; border-radius: 8px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14); padding: 14px 16px;
      font-size: 12.5px; line-height: 1.58; font-weight: 400; text-align: left; letter-spacing: 0;
      font-family: "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif;
      white-space: pre-line; word-break: keep-all; overflow-wrap: anywhere;
      pointer-events: auto; user-select: none;
      max-height: min(85vh, 680px); overflow-y: auto; overscroll-behavior: contain;
    `;
    // 툴팁 위로 마우스가 들어오면 닫힘 예약 취소(유지) + btnTipHovering=true, 나가면 false 로 두고 250ms 뒤 닫힘(버튼으로 돌아가면 취소)
    el.addEventListener('mouseenter', () => { btnTipHovering = true; cancelBtnTipHide(); });
    el.addEventListener('mouseleave', () => { btnTipHovering = false; scheduleBtnTipHide(); });
    // 툴팁 안 휠 스크롤이 뒤쪽 페이지로 새지 않게 한 번 더 막는다(overscroll-behavior:contain 과 함께)
    el.addEventListener('wheel', (e) => { e.stopPropagation(); }, { passive: true });
    (document.body || document.documentElement).appendChild(el);
    return el;
  }

  // 툴팁 위치·폭 계산: 세로 = 버튼 위 → 아래 → 화면 안 클램프, 가로 = 버튼 오른쪽 끝 정렬 후 좌우 클램프
  function placeBtnTip(anchor) {
    const el = ensureBtnTipEl();
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const margin = 8, gap = 8;
    const r = anchor.getBoundingClientRect();
    const maxH = Math.max(120, vh - margin * 2);
    const cssMaxH = 'min(85vh, 680px)';
    el.style.display = 'block';
    el.style.visibility = 'hidden';
    el.style.maxWidth = 'min(760px, 92vw)';
    el.style.maxHeight = cssMaxH;
    el.style.overflowY = 'auto';
    el.style.overscrollBehavior = 'contain';
    el.style.pointerEvents = 'auto';
    el.style.left = '0px';
    el.style.top = '0px';
    let h = el.offsetHeight;
    // 목표 높이: 버튼 위 공간에 들어가면 그 공간(버튼을 가리지 않게), 아니면 화면 높이 안(maxH)
    const aboveH = r.top - gap - margin;
    const fitH = (aboveH >= 420) ? Math.min(aboveH, maxH) : maxH;
    // 내용이 목표 높이보다 길면 기본 폭(min(760px, 92vw))에서 화면 폭 안까지 넓혀 높이를 줄인다(최대 760px · 화면폭-24px)
    if (h > fitH) {
      const wideMax = Math.min(760, Math.max(420, vw - 24));
      for (let mw = 460; mw <= wideMax; mw += 40) {
        el.style.maxWidth = mw + 'px';
        h = el.offsetHeight;
        if (h <= fitH) break;
      }
    }
    // max-height:min(85vh,680px) 안에서 넘치면 툴팁 자체가 스크롤된다(pointer-events:auto · overscroll-behavior:contain)
    if (h > maxH) {
      el.style.maxHeight = maxH + 'px';
      h = el.offsetHeight;
    }
    const w = el.offsetWidth;
    let top;
    if (r.top - gap - h >= margin) top = r.top - gap - h;              // 버튼 위에 충분한 공간
    else if (r.bottom + gap + h <= vh - margin) top = r.bottom + gap;   // 아니면 버튼 아래
    else top = r.top - gap - h;                                        // 둘 다 없으면 화면 안으로 클램프
    if (top < margin) top = margin;
    if (top + h > vh - margin) top = Math.max(margin, vh - margin - h);
    let left = r.right - w;
    if (left < margin) left = margin;
    if (left + w > vw - margin) left = vw - margin - w;
    if (left < margin) left = margin;
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
    el.style.visibility = 'visible';
  }

  function showBtnTip(anchor) {
    const text = anchor.getAttribute('data-villa-tip') || '';
    if (!text) return;
    cancelBtnTipHide();
    const el = ensureBtnTipEl();
    el.textContent = text;
    el.scrollTop = 0;   // 다른 버튼 설명으로 바뀌면 스크롤을 맨 위로
    el.setAttribute('data-tip-for', anchor.id || '');
    placeBtnTip(anchor);
  }

  function hideBtnTip() {
    cancelBtnTipHide();
    btnTipHovering = false;
    const el = document.getElementById('villa-btn-tooltip');
    if (!el) return;
    el.style.display = 'none';
    el.style.visibility = 'hidden';
    el.removeAttribute('data-tip-for');
  }

  function attachBtnTip(anchor) {
    anchor.addEventListener('mouseenter', () => showBtnTip(anchor));
    anchor.addEventListener('mouseleave', scheduleBtnTipHide);   // 즉시 숨기지 않고 250ms 지연 — 설명글 위로 옮겨 읽을 수 있게
    anchor.addEventListener('focus', () => showBtnTip(anchor));
    anchor.addEventListener('blur', hideBtnTip);
    anchor.addEventListener('pointerdown', hideBtnTip);   // 모바일 터치에서도 버튼 누름을 가리지 않는다
    anchor.addEventListener('click', hideBtnTip);
    // 툴팁이 길어 스크롤될 때: 버튼 위에서 마우스 휠을 굴리면 툴팁 내용을 스크롤
    anchor.addEventListener('wheel', (e) => {
      const el = document.getElementById('villa-btn-tooltip');
      if (el && el.style.display === 'block' && el.style.overflowY === 'auto' && el.getAttribute('data-tip-for') === anchor.id) {
        el.scrollTop += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });
  }
  // 말풍선 내부 스크롤로는 닫지 않는다 — 캡처 단계 scroll 리스너가 #villa-btn-tooltip 자체의 스크롤 이벤트까지 잡아
  // 말풍선을 닫아 버리던 버그 수정(2027-01-02 사용자: 버튼에 마우스 갖다대면 스크롤 내렸을 때 말풍선이 사라짐)
  function btnTipIsInsideScroll(e, tipEl) {
    if (!e || !tipEl) return false;
    const t = e.target;
    if (!t) return false;
    if (t === tipEl) return true;
    return !!(tipEl.contains && tipEl.contains(t));
  }
  function btnTipScrollShouldHide(e, tipEl, hovering) {
    if (hovering) return false;                        // 말풍선 위에 마우스가 머무는 동안은 스크롤로 닫지 않는다
    if (btnTipIsInsideScroll(e, tipEl)) return false;  // 말풍선 내부 스크롤 이벤트는 무조건 무시
    return true;
  }
  window.addEventListener('resize', hideBtnTip);
  window.addEventListener('scroll', (e) => {
    const tipEl = document.getElementById('villa-btn-tooltip');
    if (!btnTipScrollShouldHide(e, tipEl, btnTipHovering)) return;
    hideBtnTip();
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Esc') hideBtnTip(); });

  // 우하단 플로팅 버튼 영역 (유형 1·3 1줄 + 지역 자동 3개 1줄 = 버튼 5개 · 매물 수집 버튼은 뺐다)
  const btnBar = document.createElement('div');
  btnBar.id = 'custom-villa-buttons';
  btnBar.style.cssText = `
    position: fixed; bottom: 90px; right: 60px; z-index: 999999;
    display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
    max-width: calc(100vw - 24px);
  `;
  document.body.appendChild(btnBar);

  const typeBtnRow = document.createElement('div');
  typeBtnRow.style.cssText = 'display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap; max-width: calc(100vw - 24px);';
  btnBar.appendChild(typeBtnRow);

  const regionBtnRow = document.createElement('div');
  regionBtnRow.style.cssText = 'display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap; max-width: calc(100vw - 24px);';
  btnBar.appendChild(regionBtnRow);

  // 툴팁 공통 꼬리 — 표 열 10개 구성 · 평수(건물/대지) · 역세권/재개발 열 안내
  //  · ① 역세권 ② 재개발 은 5개 버튼 공통, ③ 핵심 앵커 예시는 버튼마다 그 버튼 지역에서 실제로 보이는 앵커만 적는다
  //    (서울 25개구 = 앵커 없음 · 경기 = 삼성전자 기흥·판교테크노밸리·스타필드 수원/고양·롯데백화점 동탄 ·
  //     인천 = 스타필드 청라 · 유형1·유형3 = 지방 핵심 11개 시 앵커만 — 다른 지역 앵커가 툴팁에 섞이지 않게)
  const BTN_TIP_COLUMNS = [
    '■ 표 열(10개): 동 · 평수 · 평당가 · 가격 · 공시가·비율 · 실거래추정 · 층 · 역세권/재개발 · 연식 · 방/욕',
    '■ 평수(건물 / 대지): 윗줄 `건물 XX.X평` — 빌라류(A05·A06·A07·C02)는 전용면적, 단독·다가구·전원주택·상가주택·재개발(C03·D05·C04·F01)은 연면적(floorSpace·supplySpace) · 아랫줄 `대지 XX.X평` — 대지면적·대지지분(spaceInfo.landSpace) · 실제 API 면적값이 있을 때만 표시하고 없으면 `건물 -` · `대지 -` 로 두고 추측하지 않음 · 정렬은 기존 평수(빌라류 전용 · 토지 기준 행 대지) 기준 그대로'
  ];
  // ③ 핵심 앵커 줄 앞부분(공통 ①②)
  const ANCHOR_TIP_HEAD = '■ 역세권/재개발: ① 역세권 — 가장 가까운 전철역까지 직선거리(Haversine) 1km(1,000m) 이내면 초록 글씨로 역명·거리(예: 수유 320m) 표시 · OSM 전철역 좌표(data/stations.json 988역) 기준 · 1km 밖이거나 좌표가 없으면 - · 칸에 마우스를 대면 "수유역 320m (직선 1km 이내 · OSM 좌표 기준)" 또는 "가장 가까운 역: ○○역 1,100m" 로 자세히 표시 ② 재개발 — 전국 재개발·정비구역 공식 폴리곤 3,559구역 (서울 상세 2,079 + 국토교통부 VWorld 비서울 1,480, CC BY · data/redev_zones.json · 서울 2026-09-10 · VWorld 2026-12-09)에 매물 좌표가 들어가면 유형 배지(재개발·재건축·신통기획·모아타운·도심공공·정비구역 · 서울은 준공·입주·사용승인 완료 단지 뺌 · 비서울 VWorld 구역은 툴팁에 국토교통부 VWorld · 2026-12-09 기준 (추진단계 정보 없음)) 표시, 폴리곤 밖이면 매물 설명의 재개발·신통기획·모아타운·정비구역·도심공공·가로주택정비·재정비촉진 단서로 `재개발?` 같은 물음표 배지(툴팁에 확인 필요) ';
  const ANCHOR_TIP_TAIL = ' · 역세권·앵커·재개발은 줄바꿈 2~3줄, 모두 없으면 -';
  // 버튼별 ③ 핵심 앵커 문장 — 그 버튼 지역 앵커만
  const ANCHOR_TIP_BY_BTN = {
    seoul: '③ 핵심 앵커 — 서울 25개구 버튼은 역세권 1km · 재개발(서울 정비구역 폴리곤)만 표시하고 대학·기업·몰·법원 앵커는 표시하지 않음',
    gyeonggi: '③ 핵심 앵커 — 경기 앵커만: 삼성전자 기흥 · 판교테크노밸리 · 스타필드 수원 · 스타필드 고양 · 롯데백화점 동탄 중 가장 가까운 1곳까지 직선거리(Haversine) 1km(1,000m) 이내면 초록 글씨로 이름·거리(예: 삼성전자 기흥 260m) 표시 · 대학·기업은 출입구 여러 곳 중 가장 가까운 문까지 직선거리이고 툴팁에 어느 문인지 `삼성전자 기흥 정문(K1) 기준 직선거리` · 다른 지역 앵커는 표시하지 않음',
    incheon: '③ 핵심 앵커 — 인천 앵커만: 스타필드 청라까지 직선거리(Haversine) 1km(1,000m) 이내면 초록 글씨로 이름·거리(예: 스타필드 청라 540m) 표시 · 툴팁에 `핵심 앵커 기준 직선거리` · 다른 지역 앵커는 표시하지 않음',
    local: '③ 대학·핵심 앵커 — 지방 핵심 11개 시 앵커만: 대학 7곳(부산대 · 부경대 · 경북대 · 충남대 · KAIST · 전남대 · 전북대) · 기업·특구(삼성전자 천안 · 삼성전자 온양 · SK하이닉스 청주 · 대덕특구) · 백화점·복합몰(더현대 광주 · 더 그레이트 광주 · 대구신세계 · 롯데 전주) · 법원(부산지법 · 대구지법 · 대전지법 · 울산지법 · 전주지법) 중 가장 가까운 1곳까지 직선거리(Haversine) 1km(1,000m) 이내면 초록 글씨로 이름·거리(예: 경북대 180m) 표시 · 대학·기업은 출입구(정문·북문·동문·서문·쪽문·후문 등) 여러 곳 중 가장 가까운 문까지 직선거리로 재고 툴팁에 어느 문인지 `경북대 북문 기준 직선거리` · 몰·법원은 `핵심 앵커 기준 직선거리` · 수도권 앵커는 표시하지 않음'
  };
  // 버튼 하나의 툴팁 꼬리 = [표 열, 평수, 역세권/재개발(그 버튼 지역 앵커만)]
  function btnTipColumns(region) {
    return BTN_TIP_COLUMNS.concat([ANCHOR_TIP_HEAD + (ANCHOR_TIP_BY_BTN[region] || ANCHOR_TIP_BY_BTN.local) + ANCHOR_TIP_TAIL]);
  }

  // 유형1·유형3 전국 핵심지 버튼 2종 (네이버 그린 라이트 아웃라인) — 버튼은 총 5개(유형 2 + 지역 자동 3)
  const TYPE_BTN_DEFS = [
    {
      key: 'type1', id: 'custom-villa-type1', text: TYPE1_NAME,
      tip: [
      '유형1 · 단독·다가구·상가주택 — 지방 핵심 11개 시(부산·대구·광주·대전·울산·세종·전주·창원·청주·천안·아산) 해당 52개 구를 순서대로 돌며 ⭐ 선호 핵심지 70곳 동의 단독/다가구·상가주택 매물을 토지 평당가 기준으로 모읍니다.',
      '■ 지역: 지방 핵심 11개 시 52개 구 (서울·인천·경기 수도권 없음) · 표시 동: ⭐ 선호 핵심지 70곳 동만 — 시도+시군구+법정동 쌍 매칭(동명이인 0건) · 나머지 동은 공시가 조회 전에 생략)',
      '· 부산 16: 부산진구 · 동구 · 남구 · 동래구 · 연제구 · 수영구 · 해운대구 · 중구 · 서구 · 영도구 · 북구 · 사하구 · 금정구 · 강서구 · 사상구 · 기장군',
      '· 대구 9: 수성구 · 달서구 · 중구 · 동구 · 서구 · 남구 · 북구 · 달성군 · 군위군',
      '· 광주 5: 남구 · 동구 · 서구 · 북구 · 광산구',
      '· 대전 5: 유성구 · 서구 · 중구 · 동구 · 대덕구',
      '· 울산 5: 남구 · 중구 · 동구 · 북구 · 울주군',
      '· 세종 1: 세종시',
      '· 전주 2: 덕진구 · 완산구',
      '· 창원 5: 성산구 · 마산합포구 · 의창구 · 마산회원구 · 진해구',
      '· 청주 2: 청주시 흥덕구 · 청주시 서원구',
      '· 천안·아산 2: 천안시 서북구 · 아산시',
      '■ 거래·유형: 매매 / 단독/다가구(C03)·상가주택(D05) — 평당가는 토지 평당가(매매가 ÷ 대지 평수)',
      '■ 가격: 비수도권 2억 2,000만 원 이하 (지방 핵심 11개 시)',
      '■ 연식: 제한 없음',
      '■ 면적·동: 대지 10평 이상 · 읍·면·리 매물은 뺌(⭐ 핵심지인 아산시 배방읍 북수리·장재리는 포함) · 건물 통매매가 아니면(전유부 있음) 전체 대지가 아니라 전유부 비율만큼의 대지지분으로 계산 · 층/호실 부분 매매(B1·3층 등)는 표에 넣지 않음',
      '■ 위장·부분매매 거르기: ① 목록 요약(매물명+특징 설명)에 다세대·연립(주택)·빌라·도시형생활주택(도생)·구분등기·오피스텔·호실·전유·원룸·투룸·쓰리룸·고시원 단서가 있거나 매물명이 아파트면 표에 넣지 않음 · ② 부분매매 단서(건물만·건물부분·부분매매·부속토지·토지지분·지분매매·층만·세대만·호실매매)도 표에 넣지 않음 · ③ 상세 중개사 설명(ArticleRealtorDescription)에서도 다세대·연립주택·도시형생활·도생·구분등기·오피스텔·호실·전유·원룸·투룸·쓰리룸·고시원과 부분매매 단서를 거름 — 빌라·아파트·연립은 중개사 홍보문 오탐이 있어 목록 요약에서만 봄 · ④ 구조적: 연면적이 대지의 1.5배를 넘는데 동네 토지 평당가 대비 -75% 이하면 부분매매로 보고 표에 넣지 않음',
      '■ 시세·공시가 기준: 동네 토지 평당가 중간값 700만 원 초과 지역만 (⭐ 선호 핵심지 70곳은 700만 문턱 해제 — 동네 기준 대비 -30% 이하 · 2억 2,000만 이하 · 대지 10평 이상만 보면 됨) · 매물 토지 평당가가 동네 기준 대비 -30% 이하 · ⭐ 핵심지 동은 최근 1년 실거래 0건이어도 빼지 않음: 1년 0건 동만 5년 실거래(2022~2026)로 보충해 5년 실거래 기준으로 비교하고, 5년도 0건인 핵심지 동은 동 5년 0건 → 구 중간값 추정치(같은 시군구 동 중간값 · 읍·면·리 뺌)로 실거래추정을 채워 무조건 표시(구 중간값도 없으면 실거래추정 -) · 공시가·비율은 - (단독·다가구·상가주택은 호별 공시가 미제공) · 실거래추정 = 동네 토지 평당가 중간값(단독/다가구 버킷 3건↑ 우선 → 전체) × 대지 평수',
      ...btnTipColumns('local'),
      '■ 정렬: ⭐ 선호 핵심지 70곳(동 기준) 먼저 → 할인율 높은 순 · 표 머리글을 누르면 오름/내림 전환'
    ].join('\n')
    },
    {
      key: 'type3', id: 'custom-villa-type3', text: TYPE3_NAME,
      tip: [
      '유형3 · 다세대·연립·도시형생활주택 — 지방 핵심 11개 시(부산·대구·광주·대전·울산·세종·전주·창원·청주·천안·아산) 해당 52개 구를 순서대로 돌며 ⭐ 선호 핵심지 70곳 동의 빌라·연립·다세대·도시형생활주택 매물을 모읍니다.',
      '■ 지역: 지방 핵심 11개 시 52개 구 (서울·인천·경기 수도권 없음) · 표시 동: ⭐ 선호 핵심지 70곳 동만 — 시도+시군구+법정동 쌍 매칭(동명이인 0건) · 나머지 동은 공시가 조회 전에 생략)',
      '· 부산 16: 부산진구 · 동구 · 남구 · 동래구 · 연제구 · 수영구 · 해운대구 · 중구 · 서구 · 영도구 · 북구 · 사하구 · 금정구 · 강서구 · 사상구 · 기장군',
      '· 대구 9: 수성구 · 달서구 · 중구 · 동구 · 서구 · 남구 · 북구 · 달성군 · 군위군',
      '· 광주 5: 남구 · 동구 · 서구 · 북구 · 광산구',
      '· 대전 5: 유성구 · 서구 · 중구 · 동구 · 대덕구',
      '· 울산 5: 남구 · 중구 · 동구 · 북구 · 울주군',
      '· 세종 1: 세종시',
      '· 전주 2: 덕진구 · 완산구',
      '· 창원 5: 성산구 · 마산합포구 · 의창구 · 마산회원구 · 진해구',
      '· 청주 2: 청주시 흥덕구 · 청주시 서원구',
      '· 천안·아산 2: 천안시 서북구 · 아산시',
      '■ 거래·유형: 매매 / 빌라·연립·다세대·도시형생활주택(도생) — A05 연립·A06 다세대·A07 도시형생활주택·C02 빌라',
      '■ 가격: 비수도권 2억 2,000만 원 이하 (지방 핵심 11개 시)',
      '■ 연식: 제한 없음',
      '■ 면적·동: 전용 10평 이상 · 읍·면·리 매물은 뺌(⭐ 핵심지인 아산시 배방읍 북수리·장재리는 포함)',
      '■ 빌라류 근린생활시설(근생) 거르기: 제목·한줄소개·상세설명·용도(건축물용도)에 근린생활시설·근생·근생빌라·근생주택·1종근생·2종근생 단서가 있으면 표에 넣지 않습니다("근생 아님"·"근린생활시설 아님" 같은 명시적 부정은 통과)',
      '■ 시세·공시가 기준: 실거래추정 -30% 이하 (국토부 연립·다세대 실거래 중간값 × 전용면적, 전국 3단 키까지) · ⭐ 핵심지 동은 최근 1년 실거래 0건이어도 빼지 않음: 1년 0건 동만 5년 실거래(2022~2026)로 보충해 5년 실거래 기준으로 비교하고, 5년도 0건인 핵심지 동은 동 5년 0건 → 구 중간값 추정치(같은 시군구 동 중간값 · 읍·면·리 뺌)로 실거래추정을 채워 표본 부족으로 -30% 문턱 없이 표시(구 중간값도 없으면 실거래추정 -) · 공시가 비율 130% 이하 (공시가 없음 포함) · 저/N층은 반지하 호실을 먼저 봅니다',
      ...btnTipColumns('local'),
      '■ 정렬: ⭐ 선호 핵심지 70곳(동 기준) 먼저 → 할인율 높은 순 · 표 머리글을 누르면 오름/내림 전환'
    ].join('\n')
    }
  ];
  TYPE_BTN_DEFS.forEach((def) => {
    const b = document.createElement('button');
    b.id = def.id;
    b.type = 'button';
    b.textContent = def.text;
    b.setAttribute('data-villa-tip', def.tip);   // title 속성을 두지 않는다 — 브라우저 기본 툴팁이 커스텀 툴팁과 겹쳐 뜨지 않게
    b.style.cssText = `
      background: #ffffff; color: #02a84c; border: 1.5px solid #03c75a; border-radius: 10px;
      padding: 9px 13px; font-weight: 700; font-size: 12.5px; cursor: pointer;
      box-shadow: 0 4px 12px rgba(3, 199, 90, 0.18);
    `;
    b.onclick = () => runTypeAuto(def.key);
    attachBtnTip(b);
    typeBtnRow.appendChild(b);
  });

  // 지역 자동 순회 버튼 3종 (네이버 그린 아웃라인 · 실행 중인 버튼만 빨간 ■ 중지)
  const AUTO25_BTN_TITLES = {
    seoul: [
      '서울 25개구 자동 — 서울 25개 구를 순서대로 돌며 아래 고정 조건에 맞는 매물을 한 표에 모읍니다.',
      '■ 지역: 서울 25개구 (25개) — 종로구 · 중구 · 용산구 · 성동구 · 광진구 · 동대문구 · 중랑구 · 성북구 · 강북구 · 도봉구 · 노원구 · 은평구 · 서대문구 · 마포구 · 양천구 · 강서구 · 구로구 · 금천구 · 영등포구 · 동작구 · 관악구 · 서초구 · 강남구 · 송파구 · 강동구',
      '■ 거래·유형: 매매 / 빌라·연립·도생·재개발·단독/다가구·전원주택·상가주택 — A05 연립·A06 다세대·A07 도시형생활주택(도생)·C02 빌라·F01 재개발·C03 단독/다가구·C04 전원주택·D05 상가주택',
      '■ 가격: 매매가 1억 5,000만 원 이하',
      '■ 연식: 사용승인일 10년 이상 (2027년 기준 2017년 이하 준공 · 2018년 이후 준공은 안 나옴 · 연식 미확인 매물도 뺌)',
      '■ 면적·동: 전용 10평 이상 · 읍·면·리 매물은 뺌 · 저/N층은 반지하 호실을 먼저 봅니다',
      '■ 빌라류 근린생활시설(근생) 거르기: 빌라류(A05 연립·A06 다세대·A07 도시형생활주택·C02 빌라) 매물의 제목·한줄소개·상세설명·용도(건축물용도)에 근린생활시설·근생·근생빌라·근생주택·1종근생·2종근생 단서가 있으면 표에 넣지 않습니다("근생 아님"·"근린생활시설 아님" 같은 명시적 부정은 통과) — 진짜 상가주택(D05)·단독/다가구(C03)·전원주택(C04)·재개발(F01)은 1층 상가가 본래 용도라 그대로 둡니다',
      '■ 시세·공시가 기준: 전용 10평 이상 · 실거래추정가 대비 -30% 이하 · 공시가 비율 130% 이하 (공시가 없음 포함) — 빌라·연립·도생은 연립·다세대 실거래 중간값과 호별 공시가로, 단독/다가구·전원주택·상가주택·재개발은 동네 토지 평당가(700만 원 초과 지역 · -30% 이하)로 보고 공시가·비율은 - · 1년 실거래 0건 동은 5년 실거래(2022~2026)로 보충해 5년 실거래 기준으로 비교하고, 5년도 0건인 동은 동 5년 0건 → 구 중간값 추정치(같은 시군구 동 중간값 · 읍·면·리 뺌 · 표본 부족으로 -30% 문턱 없이 표시 · 구 중간값도 없으면 실거래추정 -) · 실거래 표본이 3건 미만인 동은 1건 착시를 막기 위해 구 중간값 추정치로 안전 폴백(동 실거래 N건(표본 3건 미만) → 구 중간값 추정치 · -30% 문턱 없음) · 단독/다가구·전원주택·상가주택은 위장·부분매매 필터(유형1과 동일 4단계)를 통과한 매물만',
      ...btnTipColumns('seoul'),
      '■ 정렬: 동네별 묶음(동네 순위·평균 평당가순) · 표 머리글을 누르면 오름/내림 전환'
    ].join('\n'),
    incheon: [
      '인천 5개 자동 — 인천 5개 구를 순서대로 돌며 아래 고정 조건에 맞는 매물을 한 표에 모읍니다.',
      '■ 지역: 인천 5개 구 (5개) — 부평구 · 남동구 · 연수구 · 미추홀구 · 서해구',
      '■ 서울급 입지 컷(핵심 동 화이트리스트): 경기·인천은 구(시군구) 숫자 컷이 아니라 시군구+법정동 쌍 화이트리스트(isMetroCoreDong · 인천 5개 구 27곳 · 경기 22개 시·구 139곳 = 166곳)에 있는 서울급 핵심 동만 남깁니다 — 철도·역세권·대규모 주거/업무·준서울 입지 · 사리현동·산황동·문봉동·설문동·성석동·지영동·중산동 같은 외곽·농지·전원 동은 100% 차단(1건 고가 거래 착시 차단) · 동명이인 타 구 혼입 방지(시군구+동 쌍 매칭: 예 부평구·남동구·연수구·미추홀구·서해구 밖 같은 이름 동 차단) · 빌라류·단독/다가구·전원주택·상가주택·재개발 모두 · ⭐ 핵심 동 표시',
      '■ 거래·유형: 매매 / 빌라·연립·도생·재개발·단독/다가구·전원주택·상가주택 — A05 연립·A06 다세대·A07 도시형생활주택(도생)·C02 빌라·F01 재개발·C03 단독/다가구·C04 전원주택·D05 상가주택',
      '■ 가격: 매매가 1억 5,000만 원 이하',
      '■ 연식: 사용승인일 10년 이상 (2027년 기준 2017년 이하 준공 · 2018년 이후 준공은 안 나옴 · 연식 미확인 매물도 뺌)',
      '■ 면적·동: 전용 10평 이상 · 읍·면·리 매물은 뺌 · 저/N층은 반지하 호실을 먼저 봅니다',
      '■ 빌라류 근린생활시설(근생) 거르기: 빌라류(A05 연립·A06 다세대·A07 도시형생활주택·C02 빌라) 매물의 제목·한줄소개·상세설명·용도(건축물용도)에 근린생활시설·근생·근생빌라·근생주택·1종근생·2종근생 단서가 있으면 표에 넣지 않습니다("근생 아님"·"근린생활시설 아님" 같은 명시적 부정은 통과) — 진짜 상가주택(D05)·단독/다가구(C03)·전원주택(C04)·재개발(F01)은 1층 상가가 본래 용도라 그대로 둡니다',
      '■ 시세·공시가 기준: 전용 10평 이상 · 실거래추정가 대비 -30% 이하 · 공시가 비율 130% 이하 (공시가 없음 포함) — 빌라·연립·도생은 연립·다세대 실거래 중간값과 호별 공시가로, 단독/다가구·전원주택·상가주택·재개발은 동네 토지 평당가(서울급 핵심 동 화이트리스트 통과 동 · -30% 이하)로 보고 공시가·비율은 - · 1년 실거래 0건 동은 5년 실거래(2022~2026)로 보충해 5년 실거래 기준으로 비교하고, 5년도 0건인 동은 동 5년 0건 → 구 중간값 추정치(같은 시군구 동 중간값 · 읍·면·리 뺌 · 표본 부족으로 -30% 문턱 없이 표시 · 구 중간값도 없으면 실거래추정 -) · 실거래 표본이 3건 미만인 동은 1건 착시를 막기 위해 구 중간값 추정치로 안전 폴백(동 실거래 N건(표본 3건 미만) → 구 중간값 추정치 · -30% 문턱 없음) · 단독/다가구·전원주택·상가주택은 위장·부분매매 필터(유형1과 동일 4단계)를 통과한 매물만',
      ...btnTipColumns('incheon'),
      '■ 정렬: 동네별 묶음(동네 순위·평균 평당가순) · 표 머리글을 누르면 오름/내림 전환'
    ].join('\n'),
    gyeonggi: [
      '경기 22개 자동 — 경기 22개 시·구를 순서대로 돌며 아래 고정 조건에 맞는 매물을 한 표에 모읍니다.',
      '■ 지역: 경기 22개 시·구 (22개) — 과천시 · 성남시 분당구 · 성남시 수정구 · 성남시 중원구 · 광명시 · 하남시 · 구리시 · 안양시 동안구 · 안양시 만안구 · 의왕시 · 군포시 · 부천시 원미구 · 부천시 소사구 · 부천시 오정구 · 고양시 덕양구 · 고양시 일산동구 · 수원시 영통구 · 수원시 팔달구 · 용인시 수지구 · 용인시 기흥구 · 수원시 장안구 · 화성시 동탄구',
      '■ 서울급 입지 컷(핵심 동 화이트리스트): 경기·인천은 구(시군구) 숫자 컷이 아니라 시군구+법정동 쌍 화이트리스트(isMetroCoreDong · 경기 22개 시·구 139곳 · 인천 5개 구 27곳 = 166곳)에 있는 서울급 핵심 동만 남깁니다 — 철도·역세권·대규모 주거/업무·준서울 입지 · 사리현동·산황동·문봉동·설문동·성석동·지영동·중산동 같은 외곽·농지·전원 동은 100% 차단(1건 고가 거래 착시 차단) · 동명이인 타 구 혼입 방지(시군구+동 쌍 매칭) · 빌라류·단독/다가구·전원주택·상가주택·재개발 모두 · ⭐ 핵심 동 표시',
      '■ 거래·유형: 매매 / 빌라·연립·도생·재개발·단독/다가구·전원주택·상가주택 — A05 연립·A06 다세대·A07 도시형생활주택(도생)·C02 빌라·F01 재개발·C03 단독/다가구·C04 전원주택·D05 상가주택',
      '■ 가격: 매매가 1억 5,000만 원 이하',
      '■ 연식: 사용승인일 10년 이상 (2027년 기준 2017년 이하 준공 · 2018년 이후 준공은 안 나옴 · 연식 미확인 매물도 뺌)',
      '■ 면적·동: 전용 10평 이상 · 읍·면·리 매물은 뺌 · 저/N층은 반지하 호실을 먼저 봅니다',
      '■ 빌라류 근린생활시설(근생) 거르기: 빌라류(A05 연립·A06 다세대·A07 도시형생활주택·C02 빌라) 매물의 제목·한줄소개·상세설명·용도(건축물용도)에 근린생활시설·근생·근생빌라·근생주택·1종근생·2종근생 단서가 있으면 표에 넣지 않습니다("근생 아님"·"근린생활시설 아님" 같은 명시적 부정은 통과) — 진짜 상가주택(D05)·단독/다가구(C03)·전원주택(C04)·재개발(F01)은 1층 상가가 본래 용도라 그대로 둡니다',
      '■ 시세·공시가 기준: 전용 10평 이상 · 실거래추정가 대비 -30% 이하 · 공시가 비율 130% 이하 (공시가 없음 포함) — 빌라·연립·도생은 연립·다세대 실거래 중간값과 호별 공시가로, 단독/다가구·전원주택·상가주택·재개발은 동네 토지 평당가(서울급 핵심 동 화이트리스트 통과 동 · -30% 이하)로 보고 공시가·비율은 - · 1년 실거래 0건 동은 5년 실거래(2022~2026)로 보충해 5년 실거래 기준으로 비교하고, 5년도 0건인 동은 동 5년 0건 → 구 중간값 추정치(같은 시군구 동 중간값 · 읍·면·리 뺌 · 표본 부족으로 -30% 문턱 없이 표시 · 구 중간값도 없으면 실거래추정 -) · 실거래 표본이 3건 미만인 동은 1건 착시를 막기 위해 구 중간값 추정치로 안전 폴백(동 실거래 N건(표본 3건 미만) → 구 중간값 추정치 · -30% 문턱 없음) · 단독/다가구·전원주택·상가주택은 위장·부분매매 필터(유형1과 동일 4단계)를 통과한 매물만',
      ...btnTipColumns('gyeonggi'),
      '■ 정렬: 동네별 묶음(동네 순위·평균 평당가순) · 표 머리글을 누르면 오름/내림 전환'
    ].join('\n'),
    seoulgap: [
      '서울 갭 1억↓ — 서울 25개 구를 순서대로 돌며 매매가 3억 이하 · 실거래추정 -30%↓ · 공시가 130%↓ 조건에 맞는 전세 승계(전세 낀) 물건만 골라 갭(매매가 − 전세보증금) 1억 이하 매물을 한 표에 모읍니다. 서울 25개구 자동과 같은 실거래추정 -30%↓ · 공시가 비율 130%↓ 필터를 그대로 적용하고 매매가 상한만 3억 이하로 바꾼 파생 모드입니다.',
      '■ 지역: 서울 25개구 (25개) — 종로구 · 중구 · 용산구 · 성동구 · 광진구 · 동대문구 · 중랑구 · 성북구 · 강북구 · 도봉구 · 노원구 · 은평구 · 서대문구 · 마포구 · 양천구 · 강서구 · 구로구 · 금천구 · 영등포구 · 동작구 · 관악구 · 서초구 · 강남구 · 송파구 · 강동구',
      '■ 거래·유형: 매매 / 빌라·연립·도생·재개발·단독/다가구·전원주택·상가주택 — A05 연립·A06 다세대·A07 도시형생활주택(도생)·C02 빌라·F01 재개발·C03 단독/다가구·C04 전원주택·D05 상가주택 (서울 25개구 자동과 같은 유형)',
      '■ 가격: 매매가 3억 원 이하 (dealPrice max 300,000,000원 · 네이버 요청 필터와 표 필터 양쪽에 적용)',
      '■ 연식: 사용승인일 10년 이상 (2027년 기준 2017년 이하 준공 · 2018년 이후 준공은 안 나옴 · 연식 미확인 매물도 뺌)',
      '■ 면적·동: 전용 10평 이상 · 읍·면·리 매물은 뺌 · 저/N층은 반지하 호실을 먼저 봅니다',
      '■ 빌라류 근린생활시설(근생) 거르기: 빌라류(A05 연립·A06 다세대·A07 도시형생활주택·C02 빌라) 매물의 제목·한줄소개·상세설명·용도(건축물용도)에 근린생활시설·근생·근생빌라·근생주택·1종근생·2종근생 단서가 있으면 표에 넣지 않습니다("근생 아님"·"근린생활시설 아님" 같은 명시적 부정은 통과) — 진짜 상가주택(D05)·단독/다가구(C03)·전원주택(C04)·재개발(F01)은 1층 상가가 본래 용도라 그대로 둡니다',
      '■ 전세 승계 + 갭 1억 이하: 매물 상세 페이지의 기전세금(previousDeposit, 전세를 안고 매매하는 보증금)이 확인되는 물건만 남깁니다 — 월세·반전세(기월세 previousMonthlyRent 있음)는 뺌 · 빈집(공실·입주가능·즉시입주)처럼 전세 승계 문구가 없는 물건도 뺌 · 전세 승계 문구만 있고 보증금 금액이 확인되지 않는 물건도 뺌 · 갭 = 매매가 − 전세보증금 이 1억 원 이하인 물건만 (전세보증금이 매매가 이상인 무갭·역전세도 갭이 1억 이하면 포함)',
      '■ 시세·공시가 기준: 서울 25개구 자동과 동일 — 실거래추정 -30%↓ · 공시가 비율 130%↓ (공시가 없음 포함) — 빌라·연립·도생은 연립·다세대 실거래 중간값(rh_estimate.json)과 호별 공시가로, 단독/다가구·전원주택·상가주택·재개발은 동네 토지 평당가(sh_estimate.json · 700만 원 초과 지역 · -30% 이하)로 보고 공시가·비율은 - · 1년 실거래 0건 동은 5년 실거래(2022~2026)로 보충해 5년 실거래 기준으로 비교하고, 5년도 0건인 동은 동 5년 0건 → 구 중간값 추정치(같은 시군구 동 중간값 · 읍·면·리 뺌 · 표본 부족으로 -30% 문턱 없이 표시 · 구 중간값도 없으면 실거래추정 -) · 실거래 표본이 3건 미만인 동은 1건 착시를 막기 위해 구 중간값 추정치로 안전 폴백 · 실조회 공시가 비율 130% 초과는 표에 넣지 않고 130% 이하는 130↓ 블루 배지로 강조 · 공시가 없음은 그대로 표시 · 공시가·비율 칸은 자동으로 채웁니다 · 위장·부분매매 필터(유형1과 동일 4단계)는 서울 25개구 자동과 똑같이 단독/다가구·전원주택·상가주택에 적용 · 표 가격 칸에 매매 · 전세 · 갭 배지(갭 8,500만)를 3줄로 표시',
      '■ 조회 순서: ① 목록에서 매매가 3억 이하 · 전용 10평 이상 · 읍·면·리 · 위장·부분매매를 먼저 거르고 ② 실거래추정 -30%↓ 선필터로 추정가 대비 -30%보다 덜 싼 매물을 상세 페이지를 열기 전에 뺍니다(미달 매물은 상세 확인을 건너뛰어 빠름) ③ 남은 후보만 상세 페이지(/articles/매물번호)를 열어 기전세금을 실측하고 갭 1억 이하를 확인하며 방·욕실 수를 함께 채웁니다(건당 0.25~0.45초) ④ 통과한 빌라류 매물은 공시가·비율을 차례로 자동 조회합니다(건당 0.4~0.8초) · 진행줄 N/25 OO구 · N건 · ■ 중지로 멈추면 ▶ 이어서로 그 구부터 이어서 조회',
      ...btnTipColumns('seoul'),
      '■ 정렬: 동네별 묶음 · 같은 동 안에서 갭(매매가 − 전세보증금) 오름차순 · 표 머리글을 누르면 오름/내림 전환'
    ].join('\n')
  };
  // 왼쪽부터 서울 · 경기 · 인천 순으로 배치 (매물 수집 버튼은 뺐다 — 버튼 5개)
  ['seoul', 'gyeonggi', 'incheon'].forEach((key) => {
    const region = REGION_SETS[key];
    const b = document.createElement('button');
    b.id = region.btnId;
    b.type = 'button';
    b.textContent = region.btnText;
    b.setAttribute('data-villa-tip', AUTO25_BTN_TITLES[key]);   // title 속성 없음 — 커스텀 툴팁(data-villa-tip)만 사용
    b.style.cssText = `
      background: #ffffff; color: #02a84c; border: 1.5px solid #03c75a; border-radius: 10px;
      padding: 9px 13px; font-weight: 700; font-size: 12.5px; cursor: pointer;
      box-shadow: 0 4px 12px rgba(3, 199, 90, 0.18);
    `;
    b.onclick = () => runAuto25(key);
    attachBtnTip(b);
    regionBtnRow.appendChild(b);
  });
  // 6번째 버튼 — 서울 갭 1억↓ (서울 25개구 파생 모드 · 매매가 3억 이하 · 전세 승계 · 갭 1억 이하)
  (function () {
    const b = document.createElement('button');
    b.id = 'custom-villa-gap';
    b.type = 'button';
    b.textContent = SEOUL_GAP_NAME;
    b.setAttribute('data-villa-tip', AUTO25_BTN_TITLES.seoulgap);   // title 속성 없음 — 커스텀 툴팁(data-villa-tip)만 사용
    b.style.cssText = `
      background: #ffffff; color: #02a84c; border: 1.5px solid #03c75a; border-radius: 10px;
      padding: 9px 13px; font-weight: 700; font-size: 12.5px; cursor: pointer;
      box-shadow: 0 4px 12px rgba(3, 199, 90, 0.18);
    `;
    b.onclick = () => runSeoulGap();
    attachBtnTip(b);
    regionBtnRow.appendChild(b);
  })();

})();
