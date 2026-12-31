"""Offline importer. Run from the repository root with a private directory of
official quarterly ZIPs. No network, raw records, addresses or IDs in output.
Use --review in an empty staging directory to prepare a new source lock.
Without --review, require exact matches against the reviewed lock.
"""
import argparse
import collections
import csv
import datetime as dt
import hashlib
import io
import json
import re
import sqlite3
import statistics
import subprocess
import zipfile
from pathlib import Path

SOURCE = "https://plvr.land.moi.gov.tw/DownloadSeason?season={}&type=zip&fileName=lvr_landcsv.zip"
CITIES = dict(zip("abcdefghijkmnopqtuvwxz",
                  "台北市 台中市 基隆市 台南市 高雄市 新北市 宜蘭縣 桃園市 嘉義市 新竹縣 苗栗縣 南投縣 彰化縣 新竹市 雲林縣 嘉義縣 屏東縣 花蓮縣 台東縣 金門縣 澎湖縣 連江縣".split(), strict=True))
KINDS = ["四類合計", "住宅大樓", "華廈", "公寓", "透天厝"]
FIELDS = "鄉鎮市區 交易標的 建物型態 交易年月日 總價元 建物移轉總面積平方公尺 車位移轉總面積平方公尺 車位總價元 交易筆棟數 備註 編號".split()
CUTOFF = dt.date(2026, 9, 10)
MINIMUM = 5


def parse(r):
    if r["備註"].strip() or r["交易標的"] not in ("房地(土地+建物)", "房地(土地+建物)+車位"):
        return
    kind = r["建物型態"].split("(")[0].strip()
    if kind not in KINDS[1:] or not re.fullmatch(r"土地\d+建物1車位\d+", r["交易筆棟數"]):
        return
    raw = r["交易年月日"].strip()
    if not re.fullmatch("[0-9]{6,7}", raw):
        return
    try:
        date = dt.date(int(raw[:-4])+1911, int(raw[-4:-2]), int(raw[-2:]))
        if not dt.date(2012, 1, 1) <= date <= CUTOFF:
            return
        price, area = int(r["總價元"]), float(r["建物移轉總面積平方公尺"])
        if "車位" in r["交易標的"]:
            p, a = int(r["車位總價元"]), float(r["車位移轉總面積平方公尺"])
            if not (p > 0 and a > 0):
                return
            price -= p
            area -= a
        elif not r["交易筆棟數"].endswith("車位0"):
            return
        if not (0 < price < 10**14 and 1 <= area < 10**7):
            return
        return (date.year, KINDS.index(kind), price, round(area, 6))
    except (ValueError, OverflowError):
        return


def records(z, code, city):
    members = [i for i in z.infolist() if Path(i.filename).name.lower() == code + "_lvr_land_a.csv"]
    if len(members) != 1 or members[0].file_size > 50_000_000:
        raise ValueError((z.filename, code, "unexpected sale CSV"))
    with io.TextIOWrapper(z.open(members[0]), encoding="utf-8-sig", newline="") as f:
        rows = csv.DictReader(f)
        keys = [s.replace("車位移轉總面積(平方公尺)", "車位移轉總面積平方公尺") for s in rows.fieldnames or []]
        rows.fieldnames = keys
        if len(keys) != len(set(keys)) or not set(FIELDS) <= set(keys):
            raise ValueError((z.filename, city, set(FIELDS)-set(keys)))
        for row in rows:
            if None in row or any(row[k] is None for k in FIELDS):
                continue
            yield row


def summarise(rows):
    prices = [p / a * 400/121 for p, a in rows]
    return [len(rows), round(statistics.median(prices)),
            round(sum(p for p, _ in rows)/sum(a for _, a in rows)*400/121),
            round(statistics.median(p for p, _ in rows))]


def city_data(batches, code, city, areas):
    valid = {d.replace("臺", "台"): d for d in areas[city]}
    seen = {}
    for q, z in batches.items():
        for r in records(z, code, city):
            ref = r["編號"].strip()
            if not ref or not r["交易年月日"].strip().isdigit():
                continue
            name = r["鄉鎮市區"].strip().replace("臺", "台")
            if city == "桃園市" and name not in valid and name.endswith(("鄉","鎮","市")):
                name = name[:-1]+"區"
            name = {"頭份鎮":"頭份市","員林鎮":"員林市","竹北鎮":"竹北市"}.get(name, name)
            district = valid.get(name)
            if name == city and city in ("新竹市","嘉義市"):
                district = "*"
            parsed = parse(r)
            value = (district, *parsed) if parsed and district else None
            # Suppress conflicting versions altogether, including later ineligible revisions.
            key = hashlib.sha256(ref.encode()).digest()
            if key in seen and seen[key] != value:
                seen[key] = None
            else:
                seen[key] = value
    groups = collections.defaultdict(list)
    for v in seen.values():
        if not v:
            continue
        district, year, kind, price, area = v
        for group in (kind, 0):
            groups[district, group, year].append((price, area))
            if district != "*":
                groups["*", group, year].append((price, area))
    result = {}
    for (district, kind, year), rows in sorted(groups.items()):
        if len(rows) >= MINIMUM:
            result.setdefault(district, {}).setdefault(str(kind), {})[str(year)] = summarise(rows)
    # Independent rank-based check of unit prices for each city/year.
    db = sqlite3.connect(":memory:")
    db.execute("create table checks (y integer, p integer, a real)")
    db.executemany("insert into checks values(?,?,?)",
                   ((v[1], v[3], v[4]) for v in seen.values() if v))
    checked = db.execute("""
      with s as (select y,p,a,p/a*400/121 u,row_number() over(partition by y order by p/a) r,
        count(*) over(partition by y) n from checks)
      select y,count(*),avg(case when r in ((n+1)/2,(n+2)/2) then u end),
        sum(p)/sum(a)*400/121 from s group by y having count(*)>=5""").fetchall()
    db.close()
    actual = result.get("*", {}).get("0", {})
    assert len(checked) == len(actual)
    for y, n, med, mean in checked:
        row = actual[str(y)]
        assert row[0] == n and abs(row[1]-med) <= 0.51 and abs(row[2]-mean) <= 0.51
    return result


def main():
    global CUTOFF
    parser = argparse.ArgumentParser()
    parser.add_argument("archives", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--review", action="store_true")
    parser.add_argument("--cutoff", type=dt.date.fromisoformat, default=CUTOFF)
    parser.add_argument("--retrieved", type=dt.date.fromisoformat, default=dt.date(2026, 12, 29))
    args = parser.parse_args()
    if not args.review and (args.cutoff != CUTOFF or args.retrieved != dt.date(2026, 12, 29)):
        raise ValueError("New source dates require explicit review")
    if not dt.date(2012, 1, 1) <= args.cutoff <= args.retrieved:
        raise ValueError("Invalid source dates")
    CUTOFF = args.cutoff
    args.output.mkdir(exist_ok=False)
    areas = json.loads(subprocess.check_output(["node", "--experimental-strip-types", "--input-type=module",
        "-e", "import {ADMINISTRATIVE_AREAS as a} from './src/data/administrative-areas.ts';console.log(JSON.stringify(a))"]))
    assert set(areas) == set(CITIES.values())
    batches, hashes = {}, {}
    for file in sorted(args.archives.glob("*.zip")):
        q = file.stem
        if not re.fullmatch(r"1\d\dS[1-4]", q) or file.stat().st_size > 100_000_000:
            raise ValueError(file)
        hashes[q] = hashlib.sha256(file.read_bytes()).hexdigest()
        z = zipfile.ZipFile(file)
        with io.TextIOWrapper(z.open("manifest.csv"), encoding="utf-8-sig") as f:
            names = {row["name"].lower():row["description"].replace("臺","台") for row in csv.DictReader(f)}
            for code, city in CITIES.items():
                label = names.get(code+"_lvr_land_a.csv","")
                if not label.startswith(city) or "買賣" not in label:
                    raise ValueError((q,city,label))
        batches[q] = z
        if len(z.infolist()) > 1000:
            raise ValueError(file)
    if not args.review:
        lock = json.loads(Path("src/data/history-lock.json").read_text())
        if lock["archives"] != hashes:
            raise ValueError("Archive set or checksum changed")
    files, counts = {}, {}
    for code, city in CITIES.items():
        data = city_data(batches, code, city, areas)
        content = json.dumps(data, ensure_ascii=False, separators=(",", ":"))+"\n"
        files[city] = hashlib.sha256(content.encode()).hexdigest()
        counts[city] = [len(data)-int("*" in data),sum(r[0] for r in data.get("*",{}).get("0",{}).values())]
        (args.output / (code+".json")).write_text(content)
        print(city, counts[city], flush=True)
    meta = dict(source=SOURCE, dataset="https://data.gov.tw/dataset/18703", license="https://data.gov.tw/license",
                retrieved=args.retrieved.isoformat(), cutoff=CUTOFF.isoformat(), archives=hashes, files=files,
                cities=CITIES, coverage=counts, types=KINDS, minimum=MINIMUM)
    if not args.review and meta != lock:
        raise ValueError("Derived output changed")
    (args.output / "history-lock.json").write_text(json.dumps(meta,ensure_ascii=False,indent=2)+"\n")


if __name__ == "__main__":
    main()
