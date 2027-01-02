#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""서울시 도시계획 정비사업(재개발·재건축·신통기획·모아타운 등) 구역 경계 → villa-deals/data/redev_zones.json 빌더.

원천(공식·공개 데이터, 임의 좌표 없음):
  - 서울 열린데이터광장 OA-22712 「서울시 도시계획사업 현황(서울플랜+) 공간정보」
      https://data.seoul.go.kr/dataList/OA-22712/F/1/datasetView.do
      · 이용허락범위 제한 없음(서울특별시) · 반기 갱신 · 2026-09-10 공개본(…_202609.zip)
      · zip 안: `…/shp파일/UPIS_C_UQ120.shp` (EPSG:5174, CP949 DBF)
                 `서울플랜+코드정의표(대민용).xlsx` (사업유형·추진단계 코드 해설)
  - 좌표는 위 공식 SHP의 구역 폴리곤을 그대로 쓴다. 구역 중심·반경은 폴리곤에서 계산한다.
  - 스크립트가 원본 zip을 내려받아 캐시(~/.cache/villa-deals-redev)하고, 그 안의 코드정의표로
    사업유형(SCLAS_CL)·추진단계(PROPEL_CD) 한글명을 읽는다(하드코딩 최소화).

가공 규칙:
  1) 대상 사업유형(SCLAS_CL)만 포함 — 재개발·재건축·신통기획·모아타운·소규모정비·
     재정비촉진구역·역세권(공공)·도심공공주택복합.  (아래 KIND_BY_SUB / KIND_ORDER 참고)
     제외: 미리내집(이미 공급 완료된 임대단지), 재정비촉진지구(지구 단위 광역; 구역 단위로 대체),
           존치정비·존치관리구역(존치 대상), 공공주택지구조성사업(신규 택지), 기타사업
           (도시개발·리모델링·시장정비·도시재생활성화·사전협상).
  2) 같은 구역이 두 사업유형으로 중복 등재된 경우(예: 신통기획 + 재개발/재건축, 재정비촉진구역 + 재개발)
     경계 IoU ≥ 0.80 이면 하나로 합치고 우선순위(구체적 정비사업 > 신통기획) 항목만 남긴다.
     모아타운 안의 개별 가로주택정비사업처럼 경계가 실제로 다른 경우는 둘 다 남긴다.
  3) 폴리곤 단순화: 원본 좌표계(EPSG:5174)에서 Douglas–Peucker(허용오차 기본 10m) 후 WGS84로 변환,
     위도·경도 5자리(≈1.1m)로 반올림. 링의 닫힘점(첫점=끝점)은 저장하지 않는다.
     polygon = [[[lat,lng], …], …] — 여러 ring의 배열(외곽 + 내부 hole, 멀티폴리곤은 외곽이 여러 개).
     점 포함 판정은 짝수-홀수(even-odd) 규칙: 모든 ring과의 교차 횟수 합이 홀수면 내부.
  4) zones는 우선순위(재개발 → 재건축 → 신통기획 → 모아타운 → 도심공공 → 정비구역) 순으로 정렬.
     점이 여러 구역에 겹치면(예: 모아타운 + 가로주택) 배열에서 먼저 나오는 항목이 대표.

산출물 구조 (초슬림 JSON, 한 줄에 구역 1개):
  {"updatedAt":"YYYY-MM-DD","dataDate":"YYYY-MM-DD","count":N,"region":"서울","crs":"…",
   "source":"…","license":"…","simplifyM":10,"fields":"…","kinds":[…],
   "zones":[
     {"name":"정릉2","kind":"신통기획","stage":"대상지선정(추진중)","sub":"신속통합기획",
      "region":"서울","gu":"성북구","area":22331,"lat":37.61177,"lng":127.00689,"r":100,
      "polygon":[[[37.6123,127.0061], …]]},
     …
   ]}

사용법:
  python3 build_redev_zones.py                      # 캐시 사용(없으면 내려받음) 후 data/redev_zones.json 갱신
  python3 build_redev_zones.py --refresh            # 원본 다시 내려받기
  python3 build_redev_zones.py --zip PATH           # 내려받은 zip 지정
  python3 build_redev_zones.py --cache-dir DIR      # 캐시 폴더 지정 (기본 ~/.cache/villa-deals-redev)
  python3 build_redev_zones.py --tolerance 10       # 단순화 허용오차(m)
  python3 build_redev_zones.py --dry-run            # 파일 쓰지 않고 요약만
  python3 build_redev_zones.py --check              # 기존 data/redev_zones.json만 검증
  python3 build_redev_zones.py --check --wms-cross  # + 서울도시공간포털 ArcGIS WMS 중심과 교차검증(네트워크)

필요 패키지: pyshp, pyproj, shapely, openpyxl (예: pip install pyshp pyproj shapely openpyxl)

전국 병합(서울 2,079 + 국토교통부 VWorld 비서울 1,480 = 3,559구역): 이 스크립트는 서울 2,079구역 원천만 만든다.
서울 파일을 갱신한 뒤에는 `python3 tools/merge_redev_national.py` 로 VWorld 비서울 스테이징을 이어 붙인다
(data/redev_zones.json 헤더에 sources·totalCount·seoulCount·nationalVworldCount·vworldDataDate 기록).
"""
import argparse
import collections
import io
import json
import math
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_PATH = os.path.normpath(os.path.join(HERE, "..", "data", "redev_zones.json"))
DEFAULT_CACHE = os.path.expanduser("~/.cache/villa-deals-redev")

KST = timezone(timedelta(hours=9))
UA = "villa-deals-redev-zones-builder/1.0"

DATASET_ID = "OA-22712"
DATASET_PAGE = "https://data.seoul.go.kr/dataList/%s/F/1/datasetView.do" % DATASET_ID
DOWNLOAD_URL = "https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?&useCache=false"
FALLBACK_SEQ = "5"  # 2026-09-10 공개본(…_202609.zip) 다운로드 번호 — 페이지 파싱 실패 시에만 사용

# ── 사업유형(SCLAS_CL) → kind ────────────────────────────────────────────
# kind: brief에서 정한 6개 값
KIND_BY_SUB = {
    "BZ101": "신통기획",   # 신속통합기획
    "BZ102": "재개발",     # 재개발(도시정비형)
    "BZ103": "재개발",     # 재개발(주택정비형)
    "BZ104": "재건축",     # 재건축(단독)
    "BZ105": "재건축",     # 재건축(공동)
    "BZ107": "정비구역",   # 주거환경개선(관리형)
    "BZ108": "정비구역",   # 주거환경개선(정비형)
    "BZ201": "모아타운",   # 모아타운
    "BZ202": "정비구역",   # 가로주택정비사업
    "BZ203": "정비구역",   # 자율주택정비사업
    "BZ204": "재건축",     # 소규모재건축사업
    "BZ205": "재개발",     # 소규모재개발사업
    "BZ301": "도심공공",   # 장기전세주택
    "BZ302": "도심공공",   # 역세권 활성화
    "BZ303": "도심공공",   # 청년안심주택
    "BZ304": "도심공공",   # 어르신안심주택
    "BZ305": "도심공공",   # 신혼부부안심주택
    "BZ402": "정비구역",   # 재정비촉진구역
    "BZ502": "도심공공",   # 도심 공공주택 복합사업
}

# 제외(문서화용): BZ306 미리내집, BZ401 재정비촉진지구, BZ403 존치정비구역, BZ404 존치관리구역,
#                   BZ501 공공주택지구조성사업, BZ601 도시개발사업, BZ602 리모델링활성화구역,
#                   BZ603 시장정비사업, BZ604 도시재생활성화지역, BZ606 사전협상제

KIND_ORDER = ["재개발", "재건축", "신통기획", "모아타운", "도심공공", "정비구역"]

# 같은 경계가 두 유형으로 중복 등재됐을 때 남길 우선순위(앞일수록 우선)
SUB_PRIORITY = [
    "BZ103", "BZ102", "BZ105", "BZ104", "BZ205", "BZ204", "BZ202", "BZ203", "BZ201",
    "BZ107", "BZ108", "BZ402", "BZ301", "BZ302", "BZ303", "BZ304", "BZ305", "BZ502", "BZ101",
]
SUB_PRIO_IDX = {s: i for i, s in enumerate(SUB_PRIORITY)}

# 코드정의표에 없는 소분류 보완(서울도시공간포털 WMS 레이어 이름 기준)
EXTRA_SUB_NAMES = {"BZ304": "어르신안심주택", "BZ305": "신혼부부안심주택"}

# 서울 25개 자치구 (SIGNGU_SE 5자리)
GU_BY_CODE = {
    "11110": "종로구", "11140": "중구", "11170": "용산구", "11200": "성동구", "11215": "광진구",
    "11230": "동대문구", "11260": "중랑구", "11290": "성북구", "11305": "강북구", "11320": "도봉구",
    "11350": "노원구", "11380": "은평구", "11410": "서대문구", "11440": "마포구", "11470": "양천구",
    "11500": "강서구", "11530": "구로구", "11545": "금천구", "11560": "영등포구", "11590": "동작구",
    "11620": "관악구", "11650": "서초구", "11680": "강남구", "11710": "송파구", "11740": "강동구",
}

IOU_DEDUPE = 0.70          # 이 이상 겹치면 같은 구역의 중복 등재로 보고 하나만 남김(모아타운↔가로주택 최대 0.47)
DEFAULT_TOLERANCE_M = 10.0  # 폴리곤 단순화 허용오차(m, 원본 좌표계)
MIN_RADIUS_M = 30

# 교차검증 기준(독립 출처에서 확인한 위치·좌표 — check 단계에서 중심과의 거리 확인)
# (구역명(부분일치), 위도, 경도, 허용거리 m, 출처 메모)
REFERENCE = [
    ("은마아파트", 37.49575, 127.06698, 300, "OSM 은마아파트(대치동) 37.49575,127.06698 — 폴리곤 경계 7m 밖(단지 내)"),
    ("목동4단지", 37.53206, 126.87450, 400, "OSM 목동4단지 아파트 37.53206,126.87450 — 폴리곤 내부"),
    ("정릉2", 37.61177, 127.00689, 120, "성북구 고시 정릉동 710-81 일대·구역면적 24,137㎡(명칭·면적 일치), WMS 중심과 0m"),
    ("미아9-2", 37.61951, 127.03123, 120, "강북구 고시 미아동 137-72 일대·구역면적 102,371.6㎡(면적 일치), WMS 0m"),
    ("천호3-1", 37.54317, 127.13319, 100, "서울도시공간포털 ArcGIS WMS 중심 37.54316,127.13316 — 3m"),
    ("청파3", 37.54720, 126.96687, 100, "서울도시공간포털 ArcGIS WMS 중심 37.54726,126.96680 — 10m"),
]

# WMS 교차검증: 서울도시공간포털(서울플랜+) ArcGIS REST (공식·공개, WGS84 반환)
WMS_BASE = "https://urban.seoul.go.kr/arcgis/rest/services/UPIS/20200526_WMS/MapServer"
SUB_TO_WMS_LAYER = {
    "BZ101": 94, "BZ102": 95, "BZ103": 96, "BZ104": 97, "BZ105": 98,
    "BZ107": 99, "BZ108": 100, "BZ201": 101, "BZ202": 102, "BZ203": 103,
    "BZ204": 104, "BZ205": 105, "BZ301": 106, "BZ302": 107, "BZ303": 108,
    "BZ304": 109, "BZ305": 110, "BZ402": 113, "BZ502": 117,
}
# 세부유형 한글명 → WMS 레이어(서울도시공간포털 20200526_WMS 레이어 트리의 이름 그대로)
SUBNAME_TO_WMS_LAYER = {
    "신속통합기획": 94, "재개발(도시정비형)": 95, "재개발(주택정비형)": 96,
    "재건축(단독)": 97, "재건축(공동)": 98, "주거환경개선(관리형)": 99,
    "주거환경개선(정비형)": 100, "모아타운": 101, "가로주택정비사업": 102,
    "자율주택정비사업": 103, "소규모재건축사업": 104, "소규모재개발사업": 105,
    "장기전세주택": 106, "역세권 활성화": 107, "청년안심주택": 108,
    "어르신안심주택": 109, "신혼부부안심주택": 110, "재정비촉진구역": 113,
    "도심 공공주택 복합사업": 117,
}


# ────────────────────────────── 유틸 ──────────────────────────────
def hav_m(lat1, lon1, lat2, lon2):
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    x = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(x)))


def http_get(url, timeout=60, binary=False):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read()
    return body if binary else body.decode("utf-8", "replace")


def http_post(url, fields, timeout=180):
    data = urllib.parse.urlencode(fields).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={
        "User-Agent": UA,
        "Referer": DATASET_PAGE,
    })
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


# ────────────────────────────── 원본 수집 ──────────────────────────────
def parse_dataset_page(html):
    """데이터셋 페이지에서 가장 최신 zip의 (다운로드 seq, 파일명, 공개일)을 뽑는다."""
    seq = None
    fname = None
    date = ""
    m = re.search(r'title="([^"]+\.zip)"[^>]*onclick="javascript:downloadFile\(\'?(\d+)\'?\)', html)
    if not m:
        m = re.search(r'onclick="javascript:downloadFile\(\'?(\d+)\'?\)"[^>]*title="([^"]+\.zip)"', html)
        if m:
            seq, fname = m.group(1), m.group(2)
    else:
        fname, seq = m.group(1), m.group(2)
    if seq:
        tail = html[m.end():m.end() + 800]
        dm = re.search(r"(\d{4})\.(\d{2})\.(\d{2})\.", tail)
        if dm:
            date = "%s-%s-%s" % (dm.group(1), dm.group(2), dm.group(3))
    return seq, fname, date


def fetch_source_zip(cache_dir, refresh=False, zip_path=None):
    """원본 zip 경로와 파일명·공개일을 돌려준다. 캐시 우선."""
    if zip_path:
        return zip_path, os.path.basename(zip_path), ""
    os.makedirs(cache_dir, exist_ok=True)
    meta_path = os.path.join(cache_dir, "source.json")
    cached_zip = os.path.join(cache_dir, "%s.zip" % DATASET_ID)
    meta = {}
    if os.path.exists(meta_path):
        try:
            with open(meta_path, encoding="utf-8") as f:
                meta = json.load(f)
        except Exception:  # noqa: BLE001
            meta = {}

    if not refresh and os.path.exists(cached_zip) and meta.get("zip"):
        return cached_zip, meta.get("filename", ""), meta.get("date", "")
    if not refresh and os.path.exists(cached_zip) and not meta.get("zip"):
        return cached_zip, "", ""

    seq, fname, date = FALLBACK_SEQ, "", ""
    try:
        html = http_get(DATASET_PAGE, timeout=60)
        seq2, fname2, date2 = parse_dataset_page(html)
        if seq2:
            seq, fname, date = seq2, fname2 or "", date2 or ""
    except Exception as ex:  # noqa: BLE001
        print("[warn] 데이터셋 페이지 파싱 실패(%s) — 기본 seq=%s 사용" % (ex, FALLBACK_SEQ), file=sys.stderr)

    print("[수집] 서울 열린데이터광장 %s zip 내려받기 (seq=%s %s)" % (DATASET_ID, seq, fname or ""))
    body = http_post(DOWNLOAD_URL, {
        "infId": DATASET_ID, "seq": seq, "seqNo": "", "infSeq": 1,
    })
    if not body[:2] == b"PK":
        raise RuntimeError("내려받은 파일이 zip이 아닙니다(%d bytes)" % len(body))
    tmp = cached_zip + ".part"
    with open(tmp, "wb") as f:
        f.write(body)
    os.replace(tmp, cached_zip)
    meta = {"zip": cached_zip, "seq": seq, "filename": fname, "date": date,
            "fetchedAt": datetime.now(KST).strftime("%Y-%m-%d %H:%M:%S")}
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False)
    return cached_zip, fname, date


def extract_source(zip_path, work_dir):
    """zip 안의 SHP·코드정의표를 work_dir(캐시)에 푼다."""
    os.makedirs(work_dir, exist_ok=True)
    shp = None
    xlsx = None
    with zipfile.ZipFile(zip_path) as z:
        names = z.namelist()
        for n in names:
            if n.lower().endswith("upis_c_uq120.shp"):
                # 같은 폴더의 .shx/.dbf/.prj도 함께 추출
                folder = os.path.dirname(n)
                for m in names:
                    if os.path.dirname(m) == folder and os.path.splitext(m)[0].lower() == os.path.splitext(n)[0].lower():
                        z.extract(m, work_dir)
                shp = os.path.join(work_dir, n)
            if "코드정의표" in n and n.lower().endswith(".xlsx"):
                xlsx = z.extract(n, work_dir)
    if not shp or not os.path.exists(shp):
        raise RuntimeError("zip 안에서 UPIS_C_UQ120.shp 를 찾지 못했습니다.")
    return shp, xlsx


# ────────────────────────────── 코드정의표 ──────────────────────────────
def read_code_tables(xlsx_path):
    import openpyxl  # 없으면 친절한 오류
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    sub_name = {}
    for row in wb.worksheets[0].iter_rows(values_only=True):
        v = [c for c in row if c not in (None, "")]
        if len(v) >= 2 and isinstance(v[-1], str) and re.fullmatch(r"BZ\d{3}", v[-1].strip()):
            sub_name[v[-1].strip()] = str(v[-2]).strip()
    stage_name = {}
    for row in wb.worksheets[1].iter_rows(values_only=True):
        v = [c for c in row if c not in (None, "")]
        if not v:
            continue
        for c in v:
            if isinstance(c, str) and re.fullmatch(r"PP\d{4}", c.strip()):
                stage_name[c.strip()] = str(v[-1]).strip()
                break
    for k, v in EXTRA_SUB_NAMES.items():
        sub_name.setdefault(k, v)
    return sub_name, stage_name


# ────────────────────────────── 구축 ──────────────────────────────
def build_zones(shp_path, sub_name, stage_name, tolerance=DEFAULT_TOLERANCE_M):
    import shapefile
    from pyproj import Transformer
    from shapely.geometry import shape
    from shapely.strtree import STRtree

    r = shapefile.Reader(shp_path, encoding="cp949")
    fields = [f[0] for f in r.fields[1:]]
    recs = [dict(zip(fields, row)) for row in r.records()]
    tr = Transformer.from_crs("EPSG:5174", "EPSG:4326", always_xy=True)
    tr_inv = Transformer.from_crs("EPSG:4326", "EPSG:5174", always_xy=True)

    # 1) 대상 사업유형만
    idx = [i for i, x in enumerate(recs) if (x.get("SCLAS_CL") or "").strip() in KIND_BY_SUB]
    dropped_sub = collections.Counter(
        (x.get("SCLAS_CL") or "").strip() for i, x in enumerate(recs)
        if (x.get("SCLAS_CL") or "").strip() not in KIND_BY_SUB
    )
    geoms = {i: shape(r.shape(i).__geo_interface__) for i in idx}

    # 2) 같은 경계 중복 제거(IoU ≥ 0.80): 우선순위 높은 사업유형만 남김
    tree = STRtree([geoms[i] for i in idx])
    parent = {i: i for i in idx}

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for pos, i in enumerate(idx):
        gi = geoms[i]
        for q in tree.query(gi):
            j = idx[q]
            if j <= i:
                continue
            gj = geoms[j]
            if not gi.intersects(gj):
                continue
            try:
                inter = gi.intersection(gj).area
                if inter <= 0:
                    continue
                iou = inter / gi.union(gj).area
            except Exception:  # noqa: BLE001
                continue
            if iou >= IOU_DEDUPE:
                ra, rb = find(i), find(j)
                if ra != rb:
                    parent[rb] = ra

    clusters = collections.defaultdict(list)
    for i in idx:
        clusters[find(i)].append(i)

    def rep_key(i):
        x = recs[i]
        return (SUB_PRIO_IDX.get((x.get("SCLAS_CL") or "").strip(), 99), i)

    reps = sorted(min(v, key=rep_key) for v in clusters.values())
    deduped = len(idx) - len(reps)

    def ring_coords(ring):
        cs = list(ring.coords)
        if len(cs) > 1 and cs[0] == cs[-1]:
            cs = cs[:-1]
        return cs

    def to_wgs(pts, digits=5):
        out = []
        for px, py in pts:
            lon, lat = tr.transform(px, py)
            if digits is None:
                out.append([lat, lon])
            else:
                out.append([round(lat, digits), round(lon, digits)])
        return out

    def make_ring(pts):
        """WGS84 링을 만든다. 5자리 반올림에서 자기교차·붕괴가 생기면 6자리→전체 정밀도 순으로 재시도."""
        from shapely.geometry import Polygon
        last = None
        for digits in (5, 6, None):
            w = to_wgs(pts, digits)
            # 연속 중복점·닫힘점 제거
            w2 = []
            for pt in w:
                if not w2 or pt != w2[-1]:
                    w2.append(pt)
            if len(w2) > 1 and w2[0] == w2[-1]:
                w2.pop()
            if len(w2) < 3:
                continue
            try:
                poly = Polygon(w2)
                if poly.area <= 0:
                    continue
                last = w2
                if digits is None or poly.is_valid:
                    return w2
            except Exception:  # noqa: BLE001
                continue
        # 5·6자리에서 무효였더라도 마지막(전체 정밀도) 결과가 있으면 사용
        return last

    zones = []
    empty_stage = 0
    for i in reps:
        x = recs[i]
        g = geoms[i]
        sub = (x.get("SCLAS_CL") or "").strip()
        kind = KIND_BY_SUB[sub]
        name = re.sub(r"\s+", " ", str(x.get("DGM_NM") or "").strip())
        stage = stage_name.get((x.get("PROPEL_CD") or "").strip(), "")
        if not stage:
            empty_stage += 1
        gu = GU_BY_CODE.get(str(x.get("SIGNGU_SE") or "").strip(), str(x.get("SIGNGU_SE") or "").strip())

        # 중심: 원본(단순화 전) 폴리곤의 centroid
        c = g.centroid
        clon, clat = tr.transform(c.x, c.y)
        clat, clon = round(clat, 5), round(clon, 5)

        # 단순화(원본 좌표계에서 수행) → WGS84
        gs = g.simplify(tolerance, preserve_topology=True) if tolerance > 0 else g
        if gs.is_empty:
            gs = g
        parts = [gs] if gs.geom_type == "Polygon" else list(gs.geoms)
        def part_rings(poly):
            out = []
            ext = make_ring(ring_coords(poly.exterior))
            if ext is None:
                return out  # 외곽이 붕괴하면 그 파트의 hole도 버린다
            out.append(ext)
            for h in poly.interiors:
                w = make_ring(ring_coords(h))
                if w is not None:
                    out.append(w)
            return out

        rings_wgs = []
        for p in parts:
            rings_wgs.extend(part_rings(p))
        # 단순화로 모든 링이 사라진 경우 원본으로 대체
        if not rings_wgs:
            for p in ([g] if g.geom_type == "Polygon" else list(g.geoms)):
                rings_wgs.extend(part_rings(p))
        if not rings_wgs:
            continue

        # 반경: 중심에서 폴리곤 꼭짓점까지 최대 직선거리(10m 올림, 최소 30m)
        rmax = 0.0
        for ring in rings_wgs:
            for la, lo in ring:
                d = hav_m(clat, clon, la, lo)
                if d > rmax:
                    rmax = d
        radius = max(MIN_RADIUS_M, int(math.ceil(rmax / 10.0) * 10))

        area = int(round(float(x.get("SHAPE_AREA") or g.area)))

        zones.append({
            "name": name,
            "kind": kind,
            "stage": stage,
            "sub": sub_name.get(sub, sub),
            "region": "서울",
            "gu": gu,
            "area": area,
            "lat": clat,
            "lng": clon,
            "r": radius,
            "polygon": rings_wgs,
        })

    zones.sort(key=lambda z: (KIND_ORDER.index(z["kind"]) if z["kind"] in KIND_ORDER else 99, z["name"], z["lat"], z["lng"]))
    stats = {
        "sourceRows": len(recs),
        "selectedRows": len(idx),
        "deduped": deduped,
        "zones": len(zones),
        "emptyStage": empty_stage,
        "excludedBySub": dict(dropped_sub),
    }
    return zones, stats


def build_payload(zones, stats, updated_at, data_date, source_name, tolerance):
    kinds = [k for k in KIND_ORDER if any(z["kind"] == k for z in zones)]
    payload = {
        "updatedAt": updated_at,
        "dataDate": data_date,
        "count": len(zones),
        "region": "서울",
        "crs": "WGS84(EPSG:4326) — 좌표는 [위도(lat), 경도(lng)]",
        "source": source_name,
        "license": "이용허락범위 제한 없음 (서울특별시 공공데이터)",
        "simplifyM": tolerance,
        "fields": "name=구역명, kind=유형, stage=추진단계, sub=세부유형, region=시도, gu=자치구, area=면적㎡(폴리곤), lat/lng=중심, r=반경m, polygon=[[[lat,lng],…],…] (ring 배열, 짝수-홀수 판정)",
        "kinds": kinds,
        "zones": zones,
    }
    return payload


def dump_json(payload):
    """한 줄에 구역 1개씩 쓰는 초슬림 JSON(헤더는 키별 한 줄)."""
    lines = ["{"]
    for k, v in payload.items():
        if k == "zones":
            continue
        lines.append("%s:%s," % (json.dumps(k, ensure_ascii=False), json.dumps(v, ensure_ascii=False, separators=(",", ":"))))
    lines.append('"zones":[')
    zs = payload["zones"]
    for i, z in enumerate(zs):
        lines.append(json.dumps(z, ensure_ascii=False, separators=(",", ":")) + ("," if i < len(zs) - 1 else ""))
    lines.append("]}")
    return "\n".join(lines) + "\n"


# ────────────────────────────── 검증 ──────────────────────────────
def point_in_rings_evenodd(lat, lng, rings):
    """폴리곤(ring 목록, 짝수-홀수 규칙) 내부 여부 — 북마클릿과 같은 로직."""
    inside = False
    for ring in rings:
        n = len(ring)
        if n < 3:
            continue
        j = n - 1
        for i in range(n):
            yi, xi = ring[i]
            yj, xj = ring[j]
            # y=lat, x=lng. (lat 기준 수평선) 교차 판정
            if (yi > lat) != (yj > lat):
                x_int = xi + (lat - yi) * (xj - xi) / (yj - yi)
                if lng < x_int:
                    inside = not inside
            j = i
    return inside


def validate(payload, verbose=True, wms_cross=False):
    errs = []
    zones = payload.get("zones") or []
    if payload.get("count") != len(zones):
        errs.append("count(%s) != len(zones)(%d)" % (payload.get("count"), len(zones)))
    seen = set()
    kind_counter = collections.Counter()
    sub_counter = collections.Counter()
    stage_counter = collections.Counter()
    gu_counter = collections.Counter()
    total_pts = 0
    for z in zones:
        nm = z.get("name")
        if not nm:
            errs.append("empty name: %r" % (z,))
        if z.get("kind") not in KIND_ORDER:
            errs.append("bad kind %r (%s)" % (z.get("kind"), nm))
        if not z.get("stage"):
            errs.append("empty stage: %s" % nm)
        if z.get("region") != "서울":
            errs.append("bad region %r (%s)" % (z.get("region"), nm))
        lat, lng = z.get("lat"), z.get("lng")
        if not (37.0 < lat < 38.0 and 126.0 < lng < 128.0):
            errs.append("bad center %s,%s (%s)" % (lat, lng, nm))
        rings = z.get("polygon") or []
        if not rings:
            errs.append("no polygon: %s" % nm)
            continue
        for ring in rings:
            if len(ring) < 3:
                errs.append("ring<3pts: %s" % nm)
            for pt in ring:
                if not (37.0 < pt[0] < 38.0 and 126.0 < pt[1] < 128.0):
                    errs.append("bad vertex %r (%s)" % (pt, nm))
                    break
            total_pts += len(ring)
        key = (nm, lat, lng)
        if key in seen:
            errs.append("duplicate %r" % (key,))
        seen.add(key)
        kind_counter[z.get("kind")] += 1
        sub_counter[z.get("sub")] += 1
        stage_counter[z.get("stage")] += 1
        gu_counter[z.get("gu")] += 1
    if len(zones) < 1500:
        errs.append("too few zones: %d" % len(zones))

    ref_rows = []
    for nm, rlat, rlng, tol, src in REFERENCE:
        cands = [z for z in zones if nm in (z.get("name") or "")]
        if not cands:
            errs.append("reference zone missing: %s" % nm)
            continue
        z = min(cands, key=lambda z: hav_m(rlat, rlng, z["lat"], z["lng"]))
        d = hav_m(rlat, rlng, z["lat"], z["lng"])
        inside = point_in_rings_evenodd(rlat, rlng, z["polygon"])
        ref_rows.append((nm, z["name"], z["kind"], z["stage"], d, tol, inside, src))
        if d > tol:
            errs.append("reference mismatch: %s %.0fm > %.0fm" % (nm, d, tol))
        if nm == "목동4단지" and not inside:
            errs.append("reference point not inside polygon: %s" % nm)

    if wms_cross:
        for nm, rlat, rlng, tol, src in REFERENCE:
            cands = [z for z in zones if nm in (z.get("name") or "")]
            if not cands:
                continue
            z = min(cands, key=lambda z: hav_m(rlat, rlng, z["lat"], z["lng"]))
            layer = SUBNAME_TO_WMS_LAYER.get(z.get("sub"), None)
            res = wms_layer_centroid_by_name(z["name"], layer) if layer else None
            if res is None:
                print("  [WMS] %-14s (%s) 해당 레이어에서 이름 검색 안 됨" % (z["name"], z["sub"]))
            else:
                layer, wlat, wlng = res
                dd = hav_m(z["lat"], z["lng"], wlat, wlng)
                print("  [WMS] %-14s WMS layer %s 중심(%8.5f,%9.5f) ↔ JSON(%8.5f,%9.5f) = %5.0fm" % (
                    z["name"], layer, wlat, wlng, z["lat"], z["lng"], dd))

    if verbose:
        print("유형별:", dict(kind_counter))
        print("자치구별:", " ".join("%s %d" % (k, v) for k, v in sorted(gu_counter.items(), key=lambda kv: -kv[1])))
        print("세부유형별:", dict(sub_counter))
        print("추진단계(상위12):", stage_counter.most_common(12))
        print("총 꼭짓점: %d · 구역당 평균 %.1f점" % (total_pts, total_pts / max(1, len(zones))))
        print("기준 구역 교차검증(독립 출처 좌표 ↔ JSON 중심):")
        for nm, real, kind, stage, d, tol, inside, src in ref_rows:
            print("  %-6s %-8s %-10s %-14s 중심차 %4.0fm / 허용 %3.0fm · 기준점 폴리곤 내부=%s" % (
                nm, real, kind, stage, d, tol, "Y" if inside else "N"))
            print("         └ %s" % src)
    return errs, ref_rows


WMS_NAME_CACHE = {}


def wms_layer_centroid_by_name(name, layer):
    """서울도시공간포털 WMS 레이어에서 DGM_NM=name 피처의 폴리곤 무게중심(WGS84)을 구한다."""
    try:
        from shapely.geometry import Polygon
        key = (layer, name)
        if key in WMS_NAME_CACHE:
            cached = WMS_NAME_CACHE[key]
            return (layer, cached[0], cached[1]) if cached else None
        url = "%s/%d/query?where=DGM_NM%%3D%%27%s%%27&outFields=DGM_NM&returnGeometry=true&outSR=4326&f=json" % (
            WMS_BASE, layer, urllib.parse.quote(name.replace("'", "''")))
        d = json.loads(http_get(url, timeout=40))
        fs = d.get("features") or []
        if not fs:
            WMS_NAME_CACHE[key] = None
            return None
        rings = fs[0]["geometry"]["rings"][0]
        poly = Polygon(rings)
        if not poly.is_valid or poly.is_empty:
            poly = poly.buffer(0)
        c = poly.centroid
        WMS_NAME_CACHE[key] = (c.y, c.x)
        return (layer, c.y, c.x)
    except Exception as ex:  # noqa: BLE001
        print("  [WMS] 조회 실패:", ex)
        return None


# ────────────────────────────── main ──────────────────────────────
def main():
    ap = argparse.ArgumentParser(description="서울 도시계획 정비사업 구역 경계 redev_zones.json 빌더 (서울 열린데이터광장 OA-22712)")
    ap.add_argument("--cache-dir", default=DEFAULT_CACHE)
    ap.add_argument("--refresh", action="store_true", help="원본 zip을 새로 내려받기")
    ap.add_argument("--zip", default=None, help="이미 내려받은 원본 zip 경로")
    ap.add_argument("--tolerance", type=float, default=DEFAULT_TOLERANCE_M, help="폴리곤 단순화 허용오차(m)")
    ap.add_argument("--dry-run", action="store_true", help="파일 쓰지 않고 요약만")
    ap.add_argument("--check", action="store_true", help="기존 data/redev_zones.json만 검증")
    ap.add_argument("--wms-cross", action="store_true", help="--check 시 서울도시공간포털 WMS 중심과 교차검증")
    ap.add_argument("--date", default=None, help="updatedAt 강제 지정(YYYY-MM-DD)")
    args = ap.parse_args()

    if args.check:
        with open(OUT_PATH, encoding="utf-8") as f:
            payload = json.load(f)
        data_date = payload.get("dataDate", "")
        source_name = payload.get("source", "")
    else:
        zip_path, fname, fdate = fetch_source_zip(args.cache_dir, args.refresh, args.zip)
        work_dir = os.path.join(args.cache_dir, "extracted")
        shp_path, xlsx_path = extract_source(zip_path, work_dir)
        if xlsx_path is None:
            raise RuntimeError("zip 안에서 서울플랜+ 코드정의표 xlsx를 찾지 못했습니다.")
        sub_name, stage_name = read_code_tables(xlsx_path)
        zones, stats = build_zones(shp_path, sub_name, stage_name, tolerance=args.tolerance)
        print("원본 행 %d → 대상 사업유형 %d → 중복 경계 %d개 제거 → 최종 %d구역" % (
            stats["sourceRows"], stats["selectedRows"], stats["deduped"], stats["zones"]))
        if stats.get("emptyStage"):
            print("  (추진단계 코드 해석 실패 %d건)" % stats["emptyStage"])
        print("  제외된 사업유형:", dict(sorted(stats["excludedBySub"].items())))
        today = args.date or datetime.now(KST).strftime("%Y-%m-%d")
        data_date = fdate or (re.search(r"(\d{4})-?(\d{2})", fname).group(0)[:7] if fname else "")
        source_name = (
            "서울특별시 도시계획사업 현황(서울플랜+) 공간정보 — 서울 열린데이터광장 OA-22712 "
            "(파일 %s, %s 공개), 서울도시공간포털(서울플랜+)"
            % (fname or "OA-22712.zip", data_date or "확인 불가")
        )
        payload = build_payload(zones, stats, today, data_date, source_name, args.tolerance)
        if not args.dry_run:
            text = dump_json(payload)
            os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
            tmp = OUT_PATH + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(text)
            os.replace(tmp, OUT_PATH)
            print("파일: %s  크기: %.1f KB (%d bytes)" % (OUT_PATH, len(text.encode("utf-8")) / 1024.0, len(text.encode("utf-8"))))

    errs, _ = validate(payload, verbose=True, wms_cross=args.wms_cross)
    if not args.check:
        raw = dump_json(payload).encode("utf-8")
        print("파일 크기(재직렬화 기준): %.1f KB (%d bytes)" % (len(raw) / 1024.0, len(raw)))
    if errs:
        print("검증 실패:")
        for e in errs[:40]:
            print("  -", e)
        return 1
    print("검증 OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
