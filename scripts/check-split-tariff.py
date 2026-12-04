#!/usr/bin/env python3
"""Vérifie le barème split Climeo34 : 120 € puis 90 € par split supplémentaire.

Totaux : n=1 → 120, n=2 → 210, n=3 → 300, n=4 → 390.
Le script échoue si une ancienne référence tarifaire (140 / 230 / 320)
subsiste, ou si un chiffre hors tarif (CSS, images, diagnostic +30 €)
a été modifié dans les fichiers contrôlés.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXPECTED = {1: 120, 2: 210, 3: 300, 4: 390, 12: 1110}

STALE = [
    r"140 €",
    r"140€",
    r"140&nbsp;€",
    r"140 euros",
    r"230 €",
    r"230&nbsp;€",
    r"320 €",
    r"320&nbsp;€",
    r'"price": "140"',
    r'"price": "230"',
    r'"price": "320"',
    r"<strong>140</strong><span>€",
    r"<strong>230</strong><span>€",
    r"<strong>320</strong><span>€",
    r"140 \+ \((?:splitCount|nbSplits) - 1\) \* 90",
    r"\* 190",
    r"190 €",
    r"190€",
]

FORMULA_FILES = (
    "index.html",
    "apercu-vapeur.html",
    "apercu-vapeur-v2.html",
)
OFFER_FILES = (
    "nettoyage-clim-montpellier/index.html",
    "nettoyage-clim-carnon/index.html",
    "nettoyage-clim-palavas/index.html",
    "nettoyage-clim-la-grande-motte/index.html",
)
PRESERVED = {
    "index.html": (
        "padding: 120px",
        'content="1200"',
        "left:120%",
        "90 € TTC par split supplémentaire",
    ),
    "apercu-vapeur.html": ("+30 €", "90 € par split supplémentaire"),
    "apercu-vapeur-v2.html": ("+30 €", "90 € par split supplémentaire"),
}


def price(n: int) -> int:
    if n < 1:
        raise ValueError(n)
    return 120 + (n - 1) * 90


def site_texts() -> list[tuple[str, str]]:
    skip = {".git", "node_modules", ".claude"}
    found = []
    for path in ROOT.rglob("*"):
        if not path.is_file() or path.suffix not in {".html", ".txt", ".js", ".xml", ".md", ".json"}:
            continue
        if any(part in skip for part in path.parts):
            continue
        found.append((str(path.relative_to(ROOT)), path.read_text(encoding="utf-8")))
    return found


def main() -> int:
    errors: list[str] = []

    for n, total in EXPECTED.items():
        got = price(n)
        if got != total:
            errors.append(f"formule n={n}: {got} au lieu de {total}")

    texts = dict(site_texts())
    for rel, text in texts.items():
        for pat in STALE:
            for match in re.finditer(pat, text):
                line = text[: match.start()].count("\n") + 1
                errors.append(f"référence périmée {rel}:{line} /{pat}/")

    formula = re.compile(r"120 \+ \((splitCount|nbSplits) - 1\) \* 90")
    for rel in FORMULA_FILES:
        text = texts[rel]
        found = formula.findall(text)
        needed = ["nbSplits"]
        if rel != "apercu-vapeur.html":
            needed.append("splitCount")
        for name in needed:
            if name not in found:
                errors.append(f"formule {name} absente de {rel}")
        for n, total in ((1, 120), (2, 210), (3, 300), (4, 390)):
            for var in found:
                local = {var: n}
                got = eval(f"120 + ({var} - 1) * 90", {}, local)  # noqa: S307 — expression figée
                if got != total:
                    errors.append(f"{rel} {var} n={n} → {got}")

    for rel in OFFER_FILES:
        text = texts[rel]
        for amount in ("120", "210", "300"):
            token = f'"price": "{amount}"'
            if token not in text:
                errors.append(f"{rel} sans {token}")
            card = f"<strong>{amount}</strong><span>€</span>"
            if card not in text:
                errors.append(f"{rel} sans carte {card}")
        if "1 split : 120 € TTC, 2 splits : 210 € TTC, 3 splits : 300 € TTC" not in text:
            errors.append(f"{rel} FAQ/JSON-LD sans le trio 120/210/300")

    home = texts["index.html"]
    if 'id="calc-price">120 €' not in home or 'value="120 € TTC"' not in home:
        errors.append("calculateur d'accueil : valeur initiale différente de 120 €")
    if "210 € pour deux splits et 300 € pour trois splits" not in home:
        errors.append("accueil : totaux 2 et 3 splits absents")
    if "puis 90 € TTC par split supplémentaire" not in home and "90 € TTC par split supplémentaire" not in home:
        errors.append("accueil : le palier 90 € a disparu")

    blog = texts["blog/prix-entretien-climatisation-montpellier.html"]
    for snippet in (
        "120 € TTC pour le premier split puis 90 € TTC par split supplémentaire",
        "1 split : 120 € TTC",
        "2 splits : 210 € TTC",
        "3 splits : 300 € TTC",
    ):
        if snippet not in blog:
            errors.append(f"article prix sans {snippet!r}")

    for rel, snippets in PRESERVED.items():
        text = texts[rel]
        for snippet in snippets:
            if snippet not in text:
                errors.append(f"élément hors tarif perdu dans {rel}: {snippet!r}")

    if errors:
        print(f"{len(errors)} échec(s)")
        for err in errors:
            print(" -", err)
        return 1

    print("OK barème 120 + 90 × (n-1)")
    for n in (1, 2, 3, 4):
        print(f"  {n} split(s) = {price(n)} €")
    print(f"  {len(texts)} fichiers inspectés, aucune référence 140/230/320 € tarifaire")
    return 0


if __name__ == "__main__":
    sys.exit(main())
