#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""rh_estimate.json — 최근 1년(2026) 0건인 동만 최근 5년(2022~2025) 실거래로 보충.

1) 지방 ⭐ 핵심지 44곳 소속 시군구: 최근 1년 연립·다세대 실거래가 0건인 핵심지 동이 있어
   기준값이 없다는 이유로 물건이 통째로 빠지던 문제 → 1년 0건인 핵심지 소속 시군구만 조회.
2) 수도권 49개 시·구(서울 25 · 경기 20 · 인천 4): 최근 1년(2026) 거래가 0건인 법정동이 있는
   시·구만 조회(2027-01-02 서울급 입지 필터·5년 보충 수평전개). 1년 데이터에 없는 동만 추가한다.

두 경우 모두 202201~202512(48개월)을 국토교통부 연립·다세대 매매 실거래가 API로 조회해,
1년 데이터가 없는 동만 5년 통계로 채운다(기존 1년 데이터가 있는 동은 덮어쓰지 않는다).
5년 보충 동에는 `y5: true` 를 붙인다. 수도권은 기존 키 형식 그대로 `구군|동` 2단 키다.
스크립트는 이미 병합된 파일을 다시 읽어도 같은 결과가 나오도록(멱등) y5 메타를 병합 결과에서
다시 계산한다.

- 인증키: vault 이름 비밀값 DATA_GO_KR_SERVICE_KEY (환경변수로만 읽는다. 값은 절대 출력·저장하지 않는다)
- 사용법:
    python3 build_rh_estimate_y5.py --cache-dir DIR                    # 조회 후 병합(이미 받은 칸은 캐시 재사용)
    python3 build_rh_estimate_y5.py --assemble-only --cache-dir DIR   # 캐시만으로 병합
    python3 build_rh_estimate_y5.py --dry-run --cache-dir DIR         # 파일 쓰지 않고 결과만 출력
- 원시 XML 캐시는 저장소 밖(work_tmp/rh_y5_cache 등)에 둔다 — 저장소에는 집계 JSON만 커밋.
"""
import argparse
import collections
import concurrent.futures
import json
import os
import re
import sys
import threading
import time
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_rh_estimate as B  # noqa: E402

OUT_PATH = B.OUT_PATH

# ⭐ 선호 핵심지 44곳 → 소속 시군구 (CORE_DONGS 44개를 JS CORE_CITY_GROUPS 48개 구에 대조한 실제 소속)
#  · 부산 수영구 남천동(남구 아님) · 부산 해운대구 중동 · 대구 수성구 중동 등 동명이인 주의
#  · 광주는 rh_estimate.json 키가 '전남광주' 하나뿐이라 SIDO_ALIAS 로 맞춘다.
CORE_GU_DONGS = collections.OrderedDict([
    ("부산|중구", ["남포동", "중앙동"]),
    ("부산|동구", ["좌천동", "수정동", "초량동"]),
    ("부산|남구", ["문현동", "대연동"]),
    ("부산|동래구", ["온천동", "명륜동"]),
    ("부산|연제구", ["거제동", "연산동"]),
    ("부산|부산진구", ["부암동", "양정동", "부전동", "범전동", "전포동"]),
    ("부산|수영구", ["민락동", "남천동"]),
    ("부산|해운대구", ["우동", "중동"]),
    ("대구|달서구", ["죽전동", "감삼동"]),
    ("대구|중구", ["삼덕동", "대봉동"]),
    ("대구|수성구", ["범어동", "만촌동", "연호동", "대흥동"]),
    ("광주|남구", ["봉선동"]),
    ("대전|유성구", ["도룡동", "전민동", "문지동", "신성동"]),
    ("대전|서구", ["둔산동"]),
    ("울산|남구", ["옥동", "신정동"]),
    ("세종|세종시", ["다정동", "어진동", "나성동", "새롬동"]),
    ("전북|전주시 덕진구", ["장동", "만성동"]),
    ("경남|창원시 성산구", ["용호동", "상남동"]),
])

# 수도권 49개 시·구(서울 25 · 경기 20 · 인천 4) 중 최근 1년(2026) 연립·다세대 실거래가 0건인
#  법정동(행정표준코드관리시스템 법정동코드 현존 기준 — 1년 데이터에 없는 동)이 있는 32개 시·구.
#  · 1년 데이터에 모든 법정동이 있는 17개 시·구는 조회하지 않는다:
#    서울 광진구·동대문구·중랑구·강북구·도봉구·노원구·은평구·양천구·구로구·금천구·동작구·관악구 /
#    경기 안양시 동안구·안양시 만안구·부천시 원미구·용인시 수지구 / 인천 미추홀구
METRO_TARGET_GU = [
    # 서울 13
    ("11110", "서울", "종로구"), ("11140", "서울", "중구"), ("11170", "서울", "용산구"),
    ("11200", "서울", "성동구"), ("11290", "서울", "성북구"), ("11410", "서울", "서대문구"),
    ("11440", "서울", "마포구"), ("11500", "서울", "강서구"), ("11560", "서울", "영등포구"),
    ("11650", "서울", "서초구"), ("11680", "서울", "강남구"), ("11710", "서울", "송파구"),
    ("11740", "서울", "강동구"),
    # 경기 16
    ("41290", "경기", "과천시"), ("41135", "경기", "성남시 분당구"), ("41131", "경기", "성남시 수정구"),
    ("41133", "경기", "성남시 중원구"), ("41210", "경기", "광명시"), ("41450", "경기", "하남시"),
    ("41310", "경기", "구리시"), ("41430", "경기", "의왕시"), ("41410", "경기", "군포시"),
    ("41194", "경기", "부천시 소사구"), ("41196", "경기", "부천시 오정구"), ("41281", "경기", "고양시 덕양구"),
    ("41285", "경기", "고양시 일산동구"), ("41117", "경기", "수원시 영통구"), ("41115", "경기", "수원시 팔달구"),
    ("41463", "경기", "용인시 기흥구"),
    # 인천 3
    ("28237", "인천", "부평구"), ("28200", "인천", "남동구"), ("28185", "인천", "연수구"),
]
assert len(METRO_TARGET_GU) == 32 and len(set(g[0] for g in METRO_TARGET_GU)) == 32

SIDO_ALIAS = {"광주": "전남광주"}
Y5_MONTHS = ["%d%02d" % (y, m) for y in range(2022, 2026) for m in range(1, 13)]
BASE_MONTHS = ["2026%02d" % m for m in range(1, 13)]
assert len(Y5_MONTHS) == 48
assert sum(len(v) for v in CORE_GU_DONGS.values()) == 44


def json_sido(sido):
    return SIDO_ALIAS.get(sido, sido)


def _partial_dong_re(dong):
    return re.compile(re.escape(dong) + r"\d+가")


def dong_present(data, sido, gu, dong, exact_only=False):
    """1년 데이터에 해당 동이 있는지 — '남포동4가'·'삼덕동2가' 같은 숫자+가 변형도 같은 권역으로 본다."""
    pref = json_sido(sido) + "|" + gu + "|"
    pat = _partial_dong_re(dong)
    hits = []
    for k in data:
        if not k.startswith(pref):
            continue
        nm = k[len(pref):]
        if nm == dong or (not exact_only and pat.fullmatch(nm)):
            hits.append(k)
    return hits


def is_metro_key(k):
    """수도권 rh 키는 `구군|동` 2단 키(파이프 1개), 지방은 `시도|구군|동` 3단 키."""
    return k.count("|") == 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache-dir", default="")
    ap.add_argument("--budget-seconds", type=int, default=0)
    ap.add_argument("--workers", type=int, default=5)
    ap.add_argument("--assemble-only", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--out", default=OUT_PATH)
    args = ap.parse_args()

    t0 = time.time()
    # 병합 기준은 항상 현재 저장된 1년 기본 데이터(OUT_PATH)
    with open(OUT_PATH, encoding="utf-8") as f:
        base = json.load(f)
    old_data = base["data"]

    # ── 1. 1년 데이터에서 0건인 핵심지 동 확인 (지방 ⭐ 핵심지) ──
    missing_before = collections.OrderedDict()
    for pref, dongs in CORE_GU_DONGS.items():
        sido, gu = pref.split("|", 1)
        for dn in dongs:
            if not dong_present(old_data, sido, gu, dn):
                missing_before.setdefault(pref, []).append(dn)
    print("[1년 0건 핵심지 동]", {k: v for k, v in missing_before.items()},
          "→", sum(len(v) for v in missing_before.values()), "곳")

    # 대상 시군구 = 1년 0건 핵심지 동이 속한 구 (build_rh_estimate.DISTRICTS 실제 코드로 대조) + 수도권 32개 시·구
    lookup = {}
    for lawd, gu, sido in B.DISTRICTS:
        lookup[(sido, gu)] = (lawd, gu, sido)
    local_target_gu = []
    for pref in missing_before.keys():
        sido, gu = pref.split("|", 1)
        hit = lookup.get((json_sido(sido), gu))
        assert hit, "시군구 코드를 찾지 못했습니다: %s" % pref
        lawd, gu_name, sido_rh = hit
        local_target_gu.append((lawd, sido_rh, gu_name))
    assert local_target_gu, "대상 시군구가 없습니다"
    target_gu = local_target_gu + METRO_TARGET_GU
    print("[조회 대상 시군구] 지방", len(local_target_gu), "개 · 수도권", len(METRO_TARGET_GU), "개")

    key = ""
    if not args.assemble_only:
        key = os.environ.get("DATA_GO_KR_SERVICE_KEY", "")
        if not key:
            print("ERROR: 환경변수 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다(vault 이름 비밀값).", file=sys.stderr)
            return 2
    budget = {
        "calls": 0,
        "left": (lambda: -1) if args.budget_seconds <= 0 else (lambda: args.budget_seconds - (time.time() - t0)),
    }

    cells = [(lawd, sido, sgg, ym) for lawd, sido, sgg in target_gu for ym in Y5_MONTHS]
    results = {}
    missing = []
    errors = []

    if args.assemble_only:
        for lawd, sido, sgg, ym in cells:
            got = B.cached_cell(args.cache_dir, lawd, ym)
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
            try:
                got = B.fetch_one(key, lawd, ym, args.cache_dir, budget)
            except Exception as e:  # noqa: BLE001
                return cell, None, "err:%s" % B.mask(e, key)
            if got is None:
                stop.set()
                return cell, None, "budget"
            return cell, got, None

        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
            for cell, got, err in ex.map(work, cells):
                if got is None:
                    missing.append((cell[0], cell[2], cell[3]))
                    if err and err not in ("skip", "budget"):
                        errors.append((cell[0], cell[3], err[:200]))
                else:
                    results[(cell[0], cell[3])] = got

    print(f"완료 칸 {len(results)}/{len(cells)} · API 호출 {budget['calls']}회 · {time.time() - t0:.0f}s")
    if errors:
        print(f"[오류] {len(errors)}건 · 예: {errors[:3]}")
    if missing:
        print(f"[수집 미완] 남은 칸 {len(missing)} · 예: {missing[:5]}")
        return 3

    # ── 2. 202201~202512 거래 집계 (build_rh_estimate 와 같은 필터·계산) ──
    trades = []
    seen = set()
    per_month = collections.Counter()
    skipped = collections.Counter()
    for lawd, sido, sgg, ym in cells:
        _total, items = results[(lawd, ym)]
        for it in items:
            if B.is_released(it):
                skipped["해제"] += 1
                continue
            if B.is_direct(it):
                skipped["직거래"] += 1
                continue
            sqm = B.to_float(it.get("excluUseAr"))
            amount = B.to_int(it.get("dealAmount"))
            umd = (it.get("umdNm") or "").strip()
            if sqm <= 0 or amount <= 0 or not umd:
                skipped["면적·금액·동명 없음"] += 1
                continue
            dkey = (lawd, umd, it.get("mhouseNm", ""), it.get("jibun", ""), it.get("floor", ""),
                    it.get("excluUseAr", ""), it.get("dealAmount", ""), it.get("dealYear", ""),
                    it.get("dealMonth", ""), it.get("dealDay", ""), it.get("houseType", ""))
            if dkey in seen:
                skipped["중복"] += 1
                continue
            seen.add(dkey)
            per_pyeong = amount / (sqm / 3.305785)
            by = B.to_int(it.get("buildYear"))
            band = B.area_band(sqm)
            age = B.age_band(by)
            trades.append((sido, sgg, umd, band, age, per_pyeong))
            per_month[ym] += 1

    precise = collections.defaultdict(list)   # (key, band, age) → [...]
    by_area = collections.defaultdict(list)   # (key, band)
    by_all = collections.defaultdict(list)    # key
    for sido, gu, umd, band, age, pp in trades:
        k = B.loc_key(sido, gu, umd)
        by_all[k].append(pp)
        by_area[(k, band)].append(pp)
        if age:
            precise[(k, band, age)].append(pp)

    y5_data = {}
    for k in sorted(by_all.keys()):
        d = {"all": B.bucket_of(by_all[k])}
        for band in ("S", "M", "L"):
            v = by_area.get((k, band))
            if v:
                d[band] = B.bucket_of(v)
        for band in ("S", "M", "L"):
            for age in ("N", "Mid", "O"):
                v = precise.get((k, band, age))
                if v:
                    d[f"{band}|{age}"] = B.bucket_of(v)
        y5_data[k] = d

    print(f"5년(2022~2025) 거래 {len(trades)}건 · 동 {len(y5_data)}곳 · 제외 {dict(skipped)}")
    print(f"월별 거래(상위 5): {per_month.most_common(5)}")

    # ── 3. 병합: 1년 데이터에 없는 동만 5년 통계로 추가(기존 동은 보존) ──
    merged = dict(old_data)
    added = []
    for k, v in y5_data.items():
        if k in merged:
            continue
        rec = dict(v)
        rec["y5"] = True
        merged[k] = rec
        added.append((k, rec["all"]["n"], rec["all"]["med"]))

    added_trades = sum(n for _, n, _ in added)
    print(f"[5년 보충] {len(added)}곳 · {added_trades}건 추가")
    for k, n, med in sorted(added):
        print(f"  + {k} · {n}건 · 중간값 {med}만/평")

    # ── 4. 1년 0건이던 핵심지 동: 5년 보충으로 살아난 동 / 5년도 0건인 동 ──
    still_zero = collections.OrderedDict()
    revived = collections.OrderedDict()
    for pref, dongs in missing_before.items():
        sido, gu = pref.split("|", 1)
        for dn in dongs:
            hits = dong_present(merged, sido, gu, dn)
            if not hits:
                still_zero.setdefault(pref, []).append(dn)
            else:
                revived.setdefault(pref, []).append("%s(%s)" % (dn, ",".join(k.rsplit("|", 1)[1] for k in hits)))
    print("[5년 보충으로 살아난 핵심지 동]", dict(revived), "→", sum(len(v) for v in revived.values()), "곳")
    print("[5년도 0건 핵심지 동(구 중간값 폴백 대상)]", dict(still_zero),
          "→", sum(len(v) for v in still_zero.values()), "곳")

    # ── 5. 메타 갱신 ──
    data_sorted = collections.OrderedDict((k, merged[k]) for k in sorted(merged.keys()))
    out = collections.OrderedDict()
    out["updatedAt"] = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%dT%H:%M:%S+09:00")
    out["months"] = BASE_MONTHS
    out["totalTrades"] = int(base.get("totalTrades", 0)) + added_trades
    out["sggCount"] = int(base.get("sggCount", 0))
    out["dongCount"] = len(data_sorted)
    out["source"] = base.get("source", B.SOURCE)
    out["keyFormat"] = base.get("keyFormat", "수도권=구군|동 · 지방=시도|구군|동")
    out["excludeEupMyeonRi"] = bool(base.get("excludeEupMyeonRi", False))
    by_sido = collections.OrderedDict()
    for s, st in base.get("bySido", {}).items():
        by_sido[s] = collections.OrderedDict(st)
    metro_sido_of = {}
    for _lawd, sido_rh, gu_name in METRO_TARGET_GU:
        metro_sido_of[gu_name] = sido_rh
    for k, n, _med in added:
        if is_metro_key(k):
            sido = metro_sido_of.get(k.split("|", 1)[0], k.split("|", 1)[0])
        else:
            sido = k.split("|", 1)[0]
        if sido not in by_sido:
            by_sido[sido] = {"sgg": 0, "dong": 0, "trades": 0}
        by_sido[sido]["dong"] = int(by_sido[sido].get("dong", 0)) + 1
        by_sido[sido]["trades"] = int(by_sido[sido].get("trades", 0)) + n
    out["bySido"] = by_sido

    # y5 메타는 병합 결과에서 다시 계산한다(재실행 멱등) — 지방 핵심지(local) + 수도권(metro)
    y5_keys = [k for k, v in data_sorted.items() if v.get("y5")]
    metro_y5 = [k for k in y5_keys if is_metro_key(k)]
    local_y5 = [k for k in y5_keys if not is_metro_key(k)]
    metro_units = collections.OrderedDict()
    for k in sorted(metro_y5):
        gu_name = k.split("|", 1)[0]
        gu_key = "%s|%s" % (metro_sido_of.get(gu_name, ""), gu_name)
        u = metro_units.setdefault(gu_key, {"dongs": 0, "trades": 0})
        u["dongs"] += 1
        u["trades"] += int(data_sorted[k]["all"]["n"])
    metro_trades = sum(u["trades"] for u in metro_units.values())
    local_trades = sum(int(data_sorted[k]["all"]["n"]) for k in local_y5)
    # 지방 핵심지(local) 목록·살아난/0건 동은 이미 병합된 파일의 y5 메타를 이어받는다(재실행 시에도 유지)
    old_y5 = base.get("y5") or {}
    local_gu_meta = old_y5.get("gu") or ["%s|%s" % (p.split("|", 1)[0], p.split("|", 1)[1]) for p in missing_before.keys()]
    revived_meta = old_y5.get("revivedCoreDongs") if old_y5.get("revivedCoreDongs") is not None else revived
    still_zero_meta = old_y5.get("stillZeroCoreDongs") if old_y5.get("stillZeroCoreDongs") is not None else still_zero
    out["y5"] = collections.OrderedDict([
        ("months", Y5_MONTHS),
        ("baseMonths", BASE_MONTHS),
        ("window", "2022.01~2026.12"),
        ("rule", "최근 1년(2026) 연립·다세대 실거래 0건인 동만 2022~2025 실거래로 5년 보충 (기존 1년 데이터가 있는 동은 보존) · 보충 동은 y5:true · "
                 "대상 = 지방 ⭐ 핵심지 44곳 소속 8개 구의 1년 0건 동 + 수도권(서울 13·경기 16·인천 3 = 32개 시·구)의 1년 0건 법정동"),
        ("gu", local_gu_meta),
        ("dongs", len(y5_keys)),
        ("trades", local_trades + metro_trades),
        ("localDongs", len(local_y5)),
        ("localTrades", local_trades),
        ("metroGu", ["%s|%s" % (s, g) for _l, s, g in METRO_TARGET_GU]),
        ("metroDongs", len(metro_y5)),
        ("metroTrades", metro_trades),
        ("metroUnits", metro_units),
        ("revivedCoreDongs", revived_meta),
        ("stillZeroCoreDongs", still_zero_meta),
    ])
    out["data"] = data_sorted

    size = len(json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    print(f"파일 예상 크기 {size:,} bytes · dongCount {out['dongCount']} · totalTrades {out['totalTrades']} · "
          f"y5 지방 {len(local_y5)}곳(이미 병합) + 수도권 {len(metro_y5)}곳")

    if args.dry_run:
        print("[dry-run] 파일을 쓰지 않았습니다.")
        return 0

    tmp = args.out + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, args.out)
    print(f"저장: {args.out} ({os.path.getsize(args.out):,} bytes) · {time.time() - t0:.0f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
