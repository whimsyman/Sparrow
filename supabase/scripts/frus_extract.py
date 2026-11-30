#!/usr/bin/env python3
"""Extract documents from Foreign Relations of the United States (FRUS) TEI XML volumes.

Source: https://github.com/HistoryAtState/frus (U.S. Department of State, Office of the
Historian; U.S. government work, public domain). Each <div type="document"> becomes one
public record for the SPARROW reading room.

Usage:
    python3 -I frus_extract.py <dir with frusXXXX.xml files> <out.jsonl> [--sample out.json N]

Output: one JSON object per line with control_no, title, body (markdown), created_at,
region, tags and source, ready for load-documents.ts.
"""

import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

T = "{http://www.tei-c.org/ns/1.0}"
FRUS = "{http://history.state.gov/frus/ns/1.0}"
XML_ID = "{http://www.w3.org/XML/1998/namespace}id"

# Region and a short label per volume. Volumes not listed default to GLOBAL.
VOLUMES = {
    "frus1945-50Intel": ("GLOBAL", "Emergence of the Intelligence Establishment"),
    "frus1950-55Intel": ("GLOBAL", "The Intelligence Community"),
    "frus1951-54IranEd2": ("MIDDLE EAST", "Iran"),
    "frus1952-54Guat": ("LATIN AMERICA", "Guatemala"),
    "frus1961-63v10": ("LATIN AMERICA", "Cuba"),
    "frus1964-68v33": ("GLOBAL", "Organization of Foreign Policy; United Nations"),
    "frus1969-76v02": ("GLOBAL", "Organization and Management of Foreign Policy"),
    "frus1969-76v21": ("LATIN AMERICA", "Chile"),
}

MAX_BODY = 60_000
LB = "\u23ce"  # sentinel for <lb/>; not whitespace, so clean() keeps it


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", s or "").strip()


def text_without_notes(el) -> str:
    """Inline text of an element, skipping footnotes."""
    parts = []

    def walk(e):
        if e.tag == f"{T}note":
            if e.tail:
                parts.append(e.tail)
            return
        if e.tag == f"{T}lb":
            parts.append(LB)
        elif e.text:
            parts.append(e.text)
        for c in e:
            walk(c)
        if e.tail and e is not el:
            parts.append(e.tail)

    walk(el)
    # Source whitespace (including newlines) is layout only; <lb/> is the one real line break.
    return "\n".join(clean(x) for x in "".join(parts).split(LB)).strip()


def block_to_md(el, out: list[str]):
    tag = el.tag.replace(T, "")
    if tag in ("p", "dateline", "opener", "closer", "signed", "salute", "postscript"):
        t = text_without_notes(el)
        if t:
            out.append(f"*{t}*" if tag == "dateline" else t)
    elif tag == "list":
        for item in el.findall(f"{T}item"):
            t = text_without_notes(item)
            if t:
                out.append(f"- {t}")
    elif tag == "quote":
        t = text_without_notes(el)
        if t:
            out.append("> " + t.replace("\n", "\n> "))
    elif tag == "table":
        rows = []
        for row in el.findall(f".//{T}row"):
            rows.append([clean(text_without_notes(c)).replace("|", "/") for c in row.findall(f"{T}cell")])
        if rows and max(len(r) for r in rows) > 1:
            width = max(len(r) for r in rows)
            rows = [r + [""] * (width - len(r)) for r in rows]
            out.append("| " + " | ".join(rows[0]) + " |")
            out.append("|" + "---|" * width)
            out.extend("| " + " | ".join(r) + " |" for r in rows[1:])
        else:
            out.extend(" ".join(r) for r in rows if any(r))
    elif tag in ("div", "floatingText", "body", "postscript", "frus:attachment") or tag.endswith("attachment"):
        for c in el:
            block_to_md(c, out)
    elif tag in ("head", "note", "pb", "milestone"):
        return
    else:
        t = text_without_notes(el)
        if t:
            out.append(t)


def extract_volume(path: Path):
    vol = path.stem
    region, short = VOLUMES.get(vol, ("GLOBAL", vol))
    root = ET.parse(path).getroot()
    title_el = root.find(f".//{T}titleStmt/{T}title")
    vol_title = clean("".join(title_el.itertext())) if title_el is not None else vol
    year_guess = re.search(r"(\d{4})", vol).group(1)

    for d in root.iter(f"{T}div"):
        if d.get("type") != "document":
            continue
        n = d.get("n") or d.get(XML_ID, "").lstrip("d")
        doc_id = d.get(XML_ID) or f"d{n}"
        head = d.find(f"{T}head")
        if head is None:
            continue
        title = re.sub(r"^\d+\.\s*", "", text_without_notes(head)).replace("\n", " ")
        source_notes = [clean(text_without_notes(x)) for x in d.iter(f"{T}note") if x.get("type") == "source"]

        blocks: list[str] = []
        for c in d:
            block_to_md(c, blocks)
        if not blocks:
            continue

        date = d.get(f"{FRUS}doc-dateTime-min") or f"{year_guess}-01-01T00:00:00Z"
        body = "\n\n".join(blocks)
        if len(body) > MAX_BODY:
            body = body[:MAX_BODY].rsplit("\n", 1)[0] + "\n\n*[Document truncated here; see the source for the full text.]*"
        cite = f"*{vol_title}, Document {n}.*"
        if source_notes:
            cite += "\n\n**Source note:** " + " ".join(source_notes)[:1200]
        url = f"https://history.state.gov/historicaldocuments/{vol}/{doc_id}"

        compact = re.sub(r"^frus", "", vol).upper().replace("ED2", "")
        yield {
            "control_no": f"PUB-{compact}-{str(n).zfill(4)}",
            "title": title[:300] or f"Document {n}",
            "body": body + "\n\n---\n\n" + cite,
            "created_at": date,
            "region": region,
            "tags": [vol, short],
            "source": url,
        }


def main():
    args = sys.argv[1:]
    if len(args) < 2:
        print(__doc__)
        sys.exit(2)
    src, out = Path(args[0]), Path(args[1])
    sample_path, sample_n = None, 0
    if "--sample" in args:
        i = args.index("--sample")
        sample_path, sample_n = Path(args[i + 1]), int(args[i + 2])

    total = 0
    sample = []
    per_volume: dict[str, int] = {}
    with out.open("w", encoding="utf-8") as f:
        for path in sorted(src.glob("frus*.xml")):
            docs = list(extract_volume(path))
            per_volume[path.stem] = len(docs)
            for doc in docs:
                f.write(json.dumps(doc, ensure_ascii=False) + "\n")
            total += len(docs)
            if sample_n:
                step = max(1, len(docs) // max(1, sample_n // max(1, len(list(src.glob('frus*.xml'))))))
                sample.extend(d for d in docs[::step] if len(d["body"]) < 6000)
    for vol, n in per_volume.items():
        print(f"{n:6d}  {vol}")
    print(f"{total:6d}  documents → {out}")
    if sample_path:
        sample = sample[:sample_n]
        sample_path.write_text(json.dumps(sample, ensure_ascii=False, indent=0), encoding="utf-8")
        print(f"{len(sample):6d}  sample → {sample_path}")


if __name__ == "__main__":
    main()
