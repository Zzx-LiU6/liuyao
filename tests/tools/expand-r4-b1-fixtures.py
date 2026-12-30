"""Regenerate R4-B1 candidate fixtures from frozen test-only evidence.

Run from any directory with Python 3. No product modules or network are used.
"""
from pathlib import Path
import json

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "r4-b1"
PROFILE = "jingfang-najia-static-v1"
SCHEMA_VERSION = 1


def read(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def write(name, value):
    (FIXTURES / name).write_text(
        json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def expand_static(tables):
    trigram_names = {bits: name for name, bits in tables["trigramCodes"].items()}
    rows = {}
    relations = tables["relationMatrix"]
    relation_order = ["兄弟", "父母", "官鬼", "妻财", "子孙"]
    for row in tables["hexagrams"]:
        code, palace, shi = row["code"], row["palace"], row["shi"]
        lower, upper = trigram_names[code[:3]], trigram_names[code[3:]]
        element = tables["palaceElements"][palace]
        ying = shi + 3 if shi <= 3 else shi - 3
        pairs = tables["najia"][lower]["inner"] + tables["najia"][upper]["outer"]
        lines = []
        for position, (bit, pair) in enumerate(zip(code, pairs, strict=True), start=1):
            stem, branch = pair
            line_element = tables["branchElements"][branch]
            lines.append({
                "position": position, "yinYang": "阳" if bit == "1" else "阴",
                "stem": stem, "branch": branch, "element": line_element,
                "relation": relations[element][tables["elementOrder"].index(line_element)],
                "marker": "世" if position == shi else "应" if position == ying else None,
            })
        shown = {line["relation"] for line in lines}
        rows[code] = {
            "code": code, "name": row["name"], "upper": upper, "lower": lower,
            "palace": palace, "palaceElement": element,
            "category": tables["categories"][row["rank"] - 1],
            "shi": shi, "ying": ying, "lines": lines,
            "visibleRelations": [kind for kind in relation_order if kind in shown],
            "missingRelations": [kind for kind in relation_order if kind not in shown],
            "hidden": [],
        }
    for chart in rows.values():
        pure_trigram = tables["trigramCodes"][chart["palace"]]
        pure = rows[pure_trigram * 2]
        for line in pure["lines"]:
            if line["relation"] in chart["missingRelations"]:
                chart["hidden"].append({
                    "position": line["position"], "flyPosition": line["position"],
                    "sourceCode": pure["code"], "stem": line["stem"],
                    "branch": line["branch"], "element": line["element"],
                    "relation": line["relation"],
                })
    return rows


def expand_case(spec, charts, tables):
    code, moves = spec["baseCode"], spec["movingPositions"]
    types = [
        ("老阳" if bit == "1" else "老阴") if i in moves
        else ("少阳" if bit == "1" else "少阴")
        for i, bit in enumerate(code, start=1)
    ]
    changed = None
    if moves:
        target = "".join(str(1 - int(bit)) if i in moves else bit
                         for i, bit in enumerate(code, start=1))
        base_element = charts[code]["palaceElement"]
        independent = charts[target]
        changed = {key: value for key, value in independent.items()
                   if key not in {"lines", "hidden", "visibleRelations", "missingRelations"}}
        changed["relationBasisPalace"] = charts[code]["palace"]
        changed["relationBasisElement"] = base_element
        changed["lines"] = [
            {**line,
             "independentRelation": line["relation"],
             "relation": tables["relationMatrix"][base_element][tables["elementOrder"].index(line["element"])],
             "moving": line["position"] in moves}
            for line in independent["lines"]
        ]
    return {**spec, "types": types, "changed": changed}


def main():
    tables = read("source-tables.json")
    charts = expand_static(tables)
    envelope = {"schemaVersion": SCHEMA_VERSION, "profileId": PROFILE, "status": "candidate"}
    write("static-charts.json", {**envelope, "charts": list(charts.values())})
    cases = [expand_case(spec, charts, tables) for spec in read("case-inputs.json")]
    write("change-cases.json", {**envelope, "cases": cases})


if __name__ == "__main__":
    main()
