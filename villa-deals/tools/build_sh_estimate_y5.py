#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""sh_estimate.json — ⭐ 핵심지 44곳 중 최근 1년(2026) 0건인 동만 최근 5년(2022~2025) 실거래로 보충.

배경: 유형1(⭐ 핵심지 44곳)에서 최근 1년 단독·다가구 실거래가 0건이라 기준값이 없다는 이유로
      물건이 통째로 빠지던 문제. 1년 0건인 핵심지 소속 시군구만 202201~202512(48개월)을
      국토교통부 단독/다가구 매매 실거래가 API로 조회해, 1년 데이터가 없는 동만 5년 통계로
      채운다(기존 1년 데이터가 있는 동은 덮어쓰지 않는다). 5년 보충 동에는 `y5: true` 를 붙인다.

- 인증키: vault 이름 비밀값 DATA_GO_KR_SERVICE_KEY (환경변수로만 읽는다. 값은 절대 출력·저장하지 않는다)
- 사용법:
    python3 build_sh_estimate_y5.py --cache-dir DIR              # 조회 후 병합(이미 받은 칸은 캐시 재사용)
    python3 build_sh_estimate_y5.py --assemble-only --cache-dir DIR   # 캐시만으로 병합
    python3 build_sh_estimate_y5.py --dry-run --cache-dir DIR    # 파일 쓰지 않고 결과만 출력
- 원시 XML 캐시는 저장소 밖(work_tmp/sh_cache 등)에 둔다 — 저장소에는 집계 JSON만 커밋.
"""
import argparse
import collections
import concurrent.futures
import json
import os
import sys
import threading
import time
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_sh_estimate as B  # noqa: E402

OUT_PATH = B.OUT_PATH

# 최근 1년(2026) 데이터가 0건인 ⭐ 핵심지 소속 시군구 — 44곳 핵심 동을 18개 구에 대조해 확인
#   (1년 데이터에 동이 없는 핵심지: 부산 중구 중앙동 · 대구 중구 삼덕동 · 대구 수성구 연호동·대흥동 ·
#    대전 유성구 전민동 · 세종시 어진동·나성동·새롬동 — 8곳 / 5개 구)
TARGET_GU = [
    ("26110", "부산", "중구"),
    ("27110", "대구", "중구"),
    ("27260", "대구", "수성구"),
    ("30200", "대전", "유성구"),
    ("36110", "세종", "세종시"),
]

# ⭐ 선호 핵심지 44곳 → 소속 시군구 (CORE_DONGS 44개를 구별로 대조)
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

Y5_MONTHS = ["%d%02d" % (y, m) for y in range(2022, 2026) for m in range(1, 13)]
BASE_MONTHS = ["2026%02d" % m for m in range(1, 13)]
assert len(Y5_MONTHS) == 48


def dong_present(data, pref, dong):
    """1년 데이터에 해당 동이 있는지 — '남포동4가'·'삼덕동2가' 같은 숫자+가 변형도 같은 권역으로 본다."""
    import re
    pat = re.compile(re.escape(dong) + r"\d+가")
    hits = []
    for k in data:
        if not k.startswith(pref + "|"):
            continue
        nm = k.split("|", 2)[2]
        if nm == dong or pat.fullmatch(nm):
            hits.append(k)
    return hits


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache-dir", default="")
    ap.add_argument("--budget-seconds", type=int, default=0)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--assemble-only", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--out", default=OUT_PATH)
    args = ap.parse_args()

    t0 = time.time()
    # 병합 기준은 항상 현재 저장된 1년 기본 데이터(OUT_PATH)
    with open(OUT_PATH, encoding="utf-8") as f:
        base = json.load(f)
    old_data = base["data"]

    # ── 1. 1년 데이터에서 0건인 핵심지 동 확인 ──
    missing_before = collections.OrderedDict()
    for pref, dongs in CORE_GU_DONGS.items():
        for dn in dongs:
            if not dong_present(old_data, pref, dn):
                missing_before.setdefault(pref, []).append(dn)
    print("[1년 0건 핵심지 동]", {k: v for k, v in missing_before.items()},
          "→", sum(len(v) for v in missing_before.values()), "곳")

    # 대상 시군구 = 1년 0건 핵심지 동이 속한 구 (TARGET_GU 와 대조)
    target_prefs = set(missing_before.keys())
    target_gu = [(lawd, sido, sgg) for lawd, sido, sgg in TARGET_GU if "%s|%s" % (sido, sgg) in target_prefs]
    assert target_gu, "대상 시군구가 없습니다"
    print("[조회 대상 시군구]", [(l, s, g) for l, s, g in target_gu])

    key = ""
    if not args.assemble_only:
        key = os.environ.get("DATA_GO_KR_SERVICE_KEY", "")
        if not key:
            print("ERROR: 환경변수 DATA_GO_KR_SERVICE_KEY 가 비어 있습니다(vault 이름 비밀값).", file=sys.stderr)
            return 2
    budget = B.Budget(args.budget_seconds)

    cells = [(lawd, sido, sgg, ym) for lawd, sido, sgg in target_gu for ym in Y5_MONTHS]
    results = {}
    missing = []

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
            got = B.fetch_one(key, lawd, ym, args.cache_dir, budget)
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

    print(f"완료 칸 {len(results)}/{len(cells)} · API 호출 {budget.calls}회 · {time.time() - t0:.0f}s")
    if missing:
        print(f"[수집 미완] 남은 칸 {len(missing)} · 예: {missing[:5]}")
        return 3

    # ── 2. 202201~202512 거래 집계 (build_sh_estimate 와 같은 필터·계산) ──
    trades = []
    per_month = collections.Counter()
    skipped = collections.Counter()
    for lawd, sido, sgg, ym in cells:
        total, items = results[(lawd, ym)]
        for it in items:
            if B.is_released(it):
                skipped["해제"] += 1
                continue
            if B.is_direct(it):
                skipped["직거래"] += 1
                continue
            plot = B.to_float(it.get("plottageAr"))
            amount = B.to_int(it.get("dealAmount"))
            umd = (it.get("umdNm") or "").strip()
            if plot <= 0 or amount <= 0 or not umd:
                skipped["대지면적·금액·동명 없음"] += 1
                continue
            ht = (it.get("houseType") or "").strip()
            if ht not in ("단독", "다가구"):
                skipped["유형 기타"] += 1
                continue
            land_pp = amount / (plot / B.SQM_PER_PYEONG)
            floor_ar = B.to_float(it.get("totalFloorAr"))
            floor_pp = (amount / (floor_ar / B.SQM_PER_PYEONG)) if floor_ar > 0 else 0.0
            trades.append((sido, sgg, umd, ht, land_pp, floor_pp))
            per_month[ym] += 1

    y5_out, _stats = B.assemble(trades, drop_ri=False)
    y5_data = y5_out["data"]
    print(f"5년(2022~2025) 거래 {len(trades)}건 · 동 {len(y5_data)}곳 · 제외 {dict(skipped)}")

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
        for dn in dongs:
            hits = dong_present(merged, pref, dn)
            if not hits:
                still_zero.setdefault(pref, []).append(dn)
            else:
                revived.setdefault(pref, []).append("%s(%s)" % (dn, ",".join(k.split("|", 2)[2] for k in hits)))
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
    by_sido = collections.OrderedDict()
    for s, st in base.get("bySido", {}).items():
        by_sido[s] = collections.OrderedDict(st)
    for k, n, med in added:
        sido = k.split("|", 1)[0]
        if sido not in by_sido:
            by_sido[sido] = {"sggCount": 0, "dongCount": 0, "trades": 0, "over700": 0}
        by_sido[sido]["dongCount"] = int(by_sido[sido].get("dongCount", 0)) + 1
        by_sido[sido]["trades"] = int(by_sido[sido].get("trades", 0)) + n
        if med > B.THRESHOLD:
            by_sido[sido]["over700"] = int(by_sido[sido].get("over700", 0)) + 1
    out["bySido"] = by_sido
    # 시군구 수 재집계(참고)
    out["y5"] = collections.OrderedDict([
        ("months", Y5_MONTHS),
        ("baseMonths", BASE_MONTHS),
        ("window", "2022.01~2026.12"),
        ("rule", "최근 1년(2026) 단독·다가구 실거래 0건인 ⭐ 핵심지 소속 시군구의 0건 동만 2022~2025 실거래로 5년 보충 (기존 1년 데이터가 있는 동은 보존) · 보충 동은 y5:true"),
        ("gu", ["%s|%s" % (s, g) for _l, s, g in target_gu]),
        ("dongs", len(added)),
        ("trades", added_trades),
        ("revivedCoreDongs", revived),
        ("stillZeroCoreDongs", still_zero),
    ])
    out["source"] = base.get("source", B.SOURCE)
    out["data"] = data_sorted

    size = len(json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    print(f"파일 예상 크기 {size:,} bytes · dongCount {out['dongCount']} · totalTrades {out['totalTrades']}")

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
