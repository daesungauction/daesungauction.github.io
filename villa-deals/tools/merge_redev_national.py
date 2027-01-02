#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""data/redev_zones.json (서울 OA-22712) + 비서울 VWorld 정비구역 → 전국 3,559구역 병합 도구.

역할
  - 기존 서울 2,079구역(서울특별시 도시계획사업 현황(서울플랜+) 공간정보 OA-22712 · 2026-09-10)은
    zones 배열 앞쪽에 **데이터·단계·세부유형 그대로(변경 0)** 보존한다.
  - 비서울 1,480구역(VWorld 용도지역지구정보 정비구역 전국 전체데이터 SHP · CC BY · 2026-12-09 ·
    work_tmp/redev_national_vworld.json 스테이징 · 서울 793개 폴리곤은 위 서울 상세로 대체하므로 제외)을
    zones 배열 뒤에 **이어 붙인다(가공 없음)**.
  - 헤더에 sources · totalCount · seoulCount · nationalVworldCount · vworldDataDate · regionCounts 기록.

다시 실행해도 안전(멱등)
  - 현재 data/redev_zones.json 에서 region != '서울' 인 구역(이미 병합된 비서울)은 떼어내고
    서울 2,079구역만 기준으로 삼은 뒤 스테이징을 다시 붙인다.

사용법
  python3 tools/merge_redev_national.py                       # 기본 스테이징 경로(../../../work_tmp/redev_national_vworld.json)
  python3 tools/merge_redev_national.py --national PATH.json  # 스테이징 경로 지정
  python3 tools/merge_redev_national.py --dry-run             # 파일 쓰지 않고 요약만
  python3 tools/merge_redev_national.py --check               # 현재 data/redev_zones.json 검증만
"""
import argparse
import collections
import json
import os
import sys
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_PATH = os.path.join(ROOT, "data", "redev_zones.json")
DEFAULT_NATIONAL = os.path.normpath(os.path.join(ROOT, "..", "..", "..", "work_tmp", "redev_national_vworld.json"))
TODAY = datetime.now(KST).strftime("%Y-%m-%d")

SEOUL_SOURCE = (
    "서울특별시 도시계획사업 현황(서울플랜+) 공간정보 — 서울 열린데이터광장 OA-22712 "
    "(파일 532_UQ120_도시계획사업(서울플랜+)_202609.zip, 2026-09-10 공개), 서울도시공간포털(서울플랜+)"
)
VWORLD_SOURCE = (
    "국토교통부 VWorld 용도지역지구정보 — 도시및주거환경정비/정비구역 전국 전체데이터 SHP "
    "(AL_D029_00_20261209.zip · 3,083KB · 기준일 2026-12-09 · EPSG:5186 원본)"
)
FIELDS = (
    "name=구역명, kind=유형, stage=추진단계, sub=세부유형, region=시도, gu=시군구(서울 자치구), "
    "area=면적㎡(폴리곤), lat/lng=중심, r=반경m, polygon=[[[lat,lng],…],…] (ring 배열, 짝수-홀수 판정), "
    "noticeDate=고시일자(VWorld A7, YYYY-MM-DD) · code=시군구코드(VWorld A4) · vid=VWorld 고유번호(VWorld A1) — 비서울 구역은 region != '서울'"
)


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def dump_json(payload):
    """한 줄에 구역 1개씩 쓰는 초슬림 JSON(헤더는 키별 한 줄) — build_redev_zones.dump_json 과 같은 형식."""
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


def build_merged(base, nat):
    seoul = [z for z in base["zones"] if z.get("region") == "서울"]
    dropped = len(base["zones"]) - len(seoul)
    vw = [z for z in nat["zones"] if z.get("region") != "서울"]
    vw_dropped = len(nat["zones"]) - len(vw)
    zones = list(seoul) + list(vw)

    rc = collections.Counter(z.get("region", "") for z in zones)
    region_counts = {}
    for k in ["서울", "경기", "인천", "부산", "대구", "대전", "광주", "울산", "세종",
              "전북", "경남", "강원", "충북", "충남", "전남", "경북", "제주"]:
        if rc.get(k):
            region_counts[k] = rc[k]
    for k, v in rc.items():
        if k not in region_counts:
            region_counts[k] = v

    kinds = []
    for z in zones:
        k = z.get("kind")
        if k and k not in kinds:
            kinds.append(k)
    order = ["재개발", "재건축", "신통기획", "모아타운", "도심공공", "정비구역"]
    kinds = [k for k in order if k in kinds] + [k for k in kinds if k not in order]

    payload = collections.OrderedDict()
    payload["updatedAt"] = TODAY
    payload["dataDate"] = base.get("dataDate", "2026-09-10")             # 서울 OA-22712 기준일
    payload["vworldDataDate"] = nat.get("dataDate", "2026-12-09")       # 국토교통부 VWorld 기준일
    payload["count"] = len(zones)
    payload["totalCount"] = len(zones)
    payload["seoulCount"] = len(seoul)
    payload["nationalVworldCount"] = len(vw)
    payload["region"] = "전국 (서울 25개구 + 비서울 16개 시·도)"
    payload["crs"] = base.get("crs", "WGS84(EPSG:4326) — 좌표는 [위도(lat), 경도(lng)]")
    payload["source"] = SEOUL_SOURCE + " · " + VWORLD_SOURCE + " (비서울 %d구역)" % len(vw)
    payload["sources"] = [
        {
            "id": "seoul-oa-22712",
            "publisher": "서울특별시",
            "name": "서울특별시 도시계획사업 현황(서울플랜+) 공간정보",
            "dataset": "서울 열린데이터광장 OA-22712 · 서울도시공간포털(서울플랜+)",
            "dataDate": base.get("dataDate", "2026-09-10"),
            "count": len(seoul),
            "regions": "서울 25개구",
            "license": "이용허락범위 제한 없음 (서울특별시 공공데이터)",
            "detail": "유형(재개발·재건축·신통기획·모아타운·도심공공·정비구역) · 추진단계 · 세부유형 상세 포함 · 완료 단계(준공·입주·사용승인)는 표시에서 뺌",
        },
        {
            "id": "vworld-dsid-24",
            "publisher": "국토교통부 (VWorld)",
            "name": "VWorld 용도지역지구정보 — 도시및주거환경정비/정비구역 전국 전체데이터 SHP",
            "dataset": "vworld.kr dsId=24 · AL_D029_00_20261209.zip",
            "dataDate": nat.get("dataDate", "2026-12-09"),
            "count": len(vw),
            "regions": "비서울 16개 시·도 (경기 365 · 인천 120 · 부산 361 · 대구 80 · 대전 91 · 광주 57 · 울산 18 · 세종 1 · 전북 90[전주 37] · 경남 84[창원 50] · 강원 34 · 충북 12 · 충남 52 · 전남 36 · 경북 54 · 제주 25)",
            "license": "CC BY (VWorld 표시 · 공공저작물 출처표시)",
            "detail": "유형 전부 '정비구역' · 추진단계 정보 없음(stage 빈값) · 툴팁 표기 '국토교통부 VWorld · 2026-12-09 기준 (추진단계 정보 없음)' · 서울 793개 폴리곤은 서울 OA-22712 상세 구역으로 대체하여 제외",
        },
    ]
    payload["license"] = "서울 OA-22712: 이용허락범위 제한 없음 (서울특별시 공공데이터) · 국토교통부 VWorld 비서울: CC BY (출처표시)"
    payload["simplifyM"] = base.get("simplifyM", 10.0)
    payload["fields"] = FIELDS
    payload["kinds"] = kinds
    payload["regionCounts"] = region_counts
    payload["nationalVworldRegionCounts"] = nat.get("regionCounts", {})
    payload["zones"] = zones
    return payload, dropped, vw_dropped


def validate(payload, seoul_base=None):
    errs = []
    zones = payload.get("zones") or []
    seoul = [z for z in zones if z.get("region") == "서울"]
    vw = [z for z in zones if z.get("region") != "서울"]
    if payload.get("count") != len(zones):
        errs.append("count(%s) != len(zones)(%d)" % (payload.get("count"), len(zones)))
    if payload.get("totalCount") != len(zones):
        errs.append("totalCount(%s) != len(zones)(%d)" % (payload.get("totalCount"), len(zones)))
    if payload.get("seoulCount") != len(seoul):
        errs.append("seoulCount(%s) != %d" % (payload.get("seoulCount"), len(seoul)))
    if payload.get("nationalVworldCount") != len(vw):
        errs.append("nationalVworldCount(%s) != %d" % (payload.get("nationalVworldCount"), len(vw)))
    if len(zones) != 3559:
        errs.append("total zones %d != 3559" % len(zones))
    if len(seoul) != 2079:
        errs.append("seoul zones %d != 2079" % len(seoul))
    if len(vw) != 1480:
        errs.append("national vworld zones %d != 1480" % len(vw))
    if not isinstance(payload.get("sources"), list) or len(payload["sources"]) != 2:
        errs.append("sources must have 2 entries (서울 OA-22712 + VWorld)")
    # 서울 구역은 먼저(우선순위 유지), 비서울은 뒤에
    first_vw = next((i for i, z in enumerate(zones) if z.get("region") != "서울"), len(zones))
    if any(z.get("region") == "서울" for z in zones[first_vw:]):
        errs.append("seoul zone appears after national zone")
    if seoul_base is not None:
        base_zones = [z for z in seoul_base["zones"] if z.get("region") == "서울"]
        if json.dumps(base_zones, ensure_ascii=False, separators=(",", ":")) != json.dumps(seoul, ensure_ascii=False, separators=(",", ":")):
            errs.append("seoul zones changed vs base")
    bad_stage = [z.get("name") for z in vw if z.get("stage") not in ("", None)]
    if bad_stage:
        errs.append("vworld zones with stage: %d" % len(bad_stage))
    if any(not z.get("polygon") or not z.get("name") for z in zones):
        errs.append("zone missing name/polygon")
    if any(z.get("kind") == "정비구역" and z.get("stage") for z in vw):
        errs.append("vworld stage not empty")
    return errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--national", default=DEFAULT_NATIONAL, help="VWorld 비서울 스테이징 JSON 경로")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    base = load_json(DATA_PATH)
    if args.check:
        errs = validate(base)
        print("검증:", "통과" if not errs else "실패")
        for e in errs:
            print("  -", e)
        sys.exit(1 if errs else 0)

    if not os.path.exists(args.national):
        sys.exit("스테이징 파일이 없습니다: %s" % args.national)
    nat = load_json(args.national)
    payload, dropped, vw_dropped = build_merged(base, nat)
    errs = validate(payload, seoul_base=base)
    print(json.dumps({
        "seoul": payload["seoulCount"],
        "nationalVworld": payload["nationalVworldCount"],
        "total": payload["totalCount"],
        "droppedPrevNational": dropped,
        "droppedNationalSeoul": vw_dropped,
        "regionCounts": payload["regionCounts"],
        "outBytes": len(dump_json(payload).encode("utf-8")),
        "errors": errs,
    }, ensure_ascii=False, indent=1))
    if errs:
        sys.exit("검증 실패로 쓰지 않았습니다")
    if args.dry_run:
        return
    out = dump_json(payload)
    with open(DATA_PATH, "w", encoding="utf-8") as f:
        f.write(out)
    print("저장:", DATA_PATH, len(out.encode("utf-8")), "bytes")


if __name__ == "__main__":
    main()
