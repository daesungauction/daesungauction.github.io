#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
villa-deals 데이터 갱신 도구 (표준 라이브러리만 사용)

사용 예 (villa-deals 폴더에서):
  python3 tools/update.py validate
  python3 tools/update.py upsert-listing passed.json      # 통과 매물 추가/수정 (JSON 객체 또는 배열, '-'면 stdin)
  python3 tools/update.py add-scan scan.json              # 점검 회차 기록 추가/수정 (최신 회차가 맨 위로)
  python3 tools/update.py add-excluded excluded.json      # 실조회 제외 이력 추가 (중복 id/articleNo+round 는 건너뜀)
  python3 tools/update.py set-last-scan --round "2027-01-02 09:10" --at "2027-01-02T09:08:00+09:00"

규칙
  - listings(통과 매물) 의 ratioPct 는 110 이하만 허용. 110 초과 ~ 111 이하는 verdict="borderline" 인 경우에만 허용.
  - price 는 150,000,000 원 이하.
  - ratioPct 를 생략하면 price/gongsiPrice 로 계산해 채운다.
  - 모든 변경 뒤 meta.counts / meta.updatedAt 를 자동으로 다시 계산한다.
"""
import argparse
import json
import sys
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))
ROOT = __file__.rsplit("/tools/", 1)[0] if "/tools/" in __file__ else "."
DATA_PATH = ROOT + "/data/listings.json"


def now_kst_iso():
    return datetime.now(KST).isoformat(timespec="seconds")


def load():
    with open(DATA_PATH, encoding="utf-8") as f:
        return json.load(f)


def save(data):
    recompute(data)
    validate(data, raise_on_error=True)
    with open(DATA_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")


def read_json_arg(path):
    if path == "-":
        obj = json.load(sys.stdin)
    else:
        with open(path, encoding="utf-8") as f:
            obj = json.load(f)
    return obj if isinstance(obj, list) else [obj]


def ratio_of(item):
    if item.get("ratioPct") is not None:
        return float(item["ratioPct"])
    price, gongsi = item.get("price"), item.get("gongsiPrice")
    if price and gongsi:
        return round(price / gongsi * 100, 1)
    return None


def recompute(data):
    listings = data.setdefault("listings", [])
    excluded = data.setdefault("excluded", [])
    scans = data.setdefault("scans", [])
    meta = data.setdefault("meta", {})

    strict = sum(1 for l in listings if (l.get("verdict") != "borderline" and l.get("ratioPct") is not None and float(l["ratioPct"]) <= 110))
    border = sum(1 for l in listings if l.get("verdict") == "borderline" or (l.get("ratioPct") is not None and float(l["ratioPct"]) > 110))
    meta["counts"] = {
        "total": len(listings),
        "strictPass": strict,
        "borderline": border,
        "excludedTotal": len(excluded),
        "scans": len(scans),
    }


def validate(data, raise_on_error=False):
    problems = []
    meta = data.get("meta", {})
    criteria = meta.get("criteria", {})
    max_price = criteria.get("maxPrice", 150000000)
    max_ratio = criteria.get("maxRatioPct", 110)

    ids = set()
    for l in data.get("listings", []):
        name = l.get("name") or l.get("id") or "?"
        if not l.get("id"):
            problems.append("listing id 없음: %s" % name)
        if l.get("id") in ids:
            problems.append("listing id 중복: %s" % l.get("id"))
        ids.add(l.get("id"))
        if not l.get("price") or not l.get("gongsiPrice"):
            problems.append("listing price/gongsiPrice 누락: %s" % name)
            continue
        if l["price"] > max_price:
            problems.append("호가 상한(%.0f원) 초과: %s = %s" % (max_price, name, l["price"]))
        calc = round(l["price"] / l["gongsiPrice"] * 100, 1)
        r = l.get("ratioPct", calc)
        if abs(float(r) - calc) > 0.06:
            problems.append("ratioPct 불일치: %s 저장 %s vs 계산 %.1f" % (name, r, calc))
        if calc > max_ratio:
            if l.get("verdict") != "borderline":
                problems.append("ratioPct %s%% > %s%% 인데 verdict 가 borderline 이 아님: %s" % (calc, max_ratio, name))
            elif calc > max_ratio + 1.0:
                problems.append("경계선 허용 범위(%.0f~%.0f%%) 초과: %s = %s%%" % (max_ratio, max_ratio + 1.0, name, calc))

    ex_ids = set()
    for e in data.get("excluded", []):
        if not e.get("id"):
            problems.append("excluded id 없음: %s" % (e.get("name") or "?"))
        if e.get("id") in ex_ids:
            problems.append("excluded id 중복: %s" % e.get("id"))
        ex_ids.add(e.get("id"))
        if e.get("price") is not None and e.get("gongsiPrice"):
            calc = round(e["price"] / e["gongsiPrice"] * 100, 1)
            if e.get("ratioPct") is not None and abs(float(e["ratioPct"]) - calc) > 0.2:
                problems.append("excluded ratioPct 불일치: %s 저장 %s vs 계산 %.1f" % (e.get("name"), e["ratioPct"], calc))

    scan_ids = set()
    for s in data.get("scans", []):
        if not s.get("id"):
            problems.append("scan id 없음")
        if s.get("id") in scan_ids:
            problems.append("scan id 중복: %s" % s.get("id"))
        scan_ids.add(s.get("id"))

    for p in problems:
        print("  [문제]", p)
    print("검증: 통과 매물 %d건 · 제외 이력 %d건 · 점검 회차 %d건 · 문제 %d건" % (
        len(data.get("listings", [])), len(data.get("excluded", [])), len(data.get("scans", [])), len(problems)))
    if problems and raise_on_error:
        raise SystemExit("검증 실패: 위 문제를 고친 뒤 다시 시도하세요.")
    return problems


def cmd_validate(args):
    data = load()
    problems = validate(data)
    raise SystemExit(1 if problems else 0)


def cmd_upsert_listing(args):
    data = load()
    items = read_json_arg(args.file)
    listings = data.setdefault("listings", [])
    for item in items:
        if not item.get("id"):
            raise SystemExit("listing 에 id 가 필요합니다 (예: articleNo 또는 고유 문자열)")
        item["ratioPct"] = ratio_of(item)
        idx = next((i for i, l in enumerate(listings) if str(l.get("id")) == str(item["id"])), None)
        if idx is None:
            listings.append(item)
            print("  추가:", item.get("name"), item.get("ratioPct"), "%")
        else:
            listings[idx] = item
            print("  수정:", item.get("name"), item.get("ratioPct"), "%")
    data.setdefault("meta", {})["updatedAt"] = now_kst_iso()
    save(data)


def cmd_add_scan(args):
    data = load()
    items = read_json_arg(args.file)
    scans = data.setdefault("scans", [])
    for item in items:
        if not item.get("id"):
            raise SystemExit("scan 에 id 가 필요합니다 (예: 2027-01-02-0910)")
        idx = next((i for i, s in enumerate(scans) if str(s.get("id")) == str(item["id"])), None)
        if idx is None:
            scans.append(item)
            print("  회차 추가:", item["id"])
        else:
            scans[idx] = item
            print("  회차 수정:", item["id"])
    scans.sort(key=lambda s: str(s.get("id", "")), reverse=True)
    meta = data.setdefault("meta", {})
    top = scans[0] if scans else None
    if top:
        meta["lastScanRound"] = "%s %s" % (top.get("date", ""), top.get("slot", ""))
        if top.get("scannedAt"):
            meta["lastScanAt"] = top["scannedAt"]
    meta["updatedAt"] = now_kst_iso()
    save(data)


def cmd_add_excluded(args):
    data = load()
    items = read_json_arg(args.file)
    excluded = data.setdefault("excluded", [])
    have_ids = {str(e.get("id")) for e in excluded}
    have_keys = {(str(e.get("articleNo") or ""), str(e.get("name") or ""), str(e.get("scanRound") or "")) for e in excluded}
    added = 0
    for it in items:
        if not it.get("id"):
            it["id"] = "ex-" + (str(it.get("articleNo")) if it.get("articleNo") else "%s-%d" % (str(it.get("scanRound", "x")).replace(" ", "-").replace(":", ""), len(excluded) + 1))
        key = (str(it.get("articleNo") or ""), str(it.get("name") or ""), str(it.get("scanRound") or ""))
        if str(it["id"]) in have_ids or (key[0] and key in have_keys):
            print("  이미 있음 — 건너뜀:", it.get("name"))
            continue
        if it.get("ratioPct") is None and it.get("price") and it.get("gongsiPrice"):
            it["ratioPct"] = ratio_of(it)
        excluded.append(it)
        have_ids.add(str(it["id"]))
        have_keys.add(key)
        added += 1
    excluded.sort(key=lambda e: str(e.get("checkedAt", "")), reverse=True)
    data.setdefault("meta", {})["updatedAt"] = now_kst_iso()
    print("  제외 이력 %d건 추가" % added)
    save(data)


def cmd_set_last_scan(args):
    data = load()
    meta = data.setdefault("meta", {})
    if args.round:
        meta["lastScanRound"] = args.round
    if args.at:
        meta["lastScanAt"] = args.at
    meta["updatedAt"] = now_kst_iso()
    save(data)


def main():
    ap = argparse.ArgumentParser(description="villa-deals data/listings.json 갱신 도구")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("validate", help="현재 listings.json 검증만")
    p.set_defaults(func=cmd_validate)

    p = sub.add_parser("upsert-listing", help="통과 매물 추가/수정")
    p.add_argument("file", help="JSON 파일 경로 또는 - (stdin)")
    p.set_defaults(func=cmd_upsert_listing)

    p = sub.add_parser("add-scan", help="점검 회차 추가/수정")
    p.add_argument("file", help="JSON 파일 경로 또는 - (stdin)")
    p.set_defaults(func=cmd_add_scan)

    p = sub.add_parser("add-excluded", help="실조회 제외 이력 추가")
    p.add_argument("file", help="JSON 파일 경로 또는 - (stdin)")
    p.set_defaults(func=cmd_add_excluded)

    p = sub.add_parser("set-last-scan", help="meta.lastScanRound/At 직접 설정")
    p.add_argument("--round", help='예: "2027-01-02 09:10"')
    p.add_argument("--at", help='예: "2027-01-02T09:08:00+09:00"')
    p.set_defaults(func=cmd_set_last_scan)

    args = ap.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
