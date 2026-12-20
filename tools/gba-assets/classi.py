"""Classe semantica dei metatile EM (prato, sentiero, albero, acqua...), da classi-metatile.json."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from metatile import Banks

SPEC = json.loads(Path(__file__).with_name("classi-metatile.json").read_text(encoding="utf-8"))
CLASSES: dict[str, dict] = SPEC["classi"]
BEHAVIORS = {int(k, 16): v for k, v in SPEC["comportamenti"].items()}
# Comportamenti che decidono la classe anche contro le eccezioni manuali: salti, porte, cascate, scale.
STRONG = {0x38, 0x39, 0x3B, 0x3E, 0x3F, 0x60, 0x61, 0x69, 0x13}
COLORS = {
    ".": (120, 200, 120), "'": (170, 220, 160), ",": (40, 120, 50), ":": (220, 200, 130), "s": (240, 225, 150), "p": (200, 200, 210),
    "t": (150, 100, 60), "g": (190, 160, 140), "*": (240, 130, 160), "c": (170, 170, 160), "~": (60, 110, 220), "w": (130, 180, 240),
    "|": (200, 230, 255), "T": (20, 80, 30), "B": (10, 50, 20), "^": (130, 90, 80), "R": (90, 70, 90), "o": (110, 110, 110),
    "v": (255, 150, 0), "<": (255, 110, 0), ">": (255, 190, 0), "#": (180, 140, 90), "H": (200, 60, 60),
    "D": (255, 255, 0), "X": (40, 30, 20), "S": (255, 255, 255), "=": (160, 160, 160), "_": (190, 150, 120),
    "W": (80, 55, 50), "L": (240, 70, 20),
}


def parse_ids(text: str) -> set[int]:
    out = set()
    for part in text.split():
        if "-" in part:
            a, b = part.split("-")
            out.update(range(int(a), int(b) + 1))
        else:
            out.add(int(part))
    return out


@lru_cache(maxsize=None)
def manual(bank: str) -> tuple[dict[int, str], str | None]:
    spec = SPEC["banchi"].get(bank, {})
    offset = 0 if bank in ("general", "building", "secret_base") else 512
    table = {}
    for cls, ids in spec.items():
        if cls in ("predefinito", "nota"):
            continue
        for i in parse_ids(ids):
            table[i if i >= 512 or offset == 0 else i + offset] = cls
    return table, spec.get("predefinito")


def label(banks: Banks, mid: int) -> str:
    bank = banks.primary if mid < 512 else banks.secondary
    table, default = manual(bank)
    b = banks.behavior(mid)
    if b in STRONG:
        return BEHAVIORS[b]
    if mid in table:
        return table[mid]
    if b in BEHAVIORS:
        return BEHAVIORS[b]
    if default:
        return default
    return "." if mid < 512 else "H"


def passable(cls: str) -> bool:
    return CLASSES[cls]["passabile"]
