#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""국토교통부 연립·다세대 매매 실거래가 API → villa-deals/data/rh_estimate.json 집계 빌더.

- 인증키: vault 이름 비밀값 DATA_GO_KR_SERVICE_KEY (환경변수로만 읽는다. 값은 절대 출력하지 않는다)
  실행 예)  DATA_GO_KR_SERVICE_KEY="$DATA_GO_KR_SERVICE_KEY" python3 build_rh_estimate.py
  (vault의 named secret 은 셸 명령에서 이 이름으로 환경변수에 주입된다)
- 대상: 서울 25개 자치구 + 인천 11개 구·군 + 경기 47개 시·군·구 (2026.7 개편 반영)
- 기간: 최근 12개월 (202601~202612)
- 산출물: 집계 통계 JSON 뿐. 원시 거래·인증키는 저장/커밋하지 않는다.

사용법:
  python3 build_rh_estimate.py                  # 전체 수집 후 집계(캐시 없음)
  python3 build_rh_estimate.py --cache-dir DIR  # 응답 XML을 DIR에 캐시(재실행 시 건너뜀)
  python3 build_rh_estimate.py --budget-seconds 240 --cache-dir DIR   # 시간 예산 안에서만 호출 후 종료
  python3 build_rh_estimate.py --assemble-only --cache-dir DIR        # 캐시만으로 JSON 재집계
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

# 5자리 LAWD_CD → 북마클릿 `guName`(fin.land.naver.com 지역명)과 정확히 같은 이름.
# 2026.7 인천 개편(제물포·영종·검단·서해구)·화성 4개 구는 국토부 API가 실제 totalCount>0 을
# 반환하는 신 코드만 넣었다(구 코드 28110·28140·28260·41590 은 0건).
DISTRICTS = [
    # 서울 25개 자치구
    ("11110", "종로구"), ("11140", "중구"), ("11170", "용산구"), ("11200", "성동구"),
    ("11215", "광진구"), ("11230", "동대문구"), ("11260", "중랑구"), ("11290", "성북구"),
    ("11305", "강북구"), ("11320", "도봉구"), ("11350", "노원구"), ("11380", "은평구"),
    ("11410", "서대문구"), ("11440", "마포구"), ("11470", "양천구"), ("11500", "강서구"),
    ("11530", "구로구"), ("11545", "금천구"), ("11560", "영등포구"), ("11590", "동작구"),
    ("11620", "관악구"), ("11650", "서초구"), ("11680", "강남구"), ("11710", "송파구"),
    ("11740", "강동구"),
    # 인천 11개 구·군 (2026.7 개편: 제물포·영종·검단·서해구)
    ("28125", "제물포구"), ("28155", "영종구"), ("28177", "미추홀구"), ("28185", "연수구"),
    ("28200", "남동구"), ("28237", "부평구"), ("28245", "계양구"), ("28275", "서해구"),
    ("28290", "검단구"), ("28710", "강화군"), ("28720", "옹진군"),
    # 경기 47개 시·군·구 (화성시 4개 구 포함)
    ("41111", "수원시 장안구"), ("41113", "수원시 권선구"), ("41115", "수원시 팔달구"),
    ("41117", "수원시 영통구"), ("41131", "성남시 수정구"), ("41133", "성남시 중원구"),
    ("41135", "성남시 분당구"), ("41150", "의정부시"), ("41171", "안양시 만안구"),
    ("41173", "안양시 동안구"), ("41192", "부천시 원미구"), ("41194", "부천시 소사구"),
    ("41196", "부천시 오정구"), ("41210", "광명시"), ("41220", "평택시"), ("41250", "동두천시"),
    ("41271", "안산시 상록구"), ("41273", "안산시 단원구"), ("41281", "고양시 덕양구"),
    ("41285", "고양시 일산동구"), ("41287", "고양시 일산서구"), ("41290", "과천시"),
    ("41310", "구리시"), ("41360", "남양주시"), ("41370", "오산시"), ("41390", "시흥시"),
    ("41410", "군포시"), ("41430", "의왕시"), ("41450", "하남시"), ("41461", "용인시 처인구"),
    ("41463", "용인시 기흥구"), ("41465", "용인시 수지구"), ("41480", "파주시"),
    ("41500", "이천시"), ("41550", "안성시"), ("41570", "김포시"), ("41591", "화성시 만세구"),
    ("41593", "화성시 효행구"), ("41595", "화성시 병점구"), ("41597", "화성시 동탄구"),
    ("41610", "광주시"), ("41630", "양주시"), ("41650", "포천시"), ("41670", "여주시"),
    ("41800", "연천군"), ("41820", "가평군"), ("41830", "양평군"),
]
assert len(DISTRICTS) == 83 and len(set(c for c, _ in DISTRICTS)) == 83

SOURCE = "국토교통부 연립다세대 매매 실거래가 (중개거래·해제제외)"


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


def fetch_one(key, lawd, ym, cache_dir, budget_state):
    """(code, ym) 한 달치 전체 아이템을 가져온다. 완료된 캐시가 있으면 재사용."""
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

    # ── 1) 수집 ──────────────────────────────────────────────
    trades = []  # (gu, umd, band, age, perPyeong, dedupe_key)
    seen = set()
    per_month_count = collections.Counter()
    missing = []
    total_calls_reported = 0
    done_cells = 0
    sgg_seen = set()
    dong_seen = set()
    skipped = collections.Counter()

    if args.assemble_only and not args.cache_dir:
        print("ERROR: --assemble-only 에는 --cache-dir 가 필요합니다.", file=sys.stderr)
        return 2

    for lawd, gu in DISTRICTS:
        for ym in MONTHS:
            res = None
            if args.assemble_only:
                res = cached_cell(args.cache_dir, lawd, ym)
                if res is None:
                    missing.append((lawd, gu, ym))
                    continue
            else:
                res = fetch_one(key, lawd, ym, args.cache_dir, budget_state)
                if res is None:
                    missing.append((lawd, gu, ym))
                    continue
            total, items = res
            done_cells += 1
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
                per_pyeong = amount / (sqm / 3.305785)  # 만원/평
                by = to_int(it.get("buildYear"))
                band = area_band(sqm)
                age = age_band(by)
                dkey = (lawd, umd, it.get("mhouseNm", ""), it.get("jibun", ""), it.get("floor", ""),
                        it.get("excluUseAr", ""), it.get("dealAmount", ""), it.get("dealYear", ""),
                        it.get("dealMonth", ""), it.get("dealDay", ""), it.get("houseType", ""))
                if dkey in seen:
                    skipped["중복"] += 1
                    continue
                seen.add(dkey)
                trades.append((gu, umd, band, age, per_pyeong))
                per_month_count[ym] += 1
                sgg_seen.add(lawd)
                dong_seen.add(gu + "|" + umd)

    if missing:
        print(f"[수집 미완] 남은 (구·군×월) {len(missing)}칸 · 예: {missing[:5]}")
        print(f"완료 칸 {done_cells}/{len(DISTRICTS) * len(MONTHS)} · 누적 거래 {len(trades)} · 이번 실행 API 호출 {budget_state['calls']}회 · {time.time() - t0:.0f}s")
        return 3

    # ── 2) 집계 ──────────────────────────────────────────────
    precise = collections.defaultdict(list)   # gu|umd → (band|age) → [...]
    by_area = collections.defaultdict(list)   # gu|umd|band
    by_all = collections.defaultdict(list)    # gu|umd
    for gu, umd, band, age, pp in trades:
        k = gu + "|" + umd
        by_all[k].append(pp)
        by_area[(gu, umd, band)].append(pp)
        if age:
            precise[(gu, umd, band, age)].append(pp)

    data = {}
    for k, vals in by_all.items():
        gu, umd = k.split("|", 1)
        d = {"all": bucket_of(vals)}
        for band in ("S", "M", "L"):
            v = by_area.get((gu, umd, band))
            if v:
                d[band] = bucket_of(v)
        for band in ("S", "M", "L"):
            for age in ("N", "Mid", "O"):
                v = precise.get((gu, umd, band, age))
                if v:
                    d[f"{band}|{age}"] = bucket_of(v)
        data[k] = d

    kst = timezone(timedelta(hours=9))
    meta = {
        "updatedAt": datetime.now(kst).strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "months": MONTHS,
        "totalTrades": len(trades),
        "sggCount": len(sgg_seen),
        "dongCount": len(data),
        "source": SOURCE,
    }
    out = dict(meta)
    out["data"] = data

    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    tmp = args.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, args.out)

    print("[집계 완료]")
    print(json.dumps(meta, ensure_ascii=False))
    print(f"제외: {dict(skipped)}")
    print(f"월별 거래: {dict(sorted(per_month_count.items()))}")
    print(f"파일: {args.out} ({os.path.getsize(args.out):,} bytes) · API 호출 {budget_state['calls']}회 · {time.time() - t0:.0f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
