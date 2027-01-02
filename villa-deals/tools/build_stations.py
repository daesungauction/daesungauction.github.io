#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""전국 도시철도·광역전철 역 좌표 → villa-deals/data/stations.json 빌더.

원천(임의 추측 좌표 없음):
  - OpenStreetMap (Overpass API) — © OpenStreetMap contributors, ODbL
      1) 국내 railway=station / railway=halt / public_transport=station(subway) 역 노드
      2) 도시철도·광역전철 노선 relation(route=subway|light_rail|monorail,
         및 수도권 전철·광역급행철도·부산/대구/대전/광주 도시철도·대경선 등 route=train)의 정차점
      3) 시·도 경계(admin_level=4) 폴리곤 → 역의 지역(시·도) 라벨 판정
  - 좌표는 모두 OSM 역 노드(또는 역 폴리곤 중심) 실제 좌표를 그대로 쓴다.

대상: 운행 중인 전국 도시철도·광역전철역
  수도권 1~9호선·신분당·경의중앙·수인분당·공항철도·경춘·경강·GTX-A·신림·우이신설·김포골드·
  의정부경전철·용인에버라인·인천1·2호선·서해선·인천공항 자기부상철도
  + 부산 1~4호선·부산김해경전철·동해선 광역전철·양산선(2026-12-31 개통)
  + 대구 1~3호선·대경선 + 대전 1호선 + 광주 1호선
제외: 일반철도(KTX·무궁화 등) 역, 미개통 역(광주2호선·대전2호선·과천정보타운·왕숙·풍양 등),
      관광 모노레일(월미바다열차·울진 스카이레일), 인천공항 터미널 셔틀트레인, 차량기지 승강장

산출물 구조 (초슬림):
  {"updatedAt":"YYYY-MM-DD","count":N,"source":"...","stations":[["수유",37.638,127.0257,"서울"], ...]}
  - station = [역명, 위도, 경도, 지역(시·도 약칭)]
  - 역명: 괄호 부역명(예: 양재(서초구청))과 끝의 '역' 접미사를 정리 → 표시는 "${name}역 ${dist}m"
  - 같은 이름의 환승역 승강장이 150m 이상 떨어져 있으면 항목을 따로 유지(배지 거리 정확도),
    150m 이내면 가장 대표적인 노드 1개로 합친다.

사용법:
  python3 build_stations.py                      # 캐시 사용(없으면 내려받음) 후 data/stations.json 갱신
  python3 build_stations.py --refresh            # 캐시 무시하고 Overpass에서 다시 받음
  python3 build_stations.py --cache-dir DIR      # 캐시 폴더 지정 (기본: ~/.cache/villa-deals-stations)
  python3 build_stations.py --dry-run            # 파일 쓰지 않고 검증/요약만
  python3 build_stations.py --check              # 기존 data/stations.json 만 검증
"""
import argparse
import json
import math
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_PATH = os.path.normpath(os.path.join(HERE, "..", "data", "stations.json"))
DEFAULT_CACHE = os.path.expanduser("~/.cache/villa-deals-stations")  # 저장소 밖 캐시(커밋하지 않음)

KST = timezone(timedelta(hours=9))
UA = "villa-deals-stations-builder/1.0"
ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

AREA_KR = 'area["ISO3166-1"="KR"][admin_level=2]->.kr;'
Q_STATIONS = """[out:json][timeout:300];
%s
(
  nwr["railway"="station"](area.kr);
  nwr["railway"="halt"](area.kr);
  nwr["public_transport"="station"]["subway"="yes"](area.kr);
  nwr["public_transport"="station"]["station"="subway"](area.kr);
);
out center tags;
""" % AREA_KR

Q_ROUTES_STOPS = """[out:json][timeout:300];
%s
(
  relation["route"~"^(subway|light_rail|monorail)$"](area.kr);
  relation["route"="train"]["network"~"수도권 전철|수도권 광역급행철도|부산 도시철도|대구 도시철도|대전 도시철도|광주 도시철도"](area.kr);
  relation["route"="train"]["operator"~"지티엑스|네오트랜스|서해철도|공항철도"](area.kr);
  relation["route"="train"]["ref"="대경"](area.kr);
)->.routes;
.routes out body;
node(r.routes)->.stops;
.stops out body;
""" % AREA_KR

Q_ADMIN4_LIST = """[out:json][timeout:120];
%s
relation["boundary"="administrative"]["admin_level"="4"](area.kr);
out tags;
""" % AREA_KR

Q_ADMIN4_GEOM = '[out:json][timeout:240];relation(%d);out geom;'

# 제외: 아직 개통하지 않았거나(2027-01-02 기준) 도시철도가 아닌 것
BAD_ROUTE_KEYWORDS = [
    "광주 도시철도 2호선",      # 공사 중(2028년 개통 예정)
    "인천국제공항 셔틀트레인",   # 공항 터미널 내부 셔틀
    "차량기지임시승강장",         # 의정부경전철 차량기지 임시 승강장
    "월미바다열차",              # 인천 관광 모노레일
]
BAD_OPERATORS = ["스카이레일", "인천공항시설관리"]  # 울진 스카이레일(관광) · 공항 셔틀트레인
BAD_STATION_NAMES = {
    "과천정보타운",  # 4호선 신설역, 2027년 하반기 개통 예정
    "왕숙", "풍양", "948", "949",  # 남양주 신설역(미개통)
    "차량기지임시승강장", "안평기지",
    "제1터미널", "제2터미널", "탑승동",  # 인천공항 셔틀트레인
}
# OSM 정차점 이름과 역 노드 이름이 다른 경우(오타 등)
STOP_NAME_ALIAS = {"영신대": "영산대"}
# OSM에서 노선 relation에 정차점이 빠지고 역 노드도 station=train(네트워크 태그 없음)으로만
# 태깅돼 자동 판별을 못하는 운행 중 광역전철역 (수동 보완)
EXTRA_INCLUDE_NAMES = {
    "부산원동",  # 동해선 광역전철 (2021 개통, OSM 노드 7461024100)
}

# 시·도 약칭 (2026.7 행정개편명 포함)
SHORT_REGION = {
    "서울특별시": "서울",
    "부산광역시": "부산",
    "대구광역시": "대구",
    "인천광역시": "인천",
    "전남광주통합특별시": "광주",  # 도시철도는 광주 1호선만 존재(전남 지역에 도시철도 없음)
    "대전광역시": "대전",
    "울산광역시": "울산",
    "세종특별자치시": "세종",
    "경기도": "경기",
    "강원특별자치도": "강원",
    "충청북도": "충북",
    "충청남도": "충남",
    "전북특별자치도": "전북",
    "전라남도": "전남",
    "경상북도": "경북",
    "경상남도": "경남",
    "제주특별자치도": "제주",
}
REGION_ORDER = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종",
                "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"]

MERGE_RADIUS_M = 150.0  # 같은 역명 승강장이 이보다 가까우면 1개로 합침

# 교차검증용 기준역 좌표 (한국어·영어 위키백과 문서 좌표, 2027-01-02 조회)
# (역명, 위도, 경도, 허용 오차 m, 출처)
#  허용 오차: 승강장 대표 노드와 위키 좌표(역사·출입구 기준) 사이의 정상 오차를 감안한 값
REFERENCE = [
    ("서울", 37.554722, 126.970833, 150, "ko.wikipedia 서울역"),
    ("서울", 37.55319, 126.9726, 150, "en.wikipedia Seoul Station"),
    ("왕십리", 37.561194, 127.037444, 150, "ko.wikipedia 왕십리역"),
    ("수유", 37.63806, 127.02574, 100, "en.wikipedia Suyu station"),
    ("강남", 37.497928, 127.027583, 100, "en.wikipedia Gangnam station"),
    ("서면", 35.157714, 129.059165, 100, "ko.wikipedia 서면역"),
    ("동대구", 35.879722, 128.629217, 150, "en.wikipedia Dongdaegu station"),
    ("대전", 36.331894, 127.434522, 150, "ko.wikipedia 대전역"),
    ("부산", 35.115229, 129.039702, 150, "ko.wikipedia 부산역 (도시철도)"),
    ("수원", 37.266111, 126.999722, 150, "en.wikipedia Suwon station"),
    ("청량리", 37.580861, 127.048389, 150, "ko.wikipedia 청량리역"),
    ("김포공항", 37.5625, 126.800833, 150, "ko/en.wikipedia 김포공항역"),
    ("홍대입구", 37.556667, 126.923611, 150, "ko/en.wikipedia 홍대입구역"),
    ("사당", 37.4765, 126.981611, 150, "en.wikipedia Sadang station"),
    ("신림", 37.484167, 126.929722, 100, "en.wikipedia Sillim station"),
]


# ────────────────────────────── 유틸 ──────────────────────────────
def hav_m(lat1, lon1, lat2, lon2):
    """두 위경도 사이 거리(m)."""
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    x = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(x)))


def clean_name(name):
    """역명 정리: 괄호 부역명 제거, 끝의 '역' 접미사 제거."""
    n = (name or "").strip()
    n = re.sub(r"\s*\([^)]*\)\s*$", "", n).strip()
    if len(n) > 1 and n.endswith("역"):
        n = n[:-1]
    return n


def norm_key(name):
    return clean_name(name).replace(" ", "")


# ────────────────────────────── 수집 ──────────────────────────────
def _http_post(query, timeout=400):
    data = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last = None
    for ep in ENDPOINTS:
        for attempt in range(3):
            try:
                req = urllib.request.Request(ep, data=data, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=timeout) as r:
                    return json.loads(r.read().decode("utf-8"))
            except Exception as ex:  # noqa: BLE001
                last = ex
                time.sleep(2 + attempt * 3)
    raise RuntimeError("Overpass 요청 실패: %s" % last)


def fetch_cached(cache_dir, fname, query, refresh=False):
    path = os.path.join(cache_dir, fname)
    if not refresh and os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    obj = _http_post(query)
    os.makedirs(cache_dir, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)
    time.sleep(1.2)  # Overpass 예의
    return obj


def fetch_all(cache_dir, refresh=False):
    st = fetch_cached(cache_dir, "stations.json", Q_STATIONS, refresh)["elements"]
    rs = fetch_cached(cache_dir, "routes_stops.json", Q_ROUTES_STOPS, refresh)["elements"]
    rels = [e for e in rs if e["type"] == "relation"]
    stops = {e["id"]: e for e in rs if e["type"] == "node"}
    alist = fetch_cached(cache_dir, "admin4_list.json", Q_ADMIN4_LIST, refresh)["elements"]
    admin = []
    for e in alist:
        g = fetch_cached(cache_dir, "admin4_%d.json" % e["id"], Q_ADMIN4_GEOM % e["id"], refresh)
        admin.extend(g["elements"])
    return st, rels, stops, admin


# ────────────────────────────── 처리 ──────────────────────────────
def build_regions(admin):
    polys = []
    for e in admin:
        rr = SHORT_REGION.get(e["tags"].get("name"))
        if not rr:
            continue
        segs = []
        for m in e.get("members", []):
            geo = m.get("geometry") or []
            for a, b in zip(geo, geo[1:]):
                segs.append((a["lat"], a["lon"], b["lat"], b["lon"]))
        polys.append((rr, segs))

    def region_of(lat, lon):
        for rr, segs in polys:
            inside = False
            for y1, x1, y2, x2 in segs:
                if (y1 > lat) != (y2 > lat):
                    xi = x1 + (lat - y1) * (x2 - x1) / (y2 - y1)
                    if xi > lon:
                        inside = not inside
            if inside:
                return rr
        return None

    return region_of


def collect_candidates(station_elems, rels, stops):
    """역 후보(OSM 노드/폴리곤)와 노선 매칭 정보."""
    stations = {}
    for e in station_elems:
        lat, lon = e.get("lat"), e.get("lon")
        if lat is None:
            c = e.get("center") or {}
            lat, lon = c.get("lat"), c.get("lon")
        if lat is None or lon is None:
            continue
        t = e.get("tags", {})
        nm = t.get("name") or t.get("name:ko")
        if not nm:
            continue
        stations[(e["type"], e["id"])] = {
            "key": (e["type"], e["id"]), "lat": lat, "lon": lon, "name": nm, "tags": t,
        }

    byname = defaultdict(list)
    for s in stations.values():
        byname[norm_key(s["name"])].append(s)

    def match_stop(e):
        t = e.get("tags", {})
        nm = t.get("name") or t.get("name:ko") or ""
        k = norm_key(nm)
        k = STOP_NAME_ALIAS.get(k, k)
        cands = byname.get(k)
        if not cands:
            return None
        return sorted(cands, key=lambda s: hav_m(e["lat"], e["lon"], s["lat"], s["lon"]))[0]

    routes_of = defaultdict(set)       # station key → {노선명}
    route_stations = defaultdict(set)  # 노선명 → {station key}
    for r in rels:
        rname = r.get("tags", {}).get("name", "")
        if any(b in rname for b in BAD_ROUTE_KEYWORDS):
            continue
        line = rname.split(":")[0].strip() or ("route %s" % r.get("id"))
        for m in r.get("members", []):
            if m["type"] != "node" or m["role"] not in ("stop", "stop_entry_only", "stop_exit_only", ""):
                continue
            e = stops.get(m["ref"])
            if not e:
                continue
            if (e.get("tags", {}).get("name") or "") == "차량기지임시승강장":
                continue
            s = match_stop(e)
            if s:
                routes_of[s["key"]].add(line)
                route_stations[line].add(s["key"])

    def tag_ok(s):
        t = s["tags"]
        st_t = t.get("station")
        net = t.get("network") or ""
        op = t.get("operator") or ""
        if any(x in op for x in BAD_OPERATORS):
            return False
        if st_t in ("subway", "light_rail", "monorail", "train;subway", "subway;train"):
            return True
        if st_t == "train" and any(k in net for k in ("수도권", "광역급행", "도시철도", "대구권", "부산")):
            return True
        if st_t == "train" and any(k in op for k in ("공항철도", "서해철도", "지티엑스", "네오트랜스")):
            return True
        if st_t is None and ("수도권" in net or "도시철도" in net):
            return True
        if clean_name(s["name"]) in EXTRA_INCLUDE_NAMES:
            return True
        return False

    cand = set(routes_of) | {k for k, s in stations.items() if tag_ok(s)}
    cand = {k for k in cand
            if clean_name(stations[k]["name"]) not in BAD_STATION_NAMES
            and stations[k]["name"] not in ("948", "949")}
    return stations, cand, routes_of, route_stations


def cluster_stations(stations, cand, routes_of):
    """같은 역명끼리 150m 이내면 대표 1개로 합치고, 150m 이상이면 따로 유지."""
    groups = defaultdict(list)
    for k in cand:
        groups[clean_name(stations[k]["name"])].append(stations[k])
    clusters = []
    for nm, members in groups.items():
        # 대표 후보: 노선 수가 많은 노드 우선, 같으면 id 작은 것
        members = sorted(members, key=lambda s: (-len(routes_of.get(s["key"], ())), s["key"][0] != "node", s["key"][1]))
        groups_out = []
        for s in members:
            for c in groups_out:
                if hav_m(s["lat"], s["lon"], c[0]["lat"], c[0]["lon"]) <= MERGE_RADIUS_M:
                    c.append(s)
                    break
            else:
                groups_out.append([s])
        for c in groups_out:
            clusters.append((nm, c))
    return clusters


def build_payload(clusters, region_of, updated_at):
    rows = []
    for nm, c in clusters:
        rep = c[0]
        reg = region_of(rep["lat"], rep["lon"])
        rows.append([nm, round(rep["lat"], 4), round(rep["lon"], 4), reg])
    rows.sort(key=lambda r: (REGION_ORDER.index(r[3]) if r[3] in REGION_ORDER else 99, r[0], r[1], r[2]))
    payload = {
        "updatedAt": updated_at,
        "count": len(rows),
        "source": "OpenStreetMap Overpass API (railway=station 역 노드 + 도시철도·광역전철 노선 정차점), © OpenStreetMap contributors, ODbL",
        "stations": rows,
    }
    return payload


def dump_json(payload):
    """한 줄에 역 1개씩 쓰는 초슬림 JSON."""
    head = {k: payload[k] for k in ("updatedAt", "count", "source")}
    lines = ["{"]
    for k, v in head.items():
        lines.append("%s:%s," % (json.dumps(k, ensure_ascii=False), json.dumps(v, ensure_ascii=False)))
    lines.append('"stations":[')
    st = payload["stations"]
    for i, r in enumerate(st):
        lines.append(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + ("," if i < len(st) - 1 else ""))
    lines.append("]}")
    return "\n".join(lines) + "\n"


# ────────────────────────────── 검증 ──────────────────────────────
def validate(payload, verbose=True):
    errs = []
    rows = payload["stations"]
    if payload.get("count") != len(rows):
        errs.append("count(%s) != len(stations)(%d)" % (payload.get("count"), len(rows)))
    seen = set()
    for r in rows:
        if not (isinstance(r, list) and len(r) == 4):
            errs.append("bad row %r" % (r,))
            continue
        nm, lat, lon, reg = r
        if not nm or nm.endswith("역") or "(" in nm:
            errs.append("bad name %r" % (r,))
        if not (33.0 < lat < 39.0 and 124.0 < lon < 132.0):
            errs.append("bad coord %r" % (r,))
        if reg not in REGION_ORDER:
            errs.append("bad region %r" % (r,))
        key = (nm, lat, lon)
        if key in seen:
            errs.append("duplicate %r" % (r,))
        seen.add(key)
    if len(rows) < 900:
        errs.append("too few stations: %d" % len(rows))

    # 기준역 교차검증: 같은 이름 항목 중 가장 가까운 것과의 거리
    byname = defaultdict(list)
    for nm, lat, lon, reg in rows:
        byname[nm].append((lat, lon))
    ref_rows = []
    for nm, rlat, rlon, tol, src in REFERENCE:
        cands = byname.get(nm, [])
        if not cands:
            errs.append("reference station missing: %s" % nm)
            continue
        d = min(hav_m(rlat, rlon, la, lo) for la, lo in cands)
        ref_rows.append((nm, rlat, rlon, d, len(cands), src, tol))
        if d > tol:
            errs.append("reference mismatch: %s %.0fm > %.0fm" % (nm, d, tol))
    if verbose:
        print("기준역 좌표 교차검증 (위키백과 기준 좌표 ↔ 가장 가까운 항목):")
        for nm, rlat, rlon, d, n, src, tol in ref_rows:
            print("  %-5s ref(%9.5f,%10.5f)  최근접 %5.0fm (허용 %3.0fm, 동명 %d개)  [%s]" % (nm, rlat, rlon, d, tol, n, src))
    return errs, ref_rows


def region_summary(payload):
    from collections import Counter
    c = Counter(r[3] for r in payload["stations"])
    return [(r, c[r]) for r in REGION_ORDER if c[r]]


# ────────────────────────────── main ──────────────────────────────
def main():
    ap = argparse.ArgumentParser(description="전국 전철역 좌표 stations.json 빌더 (OSM Overpass)")
    ap.add_argument("--cache-dir", default=DEFAULT_CACHE)
    ap.add_argument("--refresh", action="store_true", help="캐시 무시하고 Overpass에서 다시 받기")
    ap.add_argument("--dry-run", action="store_true", help="파일 쓰지 않고 요약만")
    ap.add_argument("--check", action="store_true", help="기존 data/stations.json 만 검증")
    ap.add_argument("--date", default=None, help="updatedAt 강제 지정(YYYY-MM-DD)")
    args = ap.parse_args()

    if args.check:
        with open(OUT_PATH, encoding="utf-8") as f:
            payload = json.load(f)
    else:
        st, rels, stops, admin = fetch_all(args.cache_dir, args.refresh)
        region_of = build_regions(admin)
        stations, cand, routes_of, route_stations = collect_candidates(st, rels, stops)
        clusters = cluster_stations(stations, cand, routes_of)
        today = args.date or datetime.now(KST).strftime("%Y-%m-%d")
        payload = build_payload(clusters, region_of, today)
        print("후보 역 노드 %d → 병합 후 항목 %d (노선 %d개)"
              % (len(cand), len(payload["stations"]), len(route_stations)))
        if not args.dry_run:
            text = dump_json(payload)
            with open(OUT_PATH, "w", encoding="utf-8") as f:
                f.write(text)

    errs, _ = validate(payload)
    raw = dump_json(payload).encode("utf-8")
    print("지역별:", ", ".join("%s %d" % (r, n) for r, n in region_summary(payload)))
    print("파일: %s  크기: %.1f KB (%d bytes)" % (OUT_PATH, len(raw) / 1024.0, len(raw)))
    if errs:
        print("검증 실패:")
        for e in errs[:40]:
            print("  -", e)
        return 1
    print("검증 OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
