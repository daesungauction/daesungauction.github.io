#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""국토교통부 단독/다가구 매매 실거래가 API → villa-deals/data/sh_estimate.json 집계 빌더.

- 인증키: vault 이름 비밀값 DATA_GO_KR_SERVICE_KEY (환경변수로만 읽는다. 값은 절대 출력·저장하지 않는다)
  실행 예)  python3 build_sh_estimate.py --cache-dir /path/to/sh_cache
- 대상: 전국 256개 시·군·구 (2026년 행정체계 기준 — 2026.7 인천·화성 개편, 강원 51·전북 52·전남광주 12 코드 반영)
- 기간: 2026년 12개월 (202601~202612)
- 산출물: 집계 통계 JSON 뿐. 원시 거래·인증키는 저장/커밋하지 않는다.
- 핵심 지표: 토지 평당가(landPP, 만원/평) = dealAmount / (plottageAr / 3.305785)
            연면적 평당가(floorPP, 만원/평) = dealAmount / (totalFloorAr / 3.305785) (참고)
- 제외: 해제(cdealType), 직거래(dealingGbn=='직거래'), 대지면적/거래금액 0 이하
- 키: 시도|시군구|법정동 (동명 중구·동구·서구·남구·북구 충돌 방지)
- 버킷: { n, med, p25, p75, fmed } — 유형별 단독·다가구·all

사용법:
  python3 build_sh_estimate.py                      # 전체 수집 후 집계(캐시 없음)
  python3 build_sh_estimate.py --cache-dir DIR      # 응답 XML을 DIR에 캐시(재실행 시 건너뜀)
  python3 build_sh_estimate.py --budget-seconds 240 --cache-dir DIR   # 시간 예산 안에서만 호출 후 종료
  python3 build_sh_estimate.py --assemble-only --cache-dir DIR        # 캐시만으로 JSON 재집계
"""
import argparse
import collections
import concurrent.futures
import gzip
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

BASE = "https://apis.data.go.kr/1613000/RTMSDataSvcSHTrade/getRTMSDataSvcSHTrade"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_PATH = os.path.normpath(os.path.join(HERE, "..", "data", "sh_estimate.json"))
MONTHS = ["2026%02d" % m for m in range(1, 13)]
ROWS_PER_PAGE = 1000
SQM_PER_PYEONG = 3.305785
MAX_BYTES = 1500000  # 목표 1.5MB 이내
THRESHOLD = 700      # 메모장 유형1 기준: 토지 평당 700만 원 초과

# ── 전국 시·군·구 (LAWD_CD 5자리, 2026년 기준) ────────────────────────────
# 2026년 개편: 인천 제물포·영종·서해·검단(구 28110·28140·28260·28280 은 0건),
# 화성시 4개 구(구 41590 은 0건), 강원 51xxx·전북 52xxx·전남광주 12xxx 코드가
# 2026년 1~12월 전 기간의 실거래를 보유한다(구 코드 42·45·46·29xxx 는 전 기간 0건).
# 시도 라벨은 기존 지역 명칭을 유지했다: 전남광주통합특별시는 광주(5구)·전남(22시군)으로 분리.
DISTRICTS = [
    # 서울 25
    ("11110", "서울", "종로구"), ("11140", "서울", "중구"), ("11170", "서울", "용산구"),
    ("11200", "서울", "성동구"), ("11215", "서울", "광진구"), ("11230", "서울", "동대문구"),
    ("11260", "서울", "중랑구"), ("11290", "서울", "성북구"), ("11305", "서울", "강북구"),
    ("11320", "서울", "도봉구"), ("11350", "서울", "노원구"), ("11380", "서울", "은평구"),
    ("11410", "서울", "서대문구"), ("11440", "서울", "마포구"), ("11470", "서울", "양천구"),
    ("11500", "서울", "강서구"), ("11530", "서울", "구로구"), ("11545", "서울", "금천구"),
    ("11560", "서울", "영등포구"), ("11590", "서울", "동작구"), ("11620", "서울", "관악구"),
    ("11650", "서울", "서초구"), ("11680", "서울", "강남구"), ("11710", "서울", "송파구"),
    ("11740", "서울", "강동구"),
    # 부산 16
    ("26110", "부산", "중구"), ("26140", "부산", "서구"), ("26170", "부산", "동구"),
    ("26200", "부산", "영도구"), ("26230", "부산", "부산진구"), ("26260", "부산", "동래구"),
    ("26290", "부산", "남구"), ("26320", "부산", "북구"), ("26350", "부산", "해운대구"),
    ("26380", "부산", "사하구"), ("26410", "부산", "금정구"), ("26440", "부산", "강서구"),
    ("26470", "부산", "연제구"), ("26500", "부산", "수영구"), ("26530", "부산", "사상구"),
    ("26710", "부산", "기장군"),
    # 대구 9
    ("27110", "대구", "중구"), ("27140", "대구", "동구"), ("27170", "대구", "서구"),
    ("27200", "대구", "남구"), ("27230", "대구", "북구"), ("27260", "대구", "수성구"),
    ("27290", "대구", "달서구"), ("27710", "대구", "달성군"), ("27720", "대구", "군위군"),
    # 인천 11 (2026.7 개편)
    ("28125", "인천", "제물포구"), ("28155", "인천", "영종구"), ("28177", "인천", "미추홀구"),
    ("28185", "인천", "연수구"), ("28200", "인천", "남동구"), ("28237", "인천", "부평구"),
    ("28245", "인천", "계양구"), ("28275", "인천", "서해구"), ("28290", "인천", "검단구"),
    ("28710", "인천", "강화군"), ("28720", "인천", "옹진군"),
    # 광주 5 (전남광주통합특별시)
    ("12210", "광주", "동구"), ("12240", "광주", "서구"), ("12270", "광주", "남구"),
    ("12300", "광주", "북구"), ("12330", "광주", "광산구"),
    # 대전 5
    ("30110", "대전", "동구"), ("30140", "대전", "중구"), ("30170", "대전", "서구"),
    ("30200", "대전", "유성구"), ("30230", "대전", "대덕구"),
    # 울산 5
    ("31110", "울산", "중구"), ("31140", "울산", "남구"), ("31170", "울산", "동구"),
    ("31200", "울산", "북구"), ("31710", "울산", "울주군"),
    # 세종 1
    ("36110", "세종", "세종시"),
    # 경기 47 (화성시 4개 구 포함)
    ("41111", "경기", "수원시 장안구"), ("41113", "경기", "수원시 권선구"), ("41115", "경기", "수원시 팔달구"),
    ("41117", "경기", "수원시 영통구"), ("41131", "경기", "성남시 수정구"), ("41133", "경기", "성남시 중원구"),
    ("41135", "경기", "성남시 분당구"), ("41150", "경기", "의정부시"), ("41171", "경기", "안양시 만안구"),
    ("41173", "경기", "안양시 동안구"), ("41192", "경기", "부천시 원미구"), ("41194", "경기", "부천시 소사구"),
    ("41196", "경기", "부천시 오정구"), ("41210", "경기", "광명시"), ("41220", "경기", "평택시"),
    ("41250", "경기", "동두천시"), ("41271", "경기", "안산시 상록구"), ("41273", "경기", "안산시 단원구"),
    ("41281", "경기", "고양시 덕양구"), ("41285", "경기", "고양시 일산동구"), ("41287", "경기", "고양시 일산서구"),
    ("41290", "경기", "과천시"), ("41310", "경기", "구리시"), ("41360", "경기", "남양주시"),
    ("41370", "경기", "오산시"), ("41390", "경기", "시흥시"), ("41410", "경기", "군포시"),
    ("41430", "경기", "의왕시"), ("41450", "경기", "하남시"), ("41461", "경기", "용인시 처인구"),
    ("41463", "경기", "용인시 기흥구"), ("41465", "경기", "용인시 수지구"), ("41480", "경기", "파주시"),
    ("41500", "경기", "이천시"), ("41550", "경기", "안성시"), ("41570", "경기", "김포시"),
    ("41591", "경기", "화성시 만세구"), ("41593", "경기", "화성시 효행구"), ("41595", "경기", "화성시 병점구"),
    ("41597", "경기", "화성시 동탄구"), ("41610", "경기", "광주시"), ("41630", "경기", "양주시"),
    ("41650", "경기", "포천시"), ("41670", "경기", "여주시"), ("41800", "경기", "연천군"),
    ("41820", "경기", "가평군"), ("41830", "경기", "양평군"),
    # 강원 18 (51xxx)
    ("51110", "강원", "춘천시"), ("51130", "강원", "원주시"), ("51150", "강원", "강릉시"),
    ("51170", "강원", "동해시"), ("51190", "강원", "태백시"), ("51210", "강원", "속초시"),
    ("51230", "강원", "삼척시"), ("51720", "강원", "홍천군"), ("51730", "강원", "횡성군"),
    ("51750", "강원", "영월군"), ("51760", "강원", "평창군"), ("51770", "강원", "정선군"),
    ("51780", "강원", "철원군"), ("51790", "강원", "화천군"), ("51800", "강원", "양구군"),
    ("51810", "강원", "인제군"), ("51820", "강원", "고성군"), ("51830", "강원", "양양군"),
    # 충북 14
    ("43111", "충북", "청주시 상당구"), ("43112", "충북", "청주시 서원구"), ("43113", "충북", "청주시 흥덕구"),
    ("43114", "충북", "청주시 청원구"), ("43130", "충북", "충주시"), ("43150", "충북", "제천시"),
    ("43720", "충북", "보은군"), ("43730", "충북", "옥천군"), ("43740", "충북", "영동군"),
    ("43745", "충북", "증평군"), ("43750", "충북", "진천군"), ("43760", "충북", "괴산군"),
    ("43770", "충북", "음성군"), ("43800", "충북", "단양군"),
    # 충남 16
    ("44131", "충남", "천안시 동남구"), ("44133", "충남", "천안시 서북구"), ("44150", "충남", "공주시"),
    ("44180", "충남", "보령시"), ("44200", "충남", "아산시"), ("44210", "충남", "서산시"),
    ("44230", "충남", "논산시"), ("44250", "충남", "계룡시"), ("44270", "충남", "당진시"),
    ("44710", "충남", "금산군"), ("44760", "충남", "부여군"), ("44770", "충남", "서천군"),
    ("44790", "충남", "청양군"), ("44800", "충남", "홍성군"), ("44810", "충남", "예산군"),
    ("44825", "충남", "태안군"),
    # 전북 15 (52xxx)
    ("52111", "전북", "전주시 완산구"), ("52113", "전북", "전주시 덕진구"), ("52130", "전북", "군산시"),
    ("52140", "전북", "익산시"), ("52180", "전북", "정읍시"), ("52190", "전북", "남원시"),
    ("52210", "전북", "김제시"), ("52710", "전북", "완주군"), ("52720", "전북", "진안군"),
    ("52730", "전북", "무주군"), ("52740", "전북", "장수군"), ("52750", "전북", "임실군"),
    ("52770", "전북", "순창군"), ("52790", "전북", "고창군"), ("52800", "전북", "부안군"),
    # 전남 22 (12xxx, 전남광주통합특별시)
    ("12110", "전남", "목포시"), ("12130", "전남", "여수시"), ("12150", "전남", "순천시"),
    ("12170", "전남", "나주시"), ("12190", "전남", "광양시"), ("12710", "전남", "담양군"),
    ("12720", "전남", "곡성군"), ("12730", "전남", "구례군"), ("12740", "전남", "고흥군"),
    ("12750", "전남", "보성군"), ("12760", "전남", "화순군"), ("12770", "전남", "장흥군"),
    ("12780", "전남", "강진군"), ("12790", "전남", "해남군"), ("12800", "전남", "영암군"),
    ("12810", "전남", "무안군"), ("12820", "전남", "함평군"), ("12830", "전남", "영광군"),
    ("12840", "전남", "장성군"), ("12850", "전남", "완도군"), ("12860", "전남", "진도군"),
    ("12870", "전남", "신안군"),
    # 경북 23
    ("47111", "경북", "포항시 남구"), ("47113", "경북", "포항시 북구"), ("47130", "경북", "경주시"),
    ("47150", "경북", "김천시"), ("47170", "경북", "안동시"), ("47190", "경북", "구미시"),
    ("47210", "경북", "영주시"), ("47230", "경북", "영천시"), ("47250", "경북", "상주시"),
    ("47280", "경북", "문경시"), ("47290", "경북", "경산시"), ("47730", "경북", "의성군"),
    ("47750", "경북", "청송군"), ("47760", "경북", "영양군"), ("47770", "경북", "영덕군"),
    ("47820", "경북", "청도군"), ("47830", "경북", "고령군"), ("47840", "경북", "성주군"),
    ("47850", "경북", "칠곡군"), ("47900", "경북", "예천군"), ("47920", "경북", "봉화군"),
    ("47930", "경북", "울진군"), ("47940", "경북", "울릉군"),
    # 경남 22
    ("48121", "경남", "창원시 의창구"), ("48123", "경남", "창원시 성산구"), ("48125", "경남", "창원시 마산합포구"),
    ("48127", "경남", "창원시 마산회원구"), ("48129", "경남", "창원시 진해구"), ("48170", "경남", "진주시"),
    ("48220", "경남", "통영시"), ("48240", "경남", "사천시"), ("48250", "경남", "김해시"),
    ("48270", "경남", "밀양시"), ("48310", "경남", "거제시"), ("48330", "경남", "양산시"),
    ("48720", "경남", "의령군"), ("48730", "경남", "함안군"), ("48740", "경남", "창녕군"),
    ("48820", "경남", "고성군"), ("48840", "경남", "남해군"), ("48850", "경남", "하동군"),
    ("48860", "경남", "산청군"), ("48870", "경남", "함양군"), ("48880", "경남", "거창군"),
    ("48890", "경남", "합천군"),
    # 제주 2
    ("50110", "제주", "제주시"), ("50130", "제주", "서귀포시"),
]
SIDO_ORDER = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기",
              "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"]
assert len(DISTRICTS) == 256 and len(set(c for c, _, _ in DISTRICTS)) == 256
assert set(s for _, s, _ in DISTRICTS) == set(SIDO_ORDER)
assert len(set((s, g) for _, s, g in DISTRICTS)) == 256

SOURCE = "국토교통부 단독/다가구 매매 실거래가 (중개거래·해제제외)"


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


class Budget:
    def __init__(self, seconds):
        self.t0 = time.time()
        self.seconds = seconds
        self.calls = 0
        self.lock = threading.Lock()

    def left(self):
        if self.seconds <= 0:
            return 1e9
        return self.seconds - (time.time() - self.t0)

    def add_call(self):
        with self.lock:
            self.calls += 1


def fetch_one(key, lawd, ym, cache_dir, budget):
    """(lawd, ym) 한 달치 전체 아이템. 완료된 캐시가 있으면 재사용. 예산 소진 시 None."""
    if cache_dir:
        got = cached_cell(cache_dir, lawd, ym)
        if got is not None:
            return got
    page = 1
    all_items = []
    while True:
        if budget.left() <= 0:
            return None  # 예산 소진 → 다음 실행에서 이어서
        last_err = None
        body = None
        total = 0
        items = []
        for attempt in range(4):
            try:
                budget.add_call()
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
        time.sleep(0.12)  # polite delay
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


def bucket_of(land_vals, floor_vals):
    lv = sorted(land_vals)
    b = {
        "n": len(lv),
        "med": int(round(percentile(lv, 0.5))),
        "p25": int(round(percentile(lv, 0.25))),
        "p75": int(round(percentile(lv, 0.75))),
    }
    if floor_vals:
        fv = sorted(floor_vals)
        b["fmed"] = int(round(percentile(fv, 0.5)))
    else:
        b["fmed"] = 0
    return b


def is_released(it):
    return bool((it.get("cdealType") or "").strip())


def is_direct(it):
    return (it.get("dealingGbn") or "").strip() == "직거래"


RI_RE = re.compile(r"(읍|면|리)$")


def assemble(trades, drop_ri=False):
    """trades: list of (sido, sgg, umd, houseType, landPP, floorPP)"""
    buckets = collections.defaultdict(lambda: {"단독": ([], []), "다가구": ([], []), "all": ([], [])})
    keys_sido = {}
    sido_trades = collections.Counter()
    trades_out = 0
    ri_trades = 0
    for sido, sgg, umd, ht, lpp, fpp in trades:
        if drop_ri and RI_RE.search(umd):
            ri_trades += 1
            continue
        k = f"{sido}|{sgg}|{umd}"
        keys_sido[k] = (sido, sgg)
        b = buckets[k]
        t = "단독" if ht == "단독" else "다가구"
        b["all"][0].append(lpp)
        b[t][0].append(lpp)
        if fpp and fpp > 0:
            b["all"][1].append(fpp)
            b[t][1].append(fpp)
        sido_trades[sido] += 1
        trades_out += 1

    data = {}
    by_sido = collections.OrderedDict((s, {"sgg": set(), "dong": set(), "trades": 0, "over700": 0}) for s in SIDO_ORDER)
    for k in sorted(buckets.keys()):
        sido, sgg = keys_sido[k]
        b = buckets[k]
        allb = bucket_of(*b["all"])
        d = {"all": allb}
        for t in ("단독", "다가구"):
            if b[t][0]:
                d[t] = bucket_of(*b[t])
        data[k] = d
        st = by_sido[sido]
        st["sgg"].add(sgg)
        st["dong"].add(k)
        st["trades"] += allb["n"]
        if allb["med"] > THRESHOLD:
            st["over700"] += 1

    sgg_count = len(set(keys_sido[k] for k in data))
    meta = {
        "updatedAt": datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "months": MONTHS,
        "totalTrades": trades_out,
        "sggCount": sgg_count,
        "dongCount": len(data),
        "bySido": collections.OrderedDict(
            (s, {"sggCount": len(v["sgg"]), "dongCount": len(v["dong"]), "trades": v["trades"], "over700": v["over700"]})
            for s, v in by_sido.items()
        ),
        "source": SOURCE,
    }
    out = dict(meta)
    out["data"] = data
    stats = {"droppedRi": drop_ri, "riTrades": ri_trades}
    return out, stats


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache-dir", default="")
    ap.add_argument("--budget-seconds", type=int, default=0, help="이 시간(초) 안에서만 API 호출(0=무제한)")
    ap.add_argument("--assemble-only", action="store_true", help="API 호출 없이 캐시만으로 집계")
    ap.add_argument("--workers", type=int, default=6, help="동시 수집 스레드 수")
    ap.add_argument("--out", default=OUT_PATH)
    args = ap.parse_args()

    t0 = time.time()
    budget = Budget(args.budget_seconds)

    key = ""
    if not args.assemble_only:
        key = os.environ.get("DATA_GO_KR_SERVICE_KEY", "")
        if not key:
            print("ERROR: 환경변수 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다(vault 이름 비밀값).", file=sys.stderr)
            return 2
    if args.assemble_only and not args.cache_dir:
        print("ERROR: --assemble-only 에는 --cache-dir 가 필요합니다.", file=sys.stderr)
        return 2

    cells = [(lawd, sido, sgg, ym) for lawd, sido, sgg in DISTRICTS for ym in MONTHS]
    results = {}
    missing = []

    if args.assemble_only:
        for lawd, sido, sgg, ym in cells:
            got = cached_cell(args.cache_dir, lawd, ym)
            if got is None:
                missing.append((lawd, sgg, ym))
            else:
                results[(lawd, ym)] = got
    else:
        stop = threading.Event()

        def work(cell):
            lawd, sido, sgg, ym = cell
            if stop.is_set():
                return cell, None, "skip"
            got = fetch_one(key, lawd, ym, args.cache_dir, budget)
            if got is None:
                stop.set()
                return cell, None, "budget"
            return cell, got, None

        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
            for cell, got, err in ex.map(work, cells):
                if got is None:
                    missing.append((cell[0], cell[2], cell[3]))
                else:
                    results[(cell[0], cell[3])] = got

    done_cells = len(results)

    # ── 집계용 거래 목록 ─────────────────────────────────────
    trades = []
    skipped = collections.Counter()
    per_month = collections.Counter()
    type_counts = collections.Counter()
    zero_cells = 0
    sggcd_mismatch = 0

    for lawd, sido, sgg, ym in cells:
        res = results.get((lawd, ym))
        if res is None:
            continue
        total, items = res
        if not total:
            zero_cells += 1
        for it in items:
            if is_released(it):
                skipped["해제"] += 1
                continue
            if is_direct(it):
                skipped["직거래"] += 1
                continue
            plot = to_float(it.get("plottageAr"))
            amount = to_int(it.get("dealAmount"))
            umd = (it.get("umdNm") or "").strip()
            if plot <= 0 or amount <= 0 or not umd:
                skipped["대지면적·금액·동명 없음"] += 1
                continue
            sc = (it.get("sggCd") or "").strip()
            if sc and sc != lawd:
                sggcd_mismatch += 1
            ht = (it.get("houseType") or "").strip()
            if ht not in ("단독", "다가구"):
                skipped["유형 기타"] += 1
                continue
            land_pp = amount / (plot / SQM_PER_PYEONG)  # 만원/평
            floor_ar = to_float(it.get("totalFloorAr"))
            floor_pp = (amount / (floor_ar / SQM_PER_PYEONG)) if floor_ar > 0 else 0.0
            trades.append((sido, sgg, umd, ht, land_pp, floor_pp))
            per_month[ym] += 1
            type_counts[ht] += 1

    if missing:
        print(f"[수집 미완] 남은 (시군구×월) {len(missing)}칸 · 예: {missing[:5]}")
        print(f"완료 칸 {done_cells}/{len(cells)} · 누적 거래 {len(trades)} · "
              f"이번 실행 API 호출 {budget.calls}회 · {time.time() - t0:.0f}s")
        return 3

    out, stats = assemble(trades, drop_ri=False)
    tmp = args.out + ".tmp"
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    size = os.path.getsize(tmp)
    if size > MAX_BYTES:
        out, stats = assemble(trades, drop_ri=True)
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        size = os.path.getsize(tmp)
    os.replace(tmp, args.out)

    print("[집계 완료]")
    print(json.dumps(out["bySido"], ensure_ascii=False))
    print(f"updatedAt={out['updatedAt']} totalTrades={out['totalTrades']} sggCount={out['sggCount']} "
          f"dongCount={out['dongCount']}")
    print(f"제외: {dict(skipped)} · 유형: {dict(type_counts)} · 0건 칸: {zero_cells} · "
          f"sggCd 불일치: {sggcd_mismatch} · stats: {stats}")
    print(f"월별 거래: {dict(sorted(per_month.items()))}")
    print(f"파일: {args.out} ({size:,} bytes) · API 호출 {budget.calls}회 · {time.time() - t0:.0f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
