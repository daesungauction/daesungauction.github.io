#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""rh_estimate.json 재집계 — 무딱지(재개발·모아타운 구역 거래 제외) + 층 3단 분리(B/1F/G) + 할인율 보정 계수(floorAdj).

`build_rh_estimate.py` 가 만든 국토부 연립·다세대 실거래 집계(2026.01~2026.12 · 지방 핵심지 5년 보충 y5)를
다음 규칙으로 다시 집계한다.

1. 무딱지 필터 — data/redev_zones.json 구역명에서 `법정동 + 본번` 을 추출(완료 단계 준공·입주·사용승인 제외 · 3,204구역)해
   같은 구의 거래 지번 본번과 일치하면 그 거래를 무딱지 기준 버킷에서 뺀다.
   · 구역명에 지번이 없는 구역(예: '가리봉1구역')은 매칭 불가 → 과소 추정(하한선).
   · 구역 내 거래를 빼서 동 전체가 0건이 되는 드문 경우에만 전체 거래로 폴백하고 레코드에 `zoneFallback:true`.
2. 층 3단 분리 — API `floor` 기준 `<=0 → B`(반지하) · `==1 → 1F`(1층) · `>=2 → G`(2층+).
   · 기존 호환 키(all · S/M/L · band|age)는 무딱지 기준으로 갱신, 같은 {n, med, p25, p75} 포맷.
   · 신규 키: `band|age|B/1F/G` · `band|B/1F/G`.
3. 할인율 보정 계수(floorAdj) — 구(sgg)별 `(동×면적×연식)` 버킷쌍(nB>=1·nG>=3 / n1F>=1·nG>=3)의
   `1 − medB/medG`, `1 − med1F/medG` 중간값(0~0.60 클램프). 표본 3쌍 미만 구는 시도 중간값(3쌍 미만 → 전국 기본값
   B 0.28 · 1F 0.22)으로 폴백.
4. 캐시 우선 재활용 — work_tmp/rh_cache(1년) · work_tmp/rh_y5_cache(5년 보충) XML 캐시를 그대로 읽고,
   캐시에 없는 (구·월) 칸만 국토부 API(RTMSDataSvcRHTrade2)를 호출한다. 인증키는 환경변수
   DATA_GO_KR_SERVICE_KEY(vault 이름 비밀값)로만 쓰고 값은 절대 출력·저장하지 않는다.

사용법:
  python3 build_rh_estimate_floor.py --cache-dir /workspace/work_tmp/rh_cache \\
      --y5-cache-dir /workspace/work_tmp/rh_y5_cache
  python3 build_rh_estimate_floor.py --cache-dir ... --y5-cache-dir ... --dry-run   # 파일 쓰지 않고 결과 요약만
"""
import argparse
import collections
import json
import os
import re
import statistics
import sys
import time
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_rh_estimate as B  # noqa: E402

OUT_PATH = B.OUT_PATH
REDEV_JSON = os.path.normpath(os.path.join(HERE, "..", "data", "redev_zones.json"))
COMPLETED_STAGE_WORDS = ("준공", "입주", "사용승인")   # 완료 단계는 무딱지 대상에서 뺀다(3,559 − 355 = 3,204구역)
FLOOR_CLASSES = ("B", "1F", "G")
MIN_PAIRS = 3                 # 구·시도 중간값을 인정하는 최소 버킷쌍 수
ADJ_CLAMP = (0.0, 0.60)       # 할인율 보정 계수 합리 클램프
DEFAULT_ADJ = {"B": 0.28, "1F": 0.22}   # 표본이 전혀 없는 지역의 전국 기본값(서울 실측 기준)

# 구역명에서 `법정동 + 본번` 추출.
#  A) 번지 표기: '봉천동 950-20번지', '고척동253번지일대', '봉천동 1536의 1번지'
#  B) 번지 없이 공백+번호: '면목동 119-1 일대', '등촌동 649 일원', '답십리동 250-15 가로', '중림동 398', '고덕동 258 외 1필지'
#  · '동자동2'·'초읍1'·'당리1' 처럼 공백 없이 붙은 구역 일련번호는 제외(지번 아님)
#  · 추출한 동 이름은 그 구의 실제 거래 법정동명(umdNm)과 일치할 때만 채택 → '정비창전면1'·'면목본동' 같은 오탐 차단
_DONG_TOKEN = r"([가-힣]{1,10}(?:\d{1,2})?(?:동|가|읍|면|리))"
_ZONE_PAT_A = re.compile(_DONG_TOKEN + r"\s*(\d{1,4})(?:\s*-\s*\d{1,4})?(?:\s*의\s*\d+)?\s*번지")
_ZONE_PAT_B = re.compile(_DONG_TOKEN + r"\s+(\d{1,4})(?:\s*-\s*\d{1,4})?(?=\s*(?:일대|일원|가로|외\b|인근|[\),]|$|\s))")

_REGION_TO_SIDO = {
    "서울": "서울", "경기": "경기", "부산": "부산", "인천": "인천", "대전": "대전", "전북": "전북",
    "경남": "경남", "대구": "대구", "광주": "전남광주", "경북": "경북", "충남": "충남",
    "전남": "전남광주", "강원": "강원", "제주": "제주", "울산": "울산", "충북": "충북", "세종": "세종",
}


def floor_class(floor_text):
    """API floor 값 → B(반지하·지층, <=0) / 1F(1층) / G(2층 이상). 빈 값은 안전하게 G."""
    s = str(floor_text if floor_text is not None else "").strip()
    if not s:
        return "G"
    try:
        v = int(round(float(s)))
    except Exception:  # noqa: BLE001
        return "G"
    if v <= 0:
        return "B"
    if v == 1:
        return "1F"
    return "G"


def _scope_lawds(z):
    """구역이 속한 시군구(LAWD_CD) 후보 — 구역의 code(5자리) · gu(서울 자치구명 / 지방 시·구명)."""
    out = set()
    code = (z.get("code") or "").strip()
    gu = (z.get("gu") or "").strip()
    sido = _REGION_TO_SIDO.get(z.get("region") or "", z.get("region") or "")
    for lawd, name, sd in B.DISTRICTS:
        if code and lawd == code:
            out.add(lawd)
            continue
        if sido and sd != sido:
            continue
        if name == gu or (gu.endswith("시") and name.startswith(gu + " ")):
            out.add(lawd)
    return out


def build_zone_rules(redev_path, legal_by_lawd):
    """redev_zones.json → ({lawd: {(법정동, 본번)}}, 통계). 완료 단계 제외 · 법정동명 검증."""
    with open(redev_path, encoding="utf-8") as f:
        zd = json.load(f)
    zones = zd.get("zones") or []
    active = [z for z in zones if not any(w in (z.get("stage") or "") for w in COMPLETED_STAGE_WORDS)]
    rules = collections.defaultdict(set)
    stats = {
        "zonesTotal": len(zones),
        "zonesCompletedExcluded": len(zones) - len(active),
        "zonesActive": len(active),
        "zonesParsedJibun": 0,
        "zonesApplied": 0,
        "zonesNoLegalDong": 0,
        "ruleCount": 0,
        "ruleGuCount": 0,
    }
    for z in active:
        nm = z.get("name") or ""
        hits = []
        for m in _ZONE_PAT_A.finditer(nm):
            hits.append((m.start(), m.group(1), m.group(2)))
        for m in _ZONE_PAT_B.finditer(nm):
            if not any(abs(m.start() - h[0]) < 2 and m.group(1) == h[1] for h in hits):
                hits.append((m.start(), m.group(1), m.group(2)))
        if not hits:
            continue
        stats["zonesParsedJibun"] += 1
        scopes = _scope_lawds(z)
        applied = False
        for _pos, dong, bon in hits:
            for lawd in scopes:
                if dong in legal_by_lawd.get(lawd, ()):
                    rules[lawd].add((dong, str(int(bon))))
                    applied = True
        if applied:
            stats["zonesApplied"] += 1
        else:
            stats["zonesNoLegalDong"] += 1
    stats["ruleCount"] = sum(len(v) for v in rules.values())
    stats["ruleGuCount"] = len(rules)
    return rules, stats


def _items_to_trades(items, lawd, gu, sido, seen, skipped, per_month=None, ym=None):
    """build_rh_estimate 와 같은 필터(해제·직거래 제외 · 중복 제거)로 거래 튜플 목록 생성."""
    out = []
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
        pp = amount / (sqm / 3.305785)  # 만원/평
        by = B.to_int(it.get("buildYear"))
        jibun = (it.get("jibun") or "").strip()
        out.append({
            "lawd": lawd, "gu": gu, "sido": sido, "umd": umd, "jibun": jibun,
            "bon": jibun.split("-")[0].strip(),
            "band": B.area_band(sqm), "age": B.age_band(by),
            "fc": floor_class(it.get("floor")), "pp": pp,
        })
        if per_month is not None and ym:
            per_month[ym] += 1
    return out


def collect_year1(cache_dir, key, budget_state):
    trades = []
    seen = set()
    skipped = collections.Counter()
    per_month = collections.Counter()
    lawds_seen = set()
    missing = []
    for lawd, gu, sido in B.DISTRICTS:
        for ym in B.MONTHS:
            got = B.cached_cell(cache_dir, lawd, ym) if cache_dir else None
            if got is None:
                if not key:
                    missing.append((lawd, ym))
                    continue
                if budget_state["left"]() <= 0:
                    missing.append((lawd, ym))
                    continue
                try:
                    got = B.fetch_one(key, lawd, ym, cache_dir, budget_state)
                except Exception as e:  # noqa: BLE001
                    raise RuntimeError(B.mask(e, key))
                if got is None:
                    missing.append((lawd, ym))
                    continue
            _total, items = got
            ts = _items_to_trades(items, lawd, gu, sido, seen, skipped, per_month, ym)
            if ts:
                lawds_seen.add(lawd)
            trades.extend(ts)
    return trades, skipped, per_month, lawds_seen, missing


def collect_y5(y5_cache_dir, key, budget_state, y5_keys, y5_meta):
    """기존 rh_estimate.json 의 y5:true 동(112곳)만 5년 캐시(2022~2025)에서 다시 집계."""
    lookup = {}
    for lawd, gu, sido in B.DISTRICTS:
        lookup[(sido, gu)] = (lawd, gu, sido)
    targets = []
    for pref in list(y5_meta.get("gu") or []) + list(y5_meta.get("metroGu") or []):
        if "|" not in pref:
            continue
        sido, gu = pref.split("|", 1)
        hit = lookup.get((sido, gu))
        if hit:
            targets.append(hit)
    targets = list(dict.fromkeys(targets))
    months = y5_meta.get("months") or []
    trades = []
    seen = set()
    skipped = collections.Counter()
    missing = []
    for lawd, gu, sido in targets:
        for ym in months:
            got = B.cached_cell(y5_cache_dir, lawd, ym) if y5_cache_dir else None
            if got is None:
                if not key:
                    missing.append((lawd, ym))
                    continue
                if budget_state["left"]() <= 0:
                    missing.append((lawd, ym))
                    continue
                got = B.fetch_one(key, lawd, ym, y5_cache_dir, budget_state)
                if got is None:
                    missing.append((lawd, ym))
                    continue
            _total, items = got
            for t in _items_to_trades(items, lawd, gu, sido, seen, skipped):
                if B.loc_key(sido, gu, t["umd"]) in y5_keys:
                    trades.append(t)
    return trades, skipped, missing


def build_record(tlist):
    """거래 목록 → {n, med, p25, p75} 버킷 레코드(기존 호환 키 + 층 3단 키)."""
    out = {"all": B.bucket_of([t["pp"] for t in tlist])}
    by_band = collections.defaultdict(list)
    by_ba = collections.defaultdict(list)
    by_bf = collections.defaultdict(list)
    by_baf = collections.defaultdict(list)
    for t in tlist:
        b, a, f, pp = t["band"], t["age"], t["fc"], t["pp"]
        by_band[b].append(pp)
        if a:
            by_ba[(b, a)].append(pp)
        by_bf[(b, f)].append(pp)
        if a:
            by_baf[(b, a, f)].append(pp)
    for b in ("S", "M", "L"):
        if by_band.get(b):
            out[b] = B.bucket_of(by_band[b])
    for b in ("S", "M", "L"):
        for a in ("N", "Mid", "O"):
            if by_ba.get((b, a)):
                out[f"{b}|{a}"] = B.bucket_of(by_ba[(b, a)])
    for b in ("S", "M", "L"):
        for f in FLOOR_CLASSES:
            if by_bf.get((b, f)):
                out[f"{b}|{f}"] = B.bucket_of(by_bf[(b, f)])
    for b in ("S", "M", "L"):
        for a in ("N", "Mid", "O"):
            for f in FLOOR_CLASSES:
                if by_baf.get((b, a, f)):
                    out[f"{b}|{a}|{f}"] = B.bucket_of(by_baf[(b, a, f)])
    return out


def _median(vals):
    return statistics.median(vals) if vals else None


def _clamp(v):
    return max(ADJ_CLAMP[0], min(ADJ_CLAMP[1], v))


def compute_floor_adj(data):
    """구(sgg)·시도 별 반지하(B)·1층(1F) 할인율 보정 계수(중간값 · 0~0.60 클램프)."""
    gu2sido = {}
    for _lawd, gu, sido in B.DISTRICTS:
        if sido in B.METRO_SIDO:
            gu2sido[gu] = sido
    pairs_gu = collections.defaultdict(lambda: {"B": [], "1F": []})
    for k, rec in data.items():
        if rec.get("y5"):
            continue
        parts = k.split("|")
        if len(parts) == 2:
            gu = parts[0]
        else:
            gu = parts[0] + "|" + parts[1]
            gu2sido[gu] = parts[0]
        for b in ("S", "M", "L"):
            for a in ("N", "Mid", "O"):
                g = rec.get(f"{b}|{a}|G")
                if not (g and g["n"] >= 3 and g["med"] > 0):
                    continue
                for fc in ("B", "1F"):
                    x = rec.get(f"{b}|{a}|{fc}")
                    if x and x["n"] >= 1 and x["med"] > 0:
                        pairs_gu[gu][fc].append(_clamp(1 - x["med"] / g["med"]))
    pairs_sido = collections.defaultdict(lambda: {"B": [], "1F": []})
    for gu, dd in pairs_gu.items():
        sd = gu2sido.get(gu)
        if not sd:
            continue
        for fc in ("B", "1F"):
            pairs_sido[sd][fc].extend(dd[fc])

    by_gu = collections.OrderedDict()
    for gu in sorted(pairs_gu.keys()):
        dd = pairs_gu[gu]
        ent = collections.OrderedDict()
        if len(dd["B"]) >= MIN_PAIRS:
            ent["B"] = round(_median(dd["B"]), 3)
            ent["pairsB"] = len(dd["B"])
        if len(dd["1F"]) >= MIN_PAIRS:
            ent["1F"] = round(_median(dd["1F"]), 3)
            ent["pairs1F"] = len(dd["1F"])
        if ent:
            by_gu[gu] = ent
    by_sido = collections.OrderedDict()
    for sd in B.SIDO_ORDER:
        dd = pairs_sido.get(sd)
        if not dd:
            continue
        ent = collections.OrderedDict()
        if len(dd["B"]) >= MIN_PAIRS:
            ent["B"] = round(_median(dd["B"]), 3)
            ent["pairsB"] = len(dd["B"])
        if len(dd["1F"]) >= MIN_PAIRS:
            ent["1F"] = round(_median(dd["1F"]), 3)
            ent["pairs1F"] = len(dd["1F"])
        if ent:
            by_sido[sd] = ent
    all_b = [v for dd in pairs_gu.values() for v in dd["B"]]
    all_1f = [v for dd in pairs_gu.values() for v in dd["1F"]]
    seoul_b = pairs_sido.get("서울", {}).get("B", [])
    seoul_1f = pairs_sido.get("서울", {}).get("1F", [])
    return collections.OrderedDict([
        ("byGu", by_gu),
        ("bySido", by_sido),
        ("default", collections.OrderedDict([("B", DEFAULT_ADJ["B"]), ("1F", DEFAULT_ADJ["1F"])])),
        ("minPairs", MIN_PAIRS),
        ("clamp", list(ADJ_CLAMP)),
        ("rule", "(동×면적×연식) 버킷쌍(nB>=1·nG>=3 / n1F>=1·nG>=3)의 1−medX/medG 중간값(0~0.60 클램프) · "
                 "구 표본 <3쌍 → 시도 중간값(<3쌍 → 전국 기본값 B 0.28·1F 0.22) · 무딱지 기준"),
        ("measured", collections.OrderedDict([
            ("national", {"B": round(_median(all_b), 3) if all_b else None,
                          "1F": round(_median(all_1f), 3) if all_1f else None,
                          "pairsB": len(all_b), "pairs1F": len(all_1f)}),
            ("seoul", {"B": round(_median(seoul_b), 3) if seoul_b else None,
                       "1F": round(_median(seoul_1f), 3) if seoul_1f else None,
                       "pairsB": len(seoul_b), "pairs1F": len(seoul_1f)}),
        ])),
    ])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache-dir", required=True, help="1년(202601~202612) RTMS XML 캐시 디렉터리")
    ap.add_argument("--y5-cache-dir", default="", help="5년 보충(202201~202512) RTMS XML 캐시 디렉터리")
    ap.add_argument("--redev-json", default=REDEV_JSON)
    ap.add_argument("--out", default=OUT_PATH)
    ap.add_argument("--dry-run", action="store_true", help="파일을 쓰지 않고 결과만 출력")
    ap.add_argument("--budget-seconds", type=int, default=0)
    args = ap.parse_args()

    t0 = time.time()
    with open(args.out if os.path.exists(args.out) else OUT_PATH, encoding="utf-8") as f:
        prev = json.load(f)
    prev_size = os.path.getsize(args.out if os.path.exists(args.out) else OUT_PATH)

    key = os.environ.get("DATA_GO_KR_SERVICE_KEY", "")
    budget_state = {
        "calls": 0,
        "left": (lambda: -1) if args.budget_seconds <= 0 else (lambda: args.budget_seconds - (time.time() - t0)),
    }

    # ── 1) 1년 거래 수집(캐시 우선 · 없는 칸만 API) ─────────────────────────
    trades1, skipped1, per_month, lawds_seen, missing1 = collect_year1(args.cache_dir, key, budget_state)
    if missing1:
        print(f"[수집 미완] 1년 캐시 없는 칸 {len(missing1)} · 예: {missing1[:5]} (DATA_GO_KR_SERVICE_KEY 필요)", file=sys.stderr)
        return 3
    print(f"[1년] 거래 {len(trades1):,}건 · 제외 {dict(skipped1)} · API 호출 {budget_state['calls']}회 · {time.time() - t0:.1f}s")

    legal_by_lawd = collections.defaultdict(set)
    for t in trades1:
        legal_by_lawd[t["lawd"]].add(t["umd"])

    # ── 2) 무딱지 구역 규칙 ───────────────────────────────────────────────
    rules, zstats = build_zone_rules(args.redev_json, legal_by_lawd)
    for t in trades1:
        t["zone"] = (t["umd"], t["bon"]) in rules.get(t["lawd"], ())
    zone_matched_1 = sum(1 for t in trades1 if t["zone"])
    print(f"[무딱지] 구역 {zstats} · 1년 구역내 거래 {zone_matched_1:,}건")

    # ── 3) 1년 레코드(무딱지 · 층 3단) ────────────────────────────────────
    bykey = collections.defaultdict(list)
    for t in trades1:
        bykey[B.loc_key(t["sido"], t["gu"], t["umd"])].append(t)
    data = collections.OrderedDict()
    zone_fallback = []
    kept_1 = 0
    for k in sorted(bykey.keys()):
        ts = bykey[k]
        nt = [t for t in ts if not t["zone"]]
        if ts and not nt:
            rec = build_record(ts)
            rec["zoneFallback"] = True
            zone_fallback.append(k)
            kept_1 += len(ts)
        else:
            rec = build_record(nt)
            kept_1 += len(nt)
        data[k] = rec

    # ── 4) 5년 보충(y5) 재집계 ───────────────────────────────────────────
    y5_keys = set(k for k, v in prev.get("data", {}).items() if v.get("y5"))
    y5_meta_prev = prev.get("y5") or {}
    y5_trades = []
    y5_missing = []
    if args.y5_cache_dir and y5_keys:
        y5_trades, _sk5, y5_missing = collect_y5(args.y5_cache_dir, key, budget_state, y5_keys, y5_meta_prev)
        if y5_missing:
            print(f"[수집 미완] 5년 캐시 없는 칸 {len(y5_missing)} · 예: {y5_missing[:5]}", file=sys.stderr)
            return 3
        for t in y5_trades:
            t["zone"] = (t["umd"], t["bon"]) in rules.get(t["lawd"], ())
    zone_matched_5 = sum(1 for t in y5_trades if t["zone"])
    bykey5 = collections.defaultdict(list)
    for t in y5_trades:
        bykey5[B.loc_key(t["sido"], t["gu"], t["umd"])].append(t)
    for k in sorted(y5_keys):
        ts = bykey5.get(k, [])
        nt = [t for t in ts if not t["zone"]]
        if ts and not nt:
            rec = build_record(ts)
            rec["zoneFallback"] = True
            zone_fallback.append(k)
        elif ts:
            rec = build_record(nt)
        else:
            rec = prev["data"][k]   # 5년 캐시에 그 동이 없으면 기존 레코드 보존
        rec["y5"] = True
        data[k] = rec
    data = collections.OrderedDict((k, data[k]) for k in sorted(data.keys()))
    print(f"[y5] {len(y5_trades)}건(구역내 {zone_matched_5}) · y5 동 {sum(1 for v in data.values() if v.get('y5'))}곳")

    # ── 5) 할인율 보정 계수 ───────────────────────────────────────────────
    floor_adj = compute_floor_adj(data)

    # ── 6) 메타 ──────────────────────────────────────────────────────────
    # 최종 데이터에 반영된 거래 기준 시군구·시도 집계
    by_sido = collections.OrderedDict((s, {"sgg": 0, "dong": 0, "trades": 0}) for s in B.SIDO_ORDER)
    sido_sgg = collections.defaultdict(set)
    gu2sido = {}
    for lawd, gu, sido in B.DISTRICTS:
        gu2sido[gu if sido in B.METRO_SIDO else sido + "|" + gu] = sido
        if sido in B.METRO_SIDO:
            gu2sido[gu] = sido
    for k, rec in data.items():
        parts = k.split("|")
        if len(parts) == 2:
            sido = gu2sido.get(parts[0], "")
            sgg = parts[0]
        else:
            sido = parts[0]
            sgg = parts[0] + "|" + parts[1]
        if sido in by_sido:
            by_sido[sido]["dong"] += 1
            by_sido[sido]["trades"] += int(rec["all"]["n"])
            sido_sgg[sido].add(sgg)
    for s in B.SIDO_ORDER:
        by_sido[s]["sgg"] = len(sido_sgg[s])

    total_final = sum(int(v["all"]["n"]) for v in data.values())
    total_before = len(trades1) + len(y5_trades)
    y5_local = [k for k in y5_keys if k in data]
    y5_metro_keys = [k for k in y5_local if k.count("|") == 1]
    y5_local_keys = [k for k in y5_local if k.count("|") != 1]
    metro_units = collections.OrderedDict()
    for k in sorted(y5_metro_keys):
        gu_name = k.split("|", 1)[0]
        sido_rh = gu2sido.get(gu_name, "")
        gu_key = f"{sido_rh}|{gu_name}"
        u = metro_units.setdefault(gu_key, {"dongs": 0, "trades": 0})
        u["dongs"] += 1
        u["trades"] += int(data[k]["all"]["n"])
    metro_trades = sum(int(data[k]["all"]["n"]) for k in y5_metro_keys)
    local_trades = sum(int(data[k]["all"]["n"]) for k in y5_local_keys)
    y5_meta = collections.OrderedDict(y5_meta_prev)
    y5_meta["dongs"] = len(y5_local)
    y5_meta["trades"] = local_trades + metro_trades
    y5_meta["localDongs"] = len(y5_local_keys)
    y5_meta["localTrades"] = local_trades
    y5_meta["metroDongs"] = len(y5_metro_keys)
    y5_meta["metroTrades"] = metro_trades
    y5_meta["metroUnits"] = metro_units

    sgg_count = sum(by_sido[s]["sgg"] for s in B.SIDO_ORDER)
    kst = timezone(timedelta(hours=9))
    out = collections.OrderedDict()
    out["updatedAt"] = datetime.now(kst).strftime("%Y-%m-%dT%H:%M:%S+09:00")
    out["months"] = B.MONTHS
    out["totalTrades"] = total_final
    out["totalTradesBeforeZone"] = total_before
    out["zoneExcludedTrades"] = total_before - total_final
    out["sggCount"] = sgg_count
    out["dongCount"] = len(data)
    out["source"] = prev.get("source", B.SOURCE)
    out["keyFormat"] = prev.get("keyFormat", "수도권=구군|동 · 지방=시도|구군|동")
    out["excludeEupMyeonRi"] = bool(prev.get("excludeEupMyeonRi", False))
    out["zoneFilter"] = collections.OrderedDict([
        ("rule", "redev_zones.json 구역명의 법정동+본번(완료 단계 제외)과 거래 지번 본번 일치 → 무딱지 버킷에서 제외 · 지번 없는 구역은 미매칭(하한)"),
        ] + list(zstats.items()) + [("zoneMatchedTrades1y", zone_matched_1), ("zoneMatchedTradesY5", zone_matched_5),
        ("zoneFallbackDongs", len(zone_fallback))])
    out["floorSplit"] = collections.OrderedDict([
        ("classes", {"B": "floor <= 0 (반지하·지층)", "1F": "floor == 1 (1층)", "G": "floor >= 2 (2층+)"}),
        ("keys", ["band|age|B", "band|age|1F", "band|age|G", "band|B", "band|1F", "band|G"]),
        ("legacyKeysRecalculated", ["all", "S/M/L", "band|age"]),
    ])
    out["floorAdj"] = floor_adj
    out["bySido"] = by_sido
    out["y5"] = y5_meta
    out["data"] = data

    payload = json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    print(f"[요약] totalTrades {prev.get('totalTrades')} → {total_final} (구역 제외 {total_before - total_final}) · "
          f"dong {len(data)} · sgg {sgg_count} · zoneFallback {len(zone_fallback)}")
    print(f"[floorAdj] default {dict(floor_adj['default'])} · measured {json.dumps(floor_adj['measured'], ensure_ascii=False)} · "
          f"byGu {len(floor_adj['byGu'])}개 · bySido {len(floor_adj['bySido'])}개")
    print(f"[용량] {prev_size:,} bytes → {len(payload):,} bytes ({len(payload) / prev_size:.2f}배)")
    # 핵심 검증: 마포구 망원동 61.9㎡(18.725평) 구축(1997) 반지하
    rec_mw = data.get("마포구|망원동")
    if rec_mw:
        avg = 61.9 / 3.305785
        for kk in ("L|O", "L|O|B", "L|O|1F", "L|O|G"):
            b = rec_mw.get(kk)
            if b:
                print(f"  망원동 {kk}: n={b['n']} med={b['med']} p25={b['p25']} p75={b['p75']} → 18.72평 {b['med'] * avg / 10000:.2f}억")
    if args.dry_run:
        print("[dry-run] 파일을 쓰지 않았습니다.")
        return 0
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    tmp = args.out + ".tmp"
    with open(tmp, "wb") as f:
        f.write(payload)
    os.replace(tmp, args.out)
    print(f"저장: {args.out} ({os.path.getsize(args.out):,} bytes) · {time.time() - t0:.1f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
