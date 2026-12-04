#!/usr/bin/env python3
"""
Build the xcool study pack from the lecture documents.

The generated pack is consumed in two ways:
  1. www/js/data/content.generated.js is bundled into the app (offline-first).
  2. www/content/pack.json + manifest.json are published to GitHub Pages so
     installed apps can pull content updates without reinstalling.

Usage:
    python3 tools/build_content.py
    python3 tools/build_content.py --root . --out exam-prep-app/www
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone
from typing import Iterable

try:
    import docx  # python-docx
except ImportError:  # pragma: no cover
    docx = None

try:
    import fitz  # PyMuPDF
except ImportError:  # pragma: no cover
    try:
        import pymupdf as fitz  # type: ignore
    except ImportError:
        fitz = None


# ---------------------------------------------------------------------------
# Course configuration
# ---------------------------------------------------------------------------

COURSES = [
    {
        "id": "security",
        "title": "Computer & Information Security",
        "code": "CSC 409",
        "short": "Security",
        "icon": "shield",
        "color": "#4f7cff",
        "files": ["CSC 409 cOMPUTER AND INFORMATION SECURITY 2 Credit Units.docx"],
        "kind": "docx-units",
        "units": [
            ("Definition of Information Security", "Definition of Information Security"),
            ("Security Policy & Security Models", "2. Concept of Security Policy and Models"),
            ("Principles of a Secured System", "Tenets/Principles of a Secured System"),
            ("Forms of Security Attacks", "Forms of Security Attacks"),
            ("Overview of Cryptography", "Overview of Cryptography"),
            ("Digital Signatures & Authentication", "Digital Signature and Authentication Protocols"),
            ("Network Security", "Network Security"),
            ("Cybersecurity & Cybercrime", "Concept of Cybersecurity and Cybercrime"),
            ("Authentication Applications: Kerberos", "Kerberos"),
            ("IP Security (IPSec)", "IP Security (IPSec)"),
            ("Web Security: SSL & TLS", "Web Security (SSL, TLS, etc.)"),
            ("Firewalls", "Firewalls"),
            ("Design of Trusted Systems", "Design of Trusted Systems"),
            ("Viruses, Worms & Intruders", "Viruses, Worms, and Intruders"),
        ],
    },
    {
        "id": "artificial-intelligence",
        "title": "Artificial Intelligence",
        "code": "AI",
        "short": "AI",
        "icon": "cpu",
        "color": "#9b6bff",
        "files": ["Lecture Manual on AI.docx"],
        "kind": "docx-units",
        "units": [
            ("Introduction to Artificial Intelligence", "1. Introduction to Artificial Intelligence"),
            ("History & Evolution of AI", "2. History and Evolution of AI"),
            ("Characteristics of AI", "3. Characteristics of Artificial Intelligence"),
            ("Types of Artificial Intelligence", "4. Types of Artificial Intelligence"),
            ("Branches of Artificial Intelligence", "5. Branches of Artificial Intelligence"),
            ("Applications of AI", "6. Applications of Artificial Intelligence"),
            ("Benefits & Challenges of AI", "7. Benefits of Artificial Intelligence"),
            ("Ethics in Artificial Intelligence", "9. Ethical Issues in AI"),
            ("Intelligent Agents", "2. Concept of an Intelligent Agent"),
            ("Search & Problem Solving", "2. What is a Search Problem?"),
            ("AI Program Structures", "2. What Are AI Program Structures?"),
            ("Semantic Networks", "2. What is a Semantic Network?"),
            ("Frames, NLP & Expert Systems", "2. What are Frames?"),
        ],
    },
    {
        "id": "computer-networks",
        "title": "Computer Networks",
        "code": "CSC 407",
        "short": "Networks",
        "icon": "network",
        "color": "#0ea5e9",
        "files": ["FUOYE_Gloria400+.pdf"],
        "kind": "pdf-chunks",
        "max_lessons": 18,
    },
    {
        "id": "compilers",
        "title": "Compiler Construction",
        "code": "CSC 403",
        "short": "Compilers",
        "icon": "code",
        "color": "#f59e0b",
        "files": ["PRINCIPLES OF COMPILER CONSTRUCTION 2.0.pdf"],
        "kind": "pdf-chunks",
        "max_lessons": 16,
    },
    {
        "id": "queueing",
        "title": "Queueing Theory",
        "code": "CSC 4xx",
        "short": "Queues",
        "icon": "activity",
        "color": "#ec4899",
        "files": ["queuing_formulas.pdf", "QUEUE.docx"],
        "kind": "mixed",
        "max_lessons": 8,
    },
    {
        "id": "systems-models-simulation",
        "code": "SMS 401",
        "title": "Systems, Models, and Simulation",
        "short": "Systems",
        "icon": "cpu",
        "color": "#14b8a6",
        "files": ["INTRODUCTION TO SYSTEMS.docx"],
        "kind": "mixed",
        "max_lessons": 20,
    },
]

RAIL_COLORS = ["#4f7cff", "#9b6bff", "#0ea5e9", "#f59e0b", "#ec4899", "#14b8a6"]
STOPWORDS = {
    "the", "is", "are", "was", "were", "be", "been", "being", "a", "an", "and",
    "or", "of", "to", "in", "for", "on", "with", "as", "by", "at", "from", "that",
    "this", "it", "its", "which", "will", "can", "has", "have", "had", "not",
    "but", "also", "such", "into", "than", "then", "when", "what", "how", "why",
    "if", "we", "you", "they", "he", "she", "i", "our", "their", "his", "her",
    "may", "one", "two", "three", "all", "any", "each", "other", "some", "more",
    "most", "very", "these", "those", "there", "where", "who", "whom", "would",
    "could", "should", "about", "between", "through", "during", "before", "after",
}


# ---------------------------------------------------------------------------
# Text extraction
# ---------------------------------------------------------------------------

def extract_docx(path: str) -> list[str]:
    if docx is None:
        raise RuntimeError("python-docx is required. Run: pip install -r tools/requirements.txt")
    document = docx.Document(path)
    out: list[str] = []
    for p in document.paragraphs:
        text = clean_text(p.text)
        if text:
            out.append(text)
    return out


def clean_text(text: str) -> str:
    text = text.replace("\u00a0", " ").replace("\u0000", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\s*\n\s*", " ", text)
    return text.strip()


def extract_pdf(path: str) -> list[str]:
    if fitz is None:
        raise RuntimeError("PyMuPDF is required. Run: pip install -r tools/requirements.txt")
    document = fitz.open(path)
    paragraphs: list[str] = []
    for page in document:
        raw = page.get_text("text")
        # PDF line-wrapping: a blank line is a paragraph, a single newline is not.
        blocks = re.split(r"\n\s*\n", raw)
        for block in blocks:
            text = clean_text(block)
            if not text:
                continue
            # Skip page furniture / tiny lines
            if len(text) < 25 and not re.match(r"^(chapter|unit|section|\d+(\.\d+)*\s)", text, re.I):
                continue
            if re.match(r"^page\s+\d+(\s+of\s+\d+)?$", text, re.I):
                continue
            paragraphs.append(text)
    return paragraphs


def extract_text(path: str) -> list[str]:
    ext = os.path.splitext(path)[1].lower()
    if ext == ".docx":
        return extract_docx(path)
    if ext == ".pdf":
        return extract_pdf(path)
    raise RuntimeError(f"Unsupported source file: {path}")


# ---------------------------------------------------------------------------
# Segmentation
# ---------------------------------------------------------------------------

def find_marker(paragraphs: list[str], marker: str, start: int = 0) -> int:
    target = marker.strip().lower()

    def norm(s: str) -> str:
        return re.sub(r"\s+", " ", s.strip().lower())

    for i in range(start, len(paragraphs)):
        p = norm(paragraphs[i])
        if p == target or p.startswith(target) or target in p:
            return i
    return -1


def chunk_paragraphs(paragraphs: list[str], target_chars: int = 2600, max_lessons: int = 3) -> list[list[str]]:
    """Group paragraphs into lesson-sized chunks without splitting sentences."""
    paragraphs = [p for p in paragraphs if len(p) >= 30]
    if not paragraphs:
        return []
    # If there is a huge wall of text, split it into sentence-ish pieces.
    expanded: list[str] = []
    for p in paragraphs:
        if len(p) > 1800:
            sentences = re.split(r"(?<=[.!?])\s+", p)
            buf = ""
            for s in sentences:
                if len(buf) + len(s) > 1100 and buf:
                    expanded.append(buf.strip())
                    buf = s
                else:
                    buf += " " + s
            if buf.strip():
                expanded.append(buf.strip())
        else:
            expanded.append(p)

    total = sum(len(p) for p in expanded)
    wanted = max(1, min(max_lessons, round(total / target_chars) or 1))
    per = max(1, round(len(expanded) / wanted))
    chunks: list[list[str]] = []
    for i in range(0, len(expanded), per):
        chunk = expanded[i:i + per]
        if chunk:
            chunks.append(chunk)
    # Merge tiny tail chunks.
    while len(chunks) > 1 and sum(len(p) for p in chunks[-1]) < 500:
        chunks[-2].extend(chunks.pop())
    return chunks


def looks_like_heading(text: str) -> bool:
    t = text.strip()
    if len(t) < 4 or len(t) > 95:
        return False
    if t.endswith((".", ",", ";", ":", "?", "!")):
        return False
    if re.search(r"[=+*/<>]", t):
        return False
    if re.match(r"^(figure|fig\.?|table|s/n|source|note|example)\b", t, re.I):
        return False
    if re.match(r"^\d+(\.\d+)*[\)\s.-]*$", t):
        return False
    if re.match(r"^\d+(\.\d+)*[\)\s.-]", t):
        return True
    if t.isupper() and 2 <= len(t.split()) <= 10:
        return True
    words = t.split()
    if len(words) <= 12 and sum(1 for w in words if w[:1].isupper()) >= max(2, len(words) - 2):
        return True
    return False


def clean_title(text: str) -> str:
    t = re.sub(r"^\d+(\.\d+)*[\).\s-]+", "", text.strip())
    t = re.sub(r"^(S/N|Table|Figure)\b[^A-Za-z]*", "", t, flags=re.I)
    t = t.strip(" \t-–—:.,;")
    if len(t) > 78:
        t = t[:75].rsplit(" ", 1)[0] + "…"
    return t


def make_title(paras: list[str], fallback: str) -> str:
    for p in paras[:8]:
        if looks_like_heading(p):
            title = clean_title(p)
            if len(title) >= 6:
                return title
    first = re.split(r"(?<=[.!?])\s+", paras[0])[0]
    first = clean_title(re.sub(r"^\W+", "", first))
    if len(first) > 74:
        first = first[:71].rsplit(" ", 1)[0] + "…"
    return first or fallback


# ---------------------------------------------------------------------------
# Question / flashcard generation
# ---------------------------------------------------------------------------

def split_sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if len(s.strip()) > 20]


def tokenize(text: str) -> list[str]:
    return [w for w in re.findall(r"[a-z][a-z'-]{2,}", text.lower()) if w not in STOPWORDS]


def keywords(text: str, limit: int = 14) -> list[str]:
    freq: dict[str, int] = {}
    for w in tokenize(text):
        freq[w] = freq.get(w, 0) + 1
    # Capitalised phrases are likely named concepts.
    for phrase in re.findall(r"\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\b", text):
        key = phrase.lower()
        if key not in STOPWORDS and len(key.split()) <= 3:
            freq[key] = freq.get(key, 0) + 2
    ordered = sorted(freq.items(), key=lambda kv: (-kv[1], kv[0]))
    return [k for k, _ in ordered[:limit]]


def extract_definitions(text: str) -> list[dict[str, str]]:
    definitions: list[dict[str, str]] = []
    for sentence in split_sentences(text):
        m = re.match(r"^(.{2,55}?)\s+(?:is|are)\s+(?:defined as|known as|called)?\s*(.{15,220})", sentence, re.I)
        if not m:
            m = re.match(r"^(.{2,55}?)\s*[:\u2014\u2013]\s*(.{15,220})", sentence)
        if not m:
            continue
        term = re.sub(r"^[^A-Za-z0-9]+", "", m.group(1)).strip()
        term = re.sub(r"^(the|a|an|this|that|these|those|it|they|we|there|such)\s+", "", term, flags=re.I)
        term = re.sub(r"\s+", " ", term).strip(" \t.,;:?!")
        definition = m.group(2).strip().rstrip(".")
        if not term or len(term.split()) > 7 or len(definition) < 15:
            continue
        if term.lower() in STOPWORDS:
            continue
        if re.match(r"^(figure|fig|table|s/n|source|note|example|chapter|unit)\b", term, re.I):
            continue
        if re.match(r"^(ensures?|refers?|means?|includes?|consists?|allows?|provides?|protects?|defines?|describes?|uses?|called)\b", term, re.I):
            continue
        if re.search(r"\b(definition|defined as|refers to)\b", term, re.I):
            continue
        if re.fullmatch(r"[A-Z0-9 .()-]{2,12}", term):
            continue
        definitions.append({"term": term[:60], "def": definition[:220]})
    # Deduplicate by term.
    seen: set[str] = set()
    out: list[dict[str, str]] = []
    for d in definitions:
        key = d["term"].lower()
        if key not in seen:
            seen.add(key)
            out.append(d)
    return out


def make_cards(paras: list[str], title: str, defs: list[dict[str, str]], kws: list[str]) -> list[dict[str, str]]:
    cards: list[dict[str, str]] = []
    if defs:
        for d in defs[:2]:
            cards.append({"front": f"What is {d['term']}?", "back": d["def"]})
            cards.append({"front": d["term"], "back": d["def"]})
    sentences = split_sentences(" ".join(paras))
    sentences = [s for s in sentences if 45 <= len(s) <= 240]
    for s in sentences[:3]:
        kw = next((k for k in kws if re.search(r"\b" + re.escape(k) + r"\b", s, re.I)), None)
        if kw and s.lower().count(kw.lower()) == 1:
            front = re.sub(r"\b" + re.escape(kw) + r"\b", "____", s, count=1, flags=re.I)
            cards.append({"front": front, "back": s})
        else:
            cards.append({"front": f"Key idea: {title}", "back": s})
        if len(cards) >= 4:
            break
    if not cards:
        cards.append({"front": f"Key idea: {title}", "back": paras[0][:260]})
    # Deduplicate and keep 2-4 cards.
    seen: set[str] = set()
    unique: list[dict[str, str]] = []
    for c in cards:
        key = c["front"].lower()[:70]
        if key not in seen:
            seen.add(key)
            unique.append(c)
    return unique[:4]


def make_questions(paras: list[str], lesson_id: str, defs: list[dict[str, str]], kws: list[str], title: str = "") -> list[dict]:
    text = " ".join(paras)
    sentences = [s for s in split_sentences(text) if 35 <= len(s) <= 260]
    questions: list[dict] = []

    # 1. Definition multiple-choice.
    if defs:
        d = defs[0]
        answer = d["def"][:150]
        distractors = [x["def"][:150] for x in defs[1:] if x["def"][:150] != answer]
        if len(distractors) < 3:
            for s in sentences:
                if s[:150] not in distractors and s[:150] != answer:
                    distractors.append(s[:150])
                if len(distractors) >= 3:
                    break
        distractors = list(dict.fromkeys(distractors))[:3]
        while len(distractors) < 3:
            distractors.append("A statement that is not supported by the material")
        options = [answer] + distractors
        # Stable rotation keeps the answer from always being first.
        shift = int(hashlib.sha1((lesson_id + d["term"]).encode()).hexdigest()[:2], 16) % 4
        options = options[shift:] + options[:shift]
        questions.append({
            "type": "mc",
            "q": f"What is {d['term']}?",
            "options": options,
            "answer": options.index(answer),
            "explain": f"{d['term']}: {d['def']}",
        })

    # 2. Fill in the blank with a key term.
    for kw in kws[:6]:
        if len(kw) < 4 or " " in kw:
            continue
        for s in sentences:
            if re.search(r"\b" + re.escape(kw) + r"\b", s, re.I) and s.lower().count(kw.lower()) == 1:
                blanked = re.sub(r"\b" + re.escape(kw) + r"\b", "____", s, count=1, flags=re.I)
                questions.append({
                    "type": "fill",
                    "q": blanked,
                    "accept": [kw, kw.lower(), kw.capitalize()],
                    "explain": f"Answer: {kw}. {s[:180]}",
                })
                break
        if len(questions) >= 2:
            break

    # 3. True/False using a sourced statement.
    tf_sentences = [s for s in sentences if 50 <= len(s) <= 190]
    if tf_sentences:
        s = tf_sentences[0]
        questions.append({
            "type": "tf",
            "q": s,
            "answer": True,
            "explain": "This statement is directly supported by the material.",
        })
        # A false variant is built from a second statement by swapping one key term.
        if len(tf_sentences) > 1 and kws:
            s2 = tf_sentences[1]
            swap = next((k for k in kws if re.search(r"\b" + re.escape(k) + r"\b", s2, re.I)), None)
            other = next((k for k in kws if k != swap and " " not in k), None)
            if swap and other:
                altered = re.sub(r"\b" + re.escape(swap) + r"\b", other, s2, count=1, flags=re.I)
                if altered != s2:
                    questions.append({
                        "type": "tf",
                        "q": altered,
                        "answer": False,
                        "explain": f"Not quite — the material refers to {swap}, not {other}.",
                    })

    # 4. Matching, when there are enough definitions.
    if len(defs) >= 3:
        pairs = [[d["term"], d["def"][:90]] for d in defs[:4]]
        questions.append({
            "type": "match",
            "pairs": pairs,
            "explain": "Match each term to the definition used in the material.",
        })

    # 5. A second definition MC if we still need volume.
    if len(questions) < 4 and len(defs) >= 2:
        d = defs[1]
        answer = d["def"][:140]
        distractors = [x["def"][:140] for x in defs if x is not d][:3]
        while len(distractors) < 3:
            distractors.append("None of the statements above")
        options = [answer] + distractors
        questions.append({
            "type": "mc",
            "q": f"Which statement best defines {d['term']}?",
            "options": options,
            "answer": 0,
            "explain": f"{d['term']}: {d['def']}",
        })

    # 6. Fallbacks: make sure every lesson is playable. Short sections can
    # otherwise end up with a single question.
    if len(questions) < 3:
        fallback_terms = [k for k in kws if len(k) >= 4 and " " not in k][:5]
        for kw in fallback_terms:
            for s in sentences:
                if re.search(r"\b" + re.escape(kw) + r"\b", s, re.I) and s.lower().count(kw.lower()) == 1:
                    blanked = re.sub(r"\b" + re.escape(kw) + r"\b", "____", s, count=1, flags=re.I)
                    questions.append({
                        "type": "fill",
                        "q": blanked,
                        "accept": [kw, kw.lower(), kw.capitalize()],
                        "explain": f"Answer: {kw}. {s[:180]}",
                    })
                    break
            if len(questions) >= 3:
                break
    if len(questions) < 3:
        for s in tf_sentences[1:4]:
            questions.append({
                "type": "tf",
                "q": s,
                "answer": True,
                "explain": "This statement is directly supported by the material.",
            })
            if len(questions) >= 3:
                break
    if len(questions) < 3 and sentences:
        # A last-resort comprehension check that is always fair: which topic
        # does this lesson introduce? The correct choice is the lesson title.
        options = [title] + [k.title() for k in kws[:3] if k.title() != title]
        while len(options) < 4:
            options.append("A topic not covered here")
        options = list(dict.fromkeys(options))[:4]
        if title in options:
            questions.append({
                "type": "mc",
                "q": "Which topic does this lesson introduce?",
                "options": options,
                "answer": options.index(title),
                "explain": f"This lesson introduces {title}.",
            })

    # Deduplicate by question text and cap at 6.
    seen: set[str] = set()
    out: list[dict] = []
    for q in questions:
        key = (q.get("q") or str(q.get("pairs", ""))).lower()[:90]
        if key not in seen:
            seen.add(key)
            out.append(q)
    if not out:
        out.append({
            "type": "tf",
            "q": f"This lesson covers {lesson_id.replace('-', ' ')}.",
            "answer": True,
            "explain": "Open the lesson reader to review the material.",
        })
    return out[:6]


def build_lesson(lesson_id: str, title: str, paras: list[str], order: int) -> tuple[dict, dict]:
    text = " ".join(paras)
    defs = extract_definitions(text)
    kws = keywords(text, 14)
    if not kws:
        kws = keywords(title, 6)
    cards = make_cards(paras, title, defs, kws)
    questions = make_questions(paras, lesson_id, defs, kws, title)
    lesson = {
        "id": lesson_id,
        "title": title,
        "cards": cards,
        "questions": questions,
    }
    reader = {
        "id": "r-" + lesson_id,
        "course": "",  # filled by caller
        "title": title,
        "paras": paras,
        "order": order,
    }
    return lesson, reader


def build_course_from_units(cfg: dict, all_paras: list[str]) -> tuple[dict, list[dict]]:
    units_cfg = cfg.get("units") or []
    # Locate each marker once, in order.
    positions: list[tuple[str, int]] = []
    cursor = 0
    for title, marker in units_cfg:
        idx = find_marker(all_paras, marker, cursor)
        if idx < 0:
            print(f"  ! marker not found in {cfg['id']}: {marker!r}", file=sys.stderr)
            continue
        positions.append((title, idx))
        cursor = idx + 1
    if not positions:
        # Fallback: chunk the whole doc.
        return build_course_from_pdf_chunks(cfg, all_paras, max_lessons=cfg.get("max_lessons", 14))

    # Ensure sorted and de-duplicated.
    positions.sort(key=lambda x: x[1])
    dedup: list[tuple[str, int]] = []
    for title, idx in positions:
        if dedup and idx <= dedup[-1][1]:
            continue
        dedup.append((title, idx))
    positions = dedup

    units: list[dict] = []
    reader_entries: list[dict] = []
    order = 0
    for ui, (title, start) in enumerate(positions):
        end = positions[ui + 1][1] if ui + 1 < len(positions) else len(all_paras)
        body = all_paras[start + 1:end]
        # Drop the marker itself, course-code headers and tiny leftovers.
        body = [
            p for p in body
            if p and p.strip().lower() != title.lower()
            and not re.match(r"^CSC\s*\d{3}\b", p.strip(), re.I)
        ]
        chunks = chunk_paragraphs(body, target_chars=2500, max_lessons=3)
        if not chunks:
            continue
        unit = {"id": f"{cfg['id']}-u{ui + 1}", "title": title, "lessons": []}
        for ci, chunk in enumerate(chunks):
            lesson_id = f"{cfg['id']}-u{ui + 1}-l{ci + 1}"
            lesson_title = make_title(chunk, f"{title} — Part {ci + 1}")
            if len(lesson_title.split()) > 9 or lesson_title.endswith("…"):
                lesson_title = title if ci == 0 else f"{title} — Part {ci + 1}"
            if len(chunks) > 1 and ci > 0:
                lesson_title = f"{title} — Part {ci + 1}"
            lesson, reader = build_lesson(lesson_id, lesson_title, chunk, order)
            unit["lessons"].append(lesson)
            reader["course"] = cfg["title"]
            reader_entries.append(reader)
            order += 1
        units.append(unit)

    course = wrap_course(cfg, units)
    return course, reader_entries


def best_heading(paras: list[str]) -> str:
    candidates: list[tuple[int, str]] = []
    for p in paras[:18]:
        if looks_like_heading(p):
            title = clean_title(p)
            if 6 <= len(title) <= 80 and not re.match(r"^\d+(\.\d+)*$", title):
                score = 0
                words = title.split()
                if 2 <= len(words) <= 10:
                    score += 2
                if any(ch.isupper() for ch in title):
                    score += 1
                if len(title) <= 55:
                    score += 1
                candidates.append((score, title))
    if not candidates:
        return ""
    candidates.sort(key=lambda x: (-x[0], len(x[1])))
    return candidates[0][1]


def build_course_from_pdf_chunks(cfg: dict, all_paras: list[str], max_lessons: int = 16) -> tuple[dict, list[dict]]:
    cleaned = [p for p in all_paras if len(p) >= 40]
    chunks = chunk_paragraphs(cleaned, target_chars=3200, max_lessons=max_lessons)
    units: list[dict] = []
    reader_entries: list[dict] = []
    order = 0
    per_unit = 3
    for ui in range(0, len(chunks), per_unit):
        group = chunks[ui:ui + per_unit]
        unit = {"id": f"{cfg['id']}-u{ui // per_unit + 1}", "title": "", "lessons": []}
        unit_heading = best_heading([p for c in group for p in c])
        unit["title"] = unit_heading or f"{cfg['title']} — Unit {ui // per_unit + 1}"
        for ci, chunk in enumerate(group):
            lesson_id = f"{cfg['id']}-u{ui // per_unit + 1}-l{ci + 1}"
            title = make_title(chunk, f"{cfg['title']} — Part {order + 1}")
            if ci > 0:
                title = f"{unit['title']} — Part {ci + 1}"
            lesson, reader = build_lesson(lesson_id, title, chunk, order)
            unit["lessons"].append(lesson)
            reader["course"] = cfg["title"]
            reader_entries.append(reader)
            order += 1
        units.append(unit)
    course = wrap_course(cfg, units)
    return course, reader_entries


def build_mixed_course(cfg: dict, doc_paras: list[list[str]]) -> tuple[dict, list[dict]]:
    # Generic fallback for mixed sources.
    units: list[dict] = []
    reader_entries: list[dict] = []
    order = 0
    all_lessons: list[dict] = []

    for source_index, paras in enumerate(doc_paras):
        if source_index == 0:
            chunks = chunk_paragraphs(paras, target_chars=2800, max_lessons=cfg.get("max_lessons", 8))
            for ci, chunk in enumerate(chunks):
                lesson_id = f"{cfg['id']}-u1-l{ci + 1}"
                title = make_title(chunk, f"Queueing Fundamentals — Part {ci + 1}")
                lesson, reader = build_lesson(lesson_id, title, chunk, order)
                reader["course"] = cfg["title"]
                all_lessons.append(lesson)
                reader_entries.append(reader)
                order += 1
        else:
            questions = [p for p in paras if p.endswith("?") or re.match(r"^\d+[\.\)]", p)]
            if not questions:
                continue
            mid = max(1, len(questions) // 2)
            for gi, group in enumerate([questions[:mid], questions[mid:]]):
                lesson_id = f"{cfg['id']}-u2-l{gi + 1}"
                title = "Exam Practice Questions" if gi == 0 else "Exam Practice Questions — Part 2"
                cards = [{"front": q, "back": "Plan your answer using the queueing formulas: arrival rate λ, service rate μ, utilisation ρ = λ/μ, and Little's Law L = λW."} for q in group[:6]]
                qs: list[dict] = []
                for src in all_lessons[:2]:
                    qs.extend(src["questions"][:3])
                lesson = {"id": lesson_id, "title": title, "cards": cards, "questions": qs[:6]}
                all_lessons.append(lesson)
                reader_entries.append({
                    "id": "r-" + lesson_id,
                    "course": cfg["title"],
                    "title": title,
                    "paras": group,
                    "order": order,
                })
                order += 1

    for ui in range(0, len(all_lessons), 3):
        group = all_lessons[ui:ui + 3]
        units.append({
            "id": f"{cfg['id']}-u{ui // 3 + 1}",
            "title": group[0]["title"],
            "lessons": group,
        })
    course = wrap_course(cfg, units)
    return course, reader_entries


def extract_pdf_pages(path: str) -> list[str]:
    if fitz is None:
        raise RuntimeError("PyMuPDF is required. Run: pip install -r tools/requirements.txt")
    document = fitz.open(path)
    pages: list[str] = []
    for page in document:
        pages.append(clean_text(page.get_text("text")))
    return pages


def build_queueing_course(cfg: dict, root: str) -> tuple[dict, list[dict]]:
    """Curated queueing course: formulas PDF pages + question bank."""
    pdf_path = os.path.join(root, cfg["files"][0])
    pages = extract_pdf_pages(pdf_path) if os.path.exists(pdf_path) else []
    groups: list[tuple[str, list[str]]] = []
    if len(pages) >= 3:
        # Page 1 is the TOC; drop it.
        groups = [
            ("Notation & Queue Measures", [pages[1], pages[2]]),
            ("Little's Law & Basic Formulas", [pages[3], pages[4]]),
            ("Single-Server Queues & Worked Examples", [pages[5], pages[6]]),
            ("Multiple-Server Queues", [pages[7], pages[8] if len(pages) > 8 else ""]),
        ]
    units: list[dict] = []
    reader_entries: list[dict] = []
    order = 0
    core_lessons: list[dict] = []

    formula_cards = {
        0: [
            {"front": "Arrival rate (λ)", "back": "Mean number of arrivals per unit time. λ = 1 / E[inter-arrival time]."},
            {"front": "Service rate (μ)", "back": "Mean number of customers served per unit time. μ = 1 / E[service time]."},
            {"front": "Utilisation (ρ)", "back": "ρ = λ / (cμ). It is the probability the server is busy and the proportion of time it is busy."},
            {"front": "Kendall notation A/B/c/K", "back": "A = inter-arrival distribution, B = service distribution, c = number of servers, K = system capacity (∞ if omitted)."},
        ],
        1: [
            {"front": "Little's Law", "back": "L = λW (system) and Lq = λWq (queue)."},
            {"front": "Time in system", "back": "W = Wq + 1/μ. The mean wait in the system is queue wait plus service time."},
            {"front": "M/M/1 queue", "back": "One server, exponential inter-arrival and service times. ρ = λ/μ."},
            {"front": "M/M/1: probability of zero customers", "back": "P0 = 1 − ρ."},
        ],
        2: [
            {"front": "M/M/1: mean queue length", "back": "Lq = ρ² / (1 − ρ)."},
            {"front": "M/M/1: mean number in system", "back": "L = ρ / (1 − ρ)."},
            {"front": "M/M/1: mean queue wait", "back": "Wq = λ / [μ(μ − λ)]."},
            {"front": "M/M/1: mean time in system", "back": "W = 1 / (μ − λ)."},
        ],
        3: [
            {"front": "M/M/c: utilisation", "back": "ρ = λ / (cμ). The queue is stable when ρ < 1."},
            {"front": "M/M/c: probability of zero customers", "back": "P0 = [ Σ(cρ)^m/m! for m=0..c−1 + (cρ)^c/(c!(1−ρ)) ]⁻¹."},
            {"front": "M/M/c: mean queue length", "back": "Lq = P0 (cρ)^c ρ / [c!(1 − ρ)²]."},
        ],
    }

    for gi, (title, page_texts) in enumerate(groups):
        text = " ".join(t for t in page_texts if t)
        combined = "\n\n".join(t for t in page_texts if t)
        paras = [p.strip() for p in re.split(r"\n\s*\n", combined) if len(p.strip()) > 30]
        if not paras:
            paras = [text] if text else []
        if not paras:
            continue
        lesson_id = f"{cfg['id']}-u1-l{gi + 1}"
        lesson, reader = build_lesson(lesson_id, title, paras, order)
        lesson["cards"] = (formula_cards.get(gi, []) + lesson["cards"])[:6]
        core_lessons.append(lesson)
        reader["course"] = cfg["title"]
        reader_entries.append(reader)
        order += 1

    if core_lessons:
        units.append({
            "id": f"{cfg['id']}-u1",
            "title": "Queueing Fundamentals",
            "lessons": core_lessons,
        })

    # Question bank from QUEUE.docx.
    questions_path = os.path.join(root, "QUEUE.docx")
    practice_paras: list[str] = []
    if os.path.exists(questions_path):
        try:
            practice_paras = [p for p in extract_docx(questions_path) if p]
        except Exception:
            practice_paras = []

    # Worked-answer practice questions (derived from the questions in QUEUE.docx).
    numeric_questions = [
        {
            "type": "mc",
            "q": "Customers arrive at 9 per hour and are served at 10 per hour. What is the utilisation factor ρ?",
            "options": ["0.90", "0.10", "1.11", "9.00"],
            "answer": 0,
            "explain": "ρ = λ/μ = 9/10 = 0.90.",
        },
        {
            "type": "mc",
            "q": "With λ = 9/hour and μ = 10/hour in an M/M/1 queue, what is the probability the system is empty?",
            "options": ["0.10", "0.90", "0.81", "0.09"],
            "answer": 0,
            "explain": "P0 = 1 − ρ = 1 − 0.90 = 0.10.",
        },
        {
            "type": "fill",
            "q": "With λ = 9/hour and μ = 10/hour, the average number in the system is L = ____ customers.",
            "accept": ["9", "9.0", "nine"],
            "explain": "L = ρ/(1 − ρ) = 0.9/0.1 = 9 customers.",
        },
        {
            "type": "mc",
            "q": "A single-server queue has mean inter-arrival time 10 minutes and mean service time 8 minutes. What is the mean wait in the queue?",
            "options": ["32 minutes", "8 minutes", "40 minutes", "3.2 minutes"],
            "answer": 0,
            "explain": "λ = 6/hour, μ = 7.5/hour. Wq = λ/[μ(μ−λ)] = 0.533 hour = 32 minutes.",
        },
        {
            "type": "mc",
            "q": "A cashier serves 20 customers per hour with exponentially distributed service time. What is the probability service takes more than 10 minutes?",
            "options": ["e^(−10/3) ≈ 0.036", "1 − e^(−10/3) ≈ 0.964", "0.50", "0.20"],
            "answer": 0,
            "explain": "Mean service time = 1/20 hour = 3 minutes. P(T > 10) = e^(−10/3).",
        },
        {
            "type": "tf",
            "q": "Kendall notation A/B/c/K uses c for the number of servers and K for system capacity.",
            "answer": True,
            "explain": "A and B describe inter-arrival and service distributions; c is server count; K is capacity.",
        },
    ]
    if practice_paras:
        practice_cards = [
            {"front": q, "back": "Use λ, μ, ρ = λ/μ and Little's Law. Work the arithmetic, then check the formula lesson."}
            for q in practice_paras[:8]
        ]
        practice_lesson = {
            "id": f"{cfg['id']}-u2-l1",
            "title": "Exam Practice Questions",
            "cards": practice_cards,
            "questions": numeric_questions,
        }
        units.append({
            "id": f"{cfg['id']}-u2",
            "title": "Exam Practice",
            "lessons": [practice_lesson],
        })
        reader_entries.append({
            "id": "r-" + practice_lesson["id"],
            "course": cfg["title"],
            "title": practice_lesson["title"],
            "paras": practice_paras,
            "order": order,
        })

    course = wrap_course(cfg, units)
    return course, reader_entries


def wrap_course(cfg: dict, units: list[dict]) -> dict:
    lesson_count = sum(len(u["lessons"]) for u in units)
    question_count = sum(len(l["questions"]) for u in units for l in u["lessons"])
    return {
        "id": cfg["id"],
        "title": cfg["title"],
        "code": cfg["code"],
        "short": cfg["short"],
        "icon": cfg["icon"],
        "color": cfg["color"],
        "big": f"{lesson_count} lessons · {question_count} questions · offline study pack",
        "units": units,
        "source": "built-in",
    }


# ---------------------------------------------------------------------------
# Build + output
# ---------------------------------------------------------------------------

def build(root: str, out_dir: str) -> dict:
    courses: list[dict] = []
    reader: list[dict] = []
    warnings: list[str] = []

    for cfg in COURSES:
        print(f"• {cfg['title']}")
        sources: list[list[str]] = []
        for rel in cfg["files"]:
            path = os.path.join(root, rel)
            if not os.path.exists(path):
                warnings.append(f"Missing source: {rel}")
                print(f"  ! missing {rel}", file=sys.stderr)
                sources.append([])
                continue
            try:
                paras = extract_text(path)
                print(f"  {rel}: {len(paras)} paragraphs")
                sources.append(paras)
            except Exception as exc:  # pragma: no cover
                warnings.append(f"{rel}: {exc}")
                print(f"  ! {rel}: {exc}", file=sys.stderr)
                sources.append([])

        if cfg["kind"] == "docx-units":
            if not sources or not sources[0]:
                continue
            course, entries = build_course_from_units(cfg, sources[0])
        elif cfg["kind"] == "pdf-chunks":
            if not sources or not sources[0]:
                continue
            course, entries = build_course_from_pdf_chunks(
                cfg, sources[0], max_lessons=cfg.get("max_lessons", 16)
            )
        elif cfg["kind"] == "mixed":
            course, entries = build_queueing_course(cfg, root)
        else:
            raise RuntimeError(f"Unknown kind: {cfg['kind']}")

        if not course["units"]:
            warnings.append(f"{cfg['id']}: no lessons generated")
            continue
        courses.append(course)
        reader.extend(entries)
        print(f"  → {len(course['units'])} units, {sum(len(u['lessons']) for u in course['units'])} lessons")

    # Security exam-focus questions as a reader topic.
    exam_doc = os.path.join(root, "Define cryptography and distinguish between encryption and decryption.docx")
    if os.path.exists(exam_doc):
        try:
            paras = extract_docx(exam_doc)
            if paras:
                reader.append({
                    "id": "r-security-exam-focus",
                    "course": "Computer & Information Security",
                    "title": "Exam Focus Questions",
                    "paras": paras,
                    "order": 999,
                })
                print(f"• Added {len(paras)} exam-focus questions to the reader")
        except Exception as exc:
            warnings.append(f"exam focus: {exc}")

    # Reader order follows the course/lesson order.
    pack = {
        "schema": 1,
        "version": "",
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "courses": courses,
        "reader": reader,
        "warnings": warnings,
    }
    # Version tracks content only. generatedAt changes on every run, so leaving
    # it in the hash would make every build look like a new pack to installed
    # apps and force needless downloads.
    identity = {"schema": pack["schema"], "courses": pack["courses"], "reader": pack["reader"]}
    canonical = json.dumps(identity, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    pack["version"] = hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]

    # Keep the previous timestamp when nothing changed so regeneration is
    # idempotent and CI does not commit noise.
    previous = os.path.join(out_dir, "content", "pack.json")
    try:
        with open(previous, "r", encoding="utf-8") as fh:
            old = json.load(fh)
        if old.get("version") == pack["version"] and old.get("generatedAt"):
            pack["generatedAt"] = old["generatedAt"]
    except (OSError, ValueError):
        pass

    pack["bytes"] = len(json.dumps(pack, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8"))

    write_outputs(pack, out_dir)
    return pack


def write_outputs(pack: dict, out_dir: str) -> None:
    content_dir = os.path.join(out_dir, "content")
    data_dir = os.path.join(out_dir, "js", "data")
    os.makedirs(content_dir, exist_ok=True)
    os.makedirs(data_dir, exist_ok=True)

    # Individual course files make debugging and future partial updates easy.
    courses_dir = os.path.join(content_dir, "courses")
    os.makedirs(courses_dir, exist_ok=True)
    for course in pack["courses"]:
        with open(os.path.join(courses_dir, course["id"] + ".json"), "w", encoding="utf-8") as fh:
            json.dump(course, fh, ensure_ascii=False, indent=2)

    # Full pack for the in-app updater.
    with open(os.path.join(content_dir, "pack.json"), "w", encoding="utf-8") as fh:
        json.dump(pack, fh, ensure_ascii=False, separators=(",", ":"))

    manifest = {
        "schema": pack["schema"],
        "version": pack["version"],
        "generatedAt": pack["generatedAt"],
        "bytes": pack.get("bytes", 0),
        "courses": [
            {
                "id": c["id"],
                "title": c["title"],
                "code": c["code"],
                "lessons": sum(len(u["lessons"]) for u in c["units"]),
                "questions": sum(len(l["questions"]) for u in c["units"] for l in u["lessons"]),
            }
            for c in pack["courses"]
        ],
        "reader": len(pack["reader"]),
    }
    with open(os.path.join(content_dir, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)

    # Bundled fallback loaded by index.html before the app boots.
    js = (
        "// AUTO-GENERATED by tools/build_content.py — do not edit by hand.\n"
        "window.BUNDLED_CONTENT = " + json.dumps(pack, ensure_ascii=False, separators=(",", ":")) + ";\n"
    )
    with open(os.path.join(data_dir, "content.generated.js"), "w", encoding="utf-8") as fh:
        fh.write(js)

    # Compatibility globals for older code paths.
    legacy = ["// AUTO-GENERATED compatibility globals.\n"]
    for idx, course in enumerate(pack["courses"]):
        legacy.append(f"window.COURSE_GENERATED_{idx} = {json.dumps(course, ensure_ascii=False, separators=(',', ':'))};\n")
    legacy.append("window.READER = " + json.dumps(pack["reader"], ensure_ascii=False, separators=(",", ":")) + ";\n")
    legacy.append("window.AUDIO_MANIFEST = window.AUDIO_MANIFEST || {};\n")
    with open(os.path.join(data_dir, "content.legacy.js"), "w", encoding="utf-8") as fh:
        fh.write("".join(legacy))

    print(
        f"\nPack {pack['version']} · {len(pack['courses'])} courses · "
        f"{sum(len(u['lessons']) for c in pack['courses'] for u in c['units'])} lessons · "
        f"{len(pack['reader'])} reader chapters · {pack.get('bytes', 0) // 1024} KB"
    )
    if pack["warnings"]:
        print("\nWarnings:")
        for w in pack["warnings"]:
            print("  -", w)


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build the xcool content pack")
    parser.add_argument("--root", default=".", help="Repository root containing the source documents")
    parser.add_argument("--out", default=os.path.join("exam-prep-app", "www"), help="Web app output directory")
    args = parser.parse_args(list(argv) if argv is not None else None)

    if not os.path.exists(args.root):
        print(f"Root does not exist: {args.root}", file=sys.stderr)
        return 1
    pack = build(args.root, args.out)
    return 0 if pack["courses"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
