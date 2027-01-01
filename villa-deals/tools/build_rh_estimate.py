#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""국토교통부 연립·다세대 매매 실거래가 API → villa-deals/data/rh_estimate.json 집계 빌더.

- 인증키: vault 이름 비밀값 DATA_GO_KR_SERVICE_KEY (환경변수로만 읽는다. 값은 절대 출력하지 않는다)
  실행 예)  DATA_GO_KR_SERVICE_KEY="$DATA_GO_KR_SERVICE_KEY" python3 build_rh_estimate.py
  (vault의 named secret 은 셸 명령에서 이 이름으로 환경변수에 주입된다)
- 대상: 전국 256개 시·군·구 (2026.7 행정개편 반영)
    서울 25 + 인천 11 + 경기 47 = 수도권 83 (기존 키 형식 `구군|동` 그대로 호환)
    부산 16 · 대구 9 · 대전 5 · 울산 5 · 세종 1 · 전남광주 27 · 강원 18 · 충북 14 · 충남 16 ·
    전북 15 · 경북 23 · 경남 22 · 제주 2 = 지방 173 (`시도|구군|동` 키로 시도까지 구분)
  ※ 2026.7.1 시행: 광주광역시+전라남도 → 전남광주통합특별시(시도코드 12), 강원 51·전북 52 코드 개편 반영.
  ※ 시군구 코드·이름은 fin.land.naver.com `front-api/v1/legalDivision/subInfoList`(GUN) 실측 기준.
- 기간: 최근 12개월 (202601~202612)
- 산출물: 집계 통계 JSON 뿐. 원시 거래·인증키는 저장/커밋하지 않는다.

사용법:
  python3 build_rh_estimate.py                  # 전체 수집 후 집계(캐시 없음)
  python3 build_rh_estimate.py --cache-dir DIR  # 응답 XML을 DIR에 캐시(재실행 시 건너뜀)
  python3 build_rh_estimate.py --budget-seconds 240 --cache-dir DIR   # 시간 예산 안에서만 호출 후 종료
  python3 build_rh_estimate.py --assemble-only --cache-dir DIR        # 캐시만으로 JSON 재집계
  python3 build_rh_estimate.py --assemble-only --cache-dir DIR --exclude-eupmyeonri  # 읍·면·리 동명 제외
"""
import argparse
import collections
import gzip
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

BASE = "https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_PATH = os.path.normpath(os.path.join(HERE, "..", "data", "rh_estimate.json"))
MONTHS = ["2026%02d" % m for m in range(1, 13)]
ROWS_PER_PAGE = 1000

# 수도권 3개 시도는 기존 북마클릿 호환을 위해 키를 `구군|동` 2단으로 유지한다(83개 구·군 이름이 서로 겹치지 않음).
# 지방은 같은 이름의 구(중구·동구·서구·남구·북구 등)가 여러 시도에 있으므로 `시도|구군|동` 3단 키로 구분한다.
METRO_SIDO = ("서울", "인천", "경기")

# (LAWD_CD 5자리, 구군명, 시도명)
# 2026.7 인천 개편(제물포·영종·검단·서해구)·화성 4개 구·전남광주통합특별시(12)·강원(51)·전북(52) 코드는
# 국토부 API가 실제로 응답하는 신 코드만 넣었다(폐지된 옛 코드 28110·28140·28260·41590·42xxx·45xxx·29xxx·46xxx 은 0건).
DISTRICTS = [
    # ── 서울 25개 자치구 ──
    ("11110", "종로구", "서울"), ("11140", "중구", "서울"), ("11170", "용산구", "서울"), ("11200", "성동구", "서울"),
    ("11215", "광진구", "서울"), ("11230", "동대문구", "서울"), ("11260", "중랑구", "서울"), ("11290", "성북구", "서울"),
    ("11305", "강북구", "서울"), ("11320", "도봉구", "서울"), ("11350", "노원구", "서울"), ("11380", "은평구", "서울"),
    ("11410", "서대문구", "서울"), ("11440", "마포구", "서울"), ("11470", "양천구", "서울"), ("11500", "강서구", "서울"),
    ("11530", "구로구", "서울"), ("11545", "금천구", "서울"), ("11560", "영등포구", "서울"), ("11590", "동작구", "서울"),
    ("11620", "관악구", "서울"), ("11650", "서초구", "서울"), ("11680", "강남구", "서울"), ("11710", "송파구", "서울"),
    ("11740", "강동구", "서울"),
    # ── 인천 11개 구·군 (2026.7 개편: 제물포·영종·검단·서해구) ──
    ("28125", "제물포구", "인천"), ("28155", "영종구", "인천"), ("28177", "미추홀구", "인천"), ("28185", "연수구", "인천"),
    ("28200", "남동구", "인천"), ("28237", "부평구", "인천"), ("28245", "계양구", "인천"), ("28275", "서해구", "인천"),
    ("28290", "검단구", "인천"), ("28710", "강화군", "인천"), ("28720", "옹진군", "인천"),
    # ── 경기 47개 시·군·구 (화성시 4개 구 포함) ──
    ("41111", "수원시 장안구", "경기"), ("41113", "수원시 권선구", "경기"), ("41115", "수원시 팔달구", "경기"),
    ("41117", "수원시 영통구", "경기"), ("41131", "성남시 수정구", "경기"), ("41133", "성남시 중원구", "경기"),
    ("41135", "성남시 분당구", "경기"), ("41150", "의정부시", "경기"), ("41171", "안양시 만안구", "경기"),
    ("41173", "안양시 동안구", "경기"), ("41192", "부천시 원미구", "경기"), ("41194", "부천시 소사구", "경기"),
    ("41196", "부천시 오정구", "경기"), ("41210", "광명시", "경기"), ("41220", "평택시", "경기"), ("41250", "동두천시", "경기"),
    ("41271", "안산시 상록구", "경기"), ("41273", "안산시 단원구", "경기"), ("41281", "고양시 덕양구", "경기"),
    ("41285", "고양시 일산동구", "경기"), ("41287", "고양시 일산서구", "경기"), ("41290", "과천시", "경기"),
    ("41310", "구리시", "경기"), ("41360", "남양주시", "경기"), ("41370", "오산시", "경기"), ("41390", "시흥시", "경기"),
    ("41410", "군포시", "경기"), ("41430", "의왕시", "경기"), ("41450", "하남시", "경기"), ("41461", "용인시 처인구", "경기"),
    ("41463", "용인시 기흥구", "경기"), ("41465", "용인시 수지구", "경기"), ("41480", "파주시", "경기"),
    ("41500", "이천시", "경기"), ("41550", "안성시", "경기"), ("41570", "김포시", "경기"), ("41591", "화성시 만세구", "경기"),
    ("41593", "화성시 효행구", "경기"), ("41595", "화성시 병점구", "경기"), ("41597", "화성시 동탄구", "경기"),
    ("41610", "광주시", "경기"), ("41630", "양주시", "경기"), ("41650", "포천시", "경기"), ("41670", "여주시", "경기"),
    ("41800", "연천군", "경기"), ("41820", "가평군", "경기"), ("41830", "양평군", "경기"),
    # ── 부산 16개 구·군 ──
    ("26110", "중구", "부산"), ("26140", "서구", "부산"), ("26170", "동구", "부산"), ("26200", "영도구", "부산"),
    ("26230", "부산진구", "부산"), ("26260", "동래구", "부산"), ("26290", "남구", "부산"), ("26320", "북구", "부산"),
    ("26350", "해운대구", "부산"), ("26380", "사하구", "부산"), ("26410", "금정구", "부산"), ("26440", "강서구", "부산"),
    ("26470", "연제구", "부산"), ("26500", "수영구", "부산"), ("26530", "사상구", "부산"), ("26710", "기장군", "부산"),
    # ── 대구 9개 구·군 ──
    ("27110", "중구", "대구"), ("27140", "동구", "대구"), ("27170", "서구", "대구"), ("27200", "남구", "대구"),
    ("27230", "북구", "대구"), ("27260", "수성구", "대구"), ("27290", "달서구", "대구"), ("27710", "달성군", "대구"),
    ("27720", "군위군", "대구"),
    # ── 전남광주통합특별시 27개 구·군 (2026.7 광주+전남 통합, 시도코드 12) ──
    ("12110", "목포시", "전남광주"), ("12130", "여수시", "전남광주"), ("12150", "순천시", "전남광주"), ("12170", "나주시", "전남광주"),
    ("12190", "광양시", "전남광주"), ("12210", "동구", "전남광주"), ("12240", "서구", "전남광주"), ("12270", "남구", "전남광주"),
    ("12300", "북구", "전남광주"), ("12330", "광산구", "전남광주"), ("12710", "담양군", "전남광주"), ("12720", "곡성군", "전남광주"),
    ("12730", "구례군", "전남광주"), ("12740", "고흥군", "전남광주"), ("12750", "보성군", "전남광주"), ("12760", "화순군", "전남광주"),
    ("12770", "장흥군", "전남광주"), ("12780", "강진군", "전남광주"), ("12790", "해남군", "전남광주"), ("12800", "영암군", "전남광주"),
    ("12810", "무안군", "전남광주"), ("12820", "함평군", "전남광주"), ("12830", "영광군", "전남광주"), ("12840", "장성군", "전남광주"),
    ("12850", "완도군", "전남광주"), ("12860", "진도군", "전남광주"), ("12870", "신안군", "전남광주"),
    # ── 대전 5개 구 ──
    ("30110", "동구", "대전"), ("30140", "중구", "대전"), ("30170", "서구", "대전"), ("30200", "유성구", "대전"),
    ("30230", "대덕구", "대전"),
    # ── 울산 5개 구·군 ──
    ("31110", "중구", "울산"), ("31140", "남구", "울산"), ("31170", "동구", "울산"), ("31200", "북구", "울산"),
    ("31710", "울주군", "울산"),
    # ── 세종 1개 시 ──
    ("36110", "세종시", "세종"),
    # ── 강원 18개 시·군 (시도코드 51) ──
    ("51110", "춘천시", "강원"), ("51130", "원주시", "강원"), ("51150", "강릉시", "강원"), ("51170", "동해시", "강원"),
    ("51190", "태백시", "강원"), ("51210", "속초시", "강원"), ("51230", "삼척시", "강원"), ("51720", "홍천군", "강원"),
    ("51730", "횡성군", "강원"), ("51750", "영월군", "강원"), ("51760", "평창군", "강원"), ("51770", "정선군", "강원"),
    ("51780", "철원군", "강원"), ("51790", "화천군", "강원"), ("51800", "양구군", "강원"), ("51810", "인제군", "강원"),
    ("51820", "고성군", "강원"), ("51830", "양양군", "강원"),
    # ── 충북 14개 시·군 ──
    ("43111", "청주시 상당구", "충북"), ("43112", "청주시 서원구", "충북"), ("43113", "청주시 흥덕구", "충북"),
    ("43114", "청주시 청원구", "충북"), ("43130", "충주시", "충북"), ("43150", "제천시", "충북"), ("43720", "보은군", "충북"),
    ("43730", "옥천군", "충북"), ("43740", "영동군", "충북"), ("43745", "증평군", "충북"), ("43750", "진천군", "충북"),
    ("43760", "괴산군", "충북"), ("43770", "음성군", "충북"), ("43800", "단양군", "충북"),
    # ── 충남 16개 시·군 ──
    ("44131", "천안시 동남구", "충남"), ("44133", "천안시 서북구", "충남"), ("44150", "공주시", "충남"), ("44180", "보령시", "충남"),
    ("44200", "아산시", "충남"), ("44210", "서산시", "충남"), ("44230", "논산시", "충남"), ("44250", "계룡시", "충남"),
    ("44270", "당진시", "충남"), ("44710", "금산군", "충남"), ("44760", "부여군", "충남"), ("44770", "서천군", "충남"),
    ("44790", "청양군", "충남"), ("44800", "홍성군", "충남"), ("44810", "예산군", "충남"), ("44825", "태안군", "충남"),
    # ── 전북 15개 시·군 (시도코드 52) ──
    ("52111", "전주시 완산구", "전북"), ("52113", "전주시 덕진구", "전북"), ("52130", "군산시", "전북"), ("52140", "익산시", "전북"),
    ("52180", "정읍시", "전북"), ("52190", "남원시", "전북"), ("52210", "김제시", "전북"), ("52710", "완주군", "전북"),
    ("52720", "진안군", "전북"), ("52730", "무주군", "전북"), ("52740", "장수군", "전북"), ("52750", "임실군", "전북"),
    ("52770", "순창군", "전북"), ("52790", "고창군", "전북"), ("52800", "부안군", "전북"),
    # ── 경북 23개 시·군 ──
    ("47111", "포항시 남구", "경북"), ("47113", "포항시 북구", "경북"), ("47130", "경주시", "경북"), ("47150", "김천시", "경북"),
    ("47170", "안동시", "경북"), ("47190", "구미시", "경북"), ("47210", "영주시", "경북"), ("47230", "영천시", "경북"),
    ("47250", "상주시", "경북"), ("47280", "문경시", "경북"), ("47290", "경산시", "경북"), ("47730", "의성군", "경북"),
    ("47750", "청송군", "경북"), ("47760", "영양군", "경북"), ("47770", "영덕군", "경북"), ("47820", "청도군", "경북"),
    ("47830", "고령군", "경북"), ("47840", "성주군", "경북"), ("47850", "칠곡군", "경북"), ("47900", "예천군", "경북"),
    ("47920", "봉화군", "경북"), ("47930", "울진군", "경북"), ("47940", "울릉군", "경북"),
    # ── 경남 22개 시·군 ──
    ("48121", "창원시 의창구", "경남"), ("48123", "창원시 성산구", "경남"), ("48125", "창원시 마산합포구", "경남"),
    ("48127", "창원시 마산회원구", "경남"), ("48129", "창원시 진해구", "경남"), ("48170", "진주시", "경남"),
    ("48220", "통영시", "경남"), ("48240", "사천시", "경남"), ("48250", "김해시", "경남"), ("48270", "밀양시", "경남"),
    ("48310", "거제시", "경남"), ("48330", "양산시", "경남"), ("48720", "의령군", "경남"), ("48730", "함안군", "경남"),
    ("48740", "창녕군", "경남"), ("48820", "고성군", "경남"), ("48840", "남해군", "경남"), ("48850", "하동군", "경남"),
    ("48860", "산청군", "경남"), ("48870", "함양군", "경남"), ("48880", "거창군", "경남"), ("48890", "합천군", "경남"),
    # ── 제주 2개 시 ──
    ("50110", "제주시", "제주"), ("50130", "서귀포시", "제주"),
]
assert len(DISTRICTS) == 256 and len(set(c for c, _, _ in DISTRICTS)) == 256
assert len(set((g, s) for _, g, s in DISTRICTS)) == 256
# 수도권 83개 구·군 이름은 서로 겹치지 않아야 2단 키(구군|동)가 안전하다.
_metro_names = [g for _, g, s in DISTRICTS if s in METRO_SIDO]
assert len(_metro_names) == 83 and len(set(_metro_names)) == 83
# 지방 시도 이름들
SIDO_ORDER = ["서울", "인천", "경기", "부산", "대구", "전남광주", "대전", "울산", "세종",
              "강원", "충북", "충남", "전북", "경북", "경남", "제주"]
assert set(SIDO_ORDER) == set(s for _, _, s in DISTRICTS)
# 같은 시도 안에서 구군 이름은 겹치지 않는다(동명 구 충돌은 시도로 구분).
assert len(set((s, g) for _, g, s in DISTRICTS)) == 256

SOURCE = "국토교통부 연립다세대 매매 실거래가 (중개거래·해제제외)"

# 북마클릿 `isEupMyeonRiName` 과 같은 규칙: 공백 토큰이 읍·면·리로 끝나면 읍·면·리 이름.
_EUP_RE = re.compile(r"(?:읍|면|리)$")


def is_eupmyeonri(umd):
    v = re.sub(r"\s+", " ", (umd or "")).strip()
    return bool(v) and any(_EUP_RE.search(tok) for tok in v.split(" "))


def loc_key(sido, gu, umd):
    """수도권은 기존 2단 키(구군|동) 유지, 지방은 시도|구군|동 3단 키."""
    if sido in METRO_SIDO:
        return gu + "|" + umd
    return sido + "|" + gu + "|" + umd


def mask(msg, key):
    s = str(msg)
    if key:
        s = s.replace(key, "[key]")
    return s


def fetch_xml(key, lawd, ym, page, rows, timeout=60):
    url = f"{BASE}?serviceKey={key}&LAWD_CD={lawd}&DEAL_YMD={ym}&numOfRows={rows}&pageNo={page}"
    req = urllib.request.Request(url, headers={"Accept": "application/xml"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read()
        enc = (r.headers.get("Content-Encoding") or "").lower()
        if enc == "gzip":
            body = gzip.decompress(body)
        return body


def parse_page(body):
    """→ (total_count, items[list of dict])"""
    root = ET.fromstring(body)
    code = (root.findtext("./header/resultCode") or "").strip()
    msg = (root.findtext("./header/resultMsg") or "").strip()
    if code not in ("000", "00"):
        raise RuntimeError(f"API resultCode={code} msg={msg}")
    total = int((root.findtext("./body/totalCount") or "0").strip() or 0)
    items = []
    for it in root.findall("./body/items/item"):
        d = {}
        for ch in it:
            d[ch.tag] = (ch.text or "").strip()
        items.append(d)
    return total, items


def cache_path(cache_dir, lawd, ym, page):
    return os.path.join(cache_dir, f"{lawd}_{ym}_{page}.xml")


def done_path(cache_dir, lawd, ym):
    return os.path.join(cache_dir, f"{lawd}_{ym}.done")


def cell_cached_fast(cache_dir, lawd, ym):
    """수집 단계용 빠른 확인: 완료 표시와 첫 페이지 파일 존재만 본다(파싱 안 함)."""
    return os.path.exists(done_path(cache_dir, lawd, ym)) and os.path.exists(cache_path(cache_dir, lawd, ym, 1))


def cached_cell(cache_dir, lawd, ym):
    """캐시된 한 달치를 돌려준다(완료 표시가 없으면 None)."""
    if not cache_dir or not os.path.exists(done_path(cache_dir, lawd, ym)):
        return None
    items = []
    total = None
    page = 1
    while True:
        p = cache_path(cache_dir, lawd, ym, page)
        if not os.path.exists(p):
            return None
        with open(p, "rb") as f:
            total, its = parse_page(f.read())
        items.extend(its)
        if not total or page * ROWS_PER_PAGE >= total or not its:
            break
        page += 1
    return total, items


def fetch_one(key, lawd, ym, cache_dir, budget_state):
    """(lawd, ym) 한 달치 전체 아이템을 가져온다. 완료된 캐시가 있으면 재사용."""
    if cache_dir:
        got = cached_cell(cache_dir, lawd, ym)
        if got is not None:
            return got
    page = 1
    all_items = []
    while True:
        if budget_state["left"]() <= 0:
            return None  # 예산 소진 → 이 달은 다음 실행에서
        last_err = None
        body = None
        total = 0
        items = []
        for attempt in range(4):
            try:
                budget_state["calls"] += 1
                body = fetch_xml(key, lawd, ym, page, ROWS_PER_PAGE)
                total, items = parse_page(body)
                last_err = None
                break
            except Exception as e:  # noqa: BLE001
                last_err = e
                time.sleep(1.5 * (attempt + 1))
        if last_err is not None:
            raise RuntimeError(mask(last_err, key))
        if cache_dir:
            os.makedirs(cache_dir, exist_ok=True)
            tmp = cache_path(cache_dir, lawd, ym, page) + ".part"
            with open(tmp, "wb") as f:
                f.write(body)
            os.replace(tmp, cache_path(cache_dir, lawd, ym, page))
        time.sleep(0.12)  # polite delay (호출 예산 여유, 일 10,000회 이내)
        all_items.extend(items)
        if not total or page * ROWS_PER_PAGE >= total or not items:
            break
        page += 1
    if cache_dir:
        with open(done_path(cache_dir, lawd, ym), "w") as f:
            f.write(str(total))
    return total, all_items


def to_int(s):
    if s is None:
        return 0
    s = str(s).replace(",", "").strip()
    try:
        return int(round(float(s)))
    except Exception:
        return 0


def to_float(s):
    try:
        return float(str(s).replace(",", "").strip())
    except Exception:
        return 0.0


def area_band(sqm):
    if sqm < 30:
        return "S"
    if sqm < 50:
        return "M"
    return "L"


def age_band(build_year):
    if not build_year:
        return None
    if build_year >= 2016:
        return "N"
    if build_year >= 2006:
        return "Mid"
    return "O"


def percentile(sorted_vals, q):
    """numpy 기본(linear) 방식 백분위수."""
    n = len(sorted_vals)
    if n == 0:
        return 0
    if n == 1:
        return sorted_vals[0]
    pos = (n - 1) * q
    lo = int(pos)
    hi = min(lo + 1, n - 1)
    frac = pos - lo
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * frac


def bucket_of(vals):
    vals = sorted(vals)
    n = len(vals)
    return {
        "n": n,
        "med": int(round(percentile(vals, 0.5))),
        "p25": int(round(percentile(vals, 0.25))),
        "p75": int(round(percentile(vals, 0.75))),
    }


def is_released(it):
    return bool((it.get("cdealType") or "").strip())


def is_direct(it):
    return (it.get("dealingGbn") or "").strip() == "직거래"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache-dir", default="")
    ap.add_argument("--budget-seconds", type=int, default=0, help="이 시간(초) 안에서만 API 호출(0=무제한)")
    ap.add_argument("--assemble-only", action="store_true", help="API 호출 없이 캐시만으로 집계")
    ap.add_argument("--exclude-eupmyeonri", action="store_true", help="읍·면·리 법정동(동명)은 집계에서 제외")
    ap.add_argument("--out", default=OUT_PATH)
    args = ap.parse_args()

    t0 = time.time()
    budget_state = {
        "calls": 0,
        "left": (lambda: -1) if args.budget_seconds <= 0 else (lambda: args.budget_seconds - (time.time() - t0)),
    }

    key = ""
    if not args.assemble_only:
        key = os.environ.get("DATA_GO_KR_SERVICE_KEY", "")
        if not key:
            print("ERROR: 환경변수 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다(vault 이름 비밀값).", file=sys.stderr)
            return 2

    if args.assemble_only and not args.cache_dir:
        print("ERROR: --assemble-only 에는 --cache-dir 가 필요합니다.", file=sys.stderr)
        return 2

    total_cells = len(DISTRICTS) * len(MONTHS)

    # ── 1) 수집 (캐시에 없는 칸만, 시간 예산 안에서) ─────────────────
    if not args.assemble_only:
        fetched = 0
        reused = 0
        for lawd, gu, sido in DISTRICTS:
            for ym in MONTHS:
                if args.cache_dir and cell_cached_fast(args.cache_dir, lawd, ym):
                    reused += 1
                    continue
                res = fetch_one(key, lawd, ym, args.cache_dir, budget_state)
                if res is None:
                    # 예산 소진 — 남은 칸 수를 세어 보고하고 종료
                    remain = 0
                    for l2, _g2, _s2 in DISTRICTS:
                        for m2 in MONTHS:
                            if not (args.cache_dir and cell_cached_fast(args.cache_dir, l2, m2)):
                                remain += 1
                    print(f"[수집 진행] 캐시 완료 {total_cells - remain}/{total_cells}칸 · 이번 실행 신규 {fetched}칸(API {budget_state['calls']}회) · 남은 {remain}칸 · {time.time() - t0:.0f}s")
                    return 3
                fetched += 1
        print(f"[수집 완료] 캐시 완료 {total_cells}/{total_cells}칸 · 이번 실행 신규 {fetched}칸(기존 캐시 {reused}칸 재사용) · API {budget_state['calls']}회 · {time.time() - t0:.0f}s")

    # ── 2) 집계 ──────────────────────────────────────────────
    trades = []  # (sido, gu, umd, band, age, perPyeong)
    seen = set()
    per_month_count = collections.Counter()
    missing = []
    sgg_seen = set()
    skipped = collections.Counter()
    sido_sgg = collections.defaultdict(set)
    sido_trades = collections.Counter()
    sido_dongs = collections.defaultdict(set)
    all_dong_names = set()

    for lawd, gu, sido in DISTRICTS:
        for ym in MONTHS:
            res = cached_cell(args.cache_dir, lawd, ym)
            if res is None:
                missing.append((lawd, gu, ym))
                continue
            total, items = res
            for it in items:
                if is_released(it):
                    skipped["해제"] += 1
                    continue
                if is_direct(it):
                    skipped["직거래"] += 1
                    continue
                sqm = to_float(it.get("excluUseAr"))
                amount = to_int(it.get("dealAmount"))
                umd = (it.get("umdNm") or "").strip()
                if sqm <= 0 or amount <= 0 or not umd:
                    skipped["면적·금액·동명 없음"] += 1
                    continue
                if args.exclude_eupmyeonri and is_eupmyeonri(umd):
                    skipped["읍·면·리"] += 1
                    continue
                dkey = (lawd, umd, it.get("mhouseNm", ""), it.get("jibun", ""), it.get("floor", ""),
                        it.get("excluUseAr", ""), it.get("dealAmount", ""), it.get("dealYear", ""),
                        it.get("dealMonth", ""), it.get("dealDay", ""), it.get("houseType", ""))
                if dkey in seen:
                    skipped["중복"] += 1
                    continue
                seen.add(dkey)
                per_pyeong = amount / (sqm / 3.305785)  # 만원/평
                by = to_int(it.get("buildYear"))
                band = area_band(sqm)
                age = age_band(by)
                trades.append((sido, gu, umd, band, age, per_pyeong))
                per_month_count[ym] += 1
                sgg_seen.add(lawd)
                sido_sgg[sido].add(lawd)
                sido_trades[sido] += 1
                sido_dongs[sido].add(loc_key(sido, gu, umd))
                all_dong_names.add(umd)

    if missing:
        print(f"[수집 미완] 남은 (구·군×월) {len(missing)}칸 · 예: {missing[:5]}")
        print(f"완료 칸 {total_cells - len(missing)}/{total_cells} · 누적 거래 {len(trades)} · {time.time() - t0:.0f}s")
        return 3

    precise = collections.defaultdict(list)   # key → (band|age) → [...]
    by_area = collections.defaultdict(list)   # (key, band)
    by_all = collections.defaultdict(list)    # key
    meta_by_key = {}
    for sido, gu, umd, band, age, pp in trades:
        k = loc_key(sido, gu, umd)
        by_all[k].append(pp)
        by_area[(k, band)].append(pp)
        if age:
            precise[(k, band, age)].append(pp)
        meta_by_key[k] = (sido, gu, umd)

    data = {}
    for k in sorted(by_all.keys()):
        vals = by_all[k]
        d = {"all": bucket_of(vals)}
        for band in ("S", "M", "L"):
            v = by_area.get((k, band))
            if v:
                d[band] = bucket_of(v)
        for band in ("S", "M", "L"):
            for age in ("N", "Mid", "O"):
                v = precise.get((k, band, age))
                if v:
                    d[f"{band}|{age}"] = bucket_of(v)
        data[k] = d

    kst = timezone(timedelta(hours=9))
    by_sido = {}
    for s in SIDO_ORDER:
        by_sido[s] = {
            "sgg": len(sido_sgg.get(s, ())),
            "dong": len(sido_dongs.get(s, ())),
            "trades": sido_trades.get(s, 0),
        }
    meta = {
        "updatedAt": datetime.now(kst).strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "months": MONTHS,
        "totalTrades": len(trades),
        "sggCount": len(sgg_seen),
        "dongCount": len(data),
        "source": SOURCE,
        "keyFormat": "수도권=구군|동 · 지방=시도|구군|동",
        "excludeEupMyeonRi": bool(args.exclude_eupmyeonri),
        "bySido": by_sido,
    }
    out = dict(meta)
    out["data"] = data

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    tmp = args.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, args.out)

    print("[집계 완료]")
    print(json.dumps({k: v for k, v in meta.items() if k != "bySido"}, ensure_ascii=False))
    print("시도별:", json.dumps(by_sido, ensure_ascii=False))
    print(f"제외: {dict(skipped)}")
    print(f"월별 거래: {dict(sorted(per_month_count.items()))}")
    print(f"파일: {args.out} ({os.path.getsize(args.out):,} bytes) · API 호출 {budget_state['calls']}회 · {time.time() - t0:.0f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
