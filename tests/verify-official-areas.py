"""Compare every repository city/district pair with the public official NLSC API."""
from pathlib import Path
import re
import urllib.request
import xml.etree.ElementTree as ET

SOURCE = "https://api.nlsc.gov.tw/other/"
registry = Path("src/data/administrative-areas.ts").read_text(encoding="utf-8")
expected = {
    (city.replace("臺", "台"), district.replace("台", "臺"))
    for city, districts in re.findall(r'^\s+([\u3400-\u9fff]+):\s*"([^"]+)"\.split\(', registry, re.M)
    for district in districts.split()
}
assert len(expected) == 368
expected_cities = {city for city, _ in expected}
assert len(expected_cities) == 22

def get_xml(path):
    request = urllib.request.Request(SOURCE + path, headers={"User-Agent": "ARELVONI area verification"})
    with urllib.request.urlopen(request, timeout=20) as response:
        body = response.read(1000001)
    if len(body) > 1000000:
        raise RuntimeError("Unexpected oversized response")
    return ET.fromstring(body)

def records(root, code_tag, name_tag):
    for node in root.iter():
        values = {child.tag.rsplit("}", 1)[-1].lower(): (child.text or "").strip() for child in node}
        if values.get(code_tag) and values.get(name_tag):
            yield values[code_tag], values[name_tag]

counties = list(records(get_xml("ListCounty"), "countycode", "countyname"))
actual = set()
matched_cities = set()
for code, city in counties:
    city = city.replace("臺", "台")
    if city not in expected_cities:
        raise RuntimeError("Unexpected official county: " + city)
    if not re.fullmatch(r"[A-Za-z0-9]+", code):
        raise RuntimeError("Invalid official county code")
    matched_cities.add(city)
    districts = list(records(get_xml("ListTown1/" + code), "towncode", "townname"))
    if not districts:
        raise RuntimeError("No official district rows for " + city)
    for _, district in districts:
        actual.add((city, district.replace("台", "臺")))
    print(city, len(districts), flush=True)
print("Missing from registry:", sorted(actual - expected))
print("Extra in registry:", sorted(expected - actual))
assert matched_cities == expected_cities
assert actual == expected, "Official name-by-name comparison failed"
print("PASS: 22 cities and all 368 official administrative areas match")
