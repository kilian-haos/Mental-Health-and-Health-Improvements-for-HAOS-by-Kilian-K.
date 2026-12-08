"""Brain dump: a personal to-do / thought list with up to three levels (pure Python).

Item: {"id", "text", "done", "created", "done_at", "state", "later_until", "remind_at", "children": [...]}
  state: "open" | "doing" ("I'm on it") | "later" (put off – until `later_until`, or open-ended)
  remind_at: local ISO date-time of a one-off reminder (the server keeps a copy for sending)
  cancelled: closed without doing it ("called off") – done=True, shown with a red tick
Rules:
* at most 3 levels (item -> sub-item -> sub-sub-item),
* ticking or unticking an item applies the same state to all of its sub-items,
* nothing is ever deleted implicitly – deleting is an explicit action (removes the sub-tree).
Stored encrypted with the person's text key (like the journal).
"""
from __future__ import annotations

import re
import unicodedata
import uuid
from datetime import date
from typing import Any

MAX_DEPTH = 3
MAX_TEXT = 300
MAX_ITEMS = 2000
STATES = ("open", "doing", "later")
_DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DT_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}")


class DumpError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _id() -> str:
    return uuid.uuid4().hex[:10]


def clean_text(text: Any) -> str:
    return " ".join(str(text or "").split())[:MAX_TEXT]


def new_item(text: str, now: str, done: bool = False) -> dict:
    t = clean_text(text)
    if not t:
        raise DumpError("empty")
    return {"id": _id(), "text": t, "done": bool(done), "created": now, "done_at": now if done else None,
            "state": "open", "later_until": None, "remind_at": None, "cancelled": False, "children": []}


def normalize(items: Any, depth: int = 1, seen: set[str] | None = None) -> list[dict]:
    """Repair stored data (unknown keys dropped, depth limited, ids unique across the tree)."""
    out = []
    seen = set() if seen is None else seen
    for it in items if isinstance(items, list) else []:
        if not isinstance(it, dict):
            continue
        text = clean_text(it.get("text"))
        if not text:
            continue
        iid = str(it.get("id") or _id())[:20]
        if iid in seen:
            iid = _id()
        seen.add(iid)
        state = it.get("state") if it.get("state") in STATES else "open"
        until = it.get("later_until") if isinstance(it.get("later_until"), str) and _DAY_RE.match(it["later_until"]) else None
        remind = it.get("remind_at") if isinstance(it.get("remind_at"), str) and _DT_RE.match(it["remind_at"]) else None
        node = {"id": iid, "text": text, "done": bool(it.get("done")), "created": it.get("created"),
                "done_at": it.get("done_at"), "state": state, "later_until": until if state == "later" else None,
                "remind_at": remind, "cancelled": bool(it.get("cancelled")) and bool(it.get("done")), "children": []}
        if depth < MAX_DEPTH:
            node["children"] = normalize(it.get("children"), depth + 1, seen)
        out.append(node)
    return out


def walk(items: list[dict], depth: int = 1, parent: dict | None = None):
    """Yield (node, siblings_list, depth, parent) for every node."""
    for it in items:
        yield it, items, depth, parent
        yield from walk(it["children"], depth + 1, it)


def count(items: list[dict]) -> int:
    return sum(1 for _ in walk(items))


def find(items: list[dict], iid: str) -> tuple[dict, list[dict], int, dict | None]:
    for node, sibs, depth, parent in walk(items):
        if node["id"] == iid:
            return node, sibs, depth, parent
    raise DumpError("not_found")


def height(node: dict) -> int:
    """Levels in this sub-tree (a leaf has height 1)."""
    return 1 + max((height(c) for c in node["children"]), default=0)


def add(items: list[dict], texts: list[str], now: str, parent_id: str | None = None, done: list[bool] | None = None) -> list[dict]:
    """Add one or more items (top level or below `parent_id`). Returns the new items."""
    if parent_id:
        parent, _, depth, _ = find(items, parent_id)
        if depth >= MAX_DEPTH:
            raise DumpError("too_deep")
        target = parent["children"]
    else:
        target = items
    new = []
    for k, t in enumerate(texts):
        if not clean_text(t):
            continue
        if count(items) + len(new) >= MAX_ITEMS:
            raise DumpError("too_many")
        new.append(new_item(t, now, bool(done[k]) if done and k < len(done) else False))
    target.extend(new)
    return new


def set_done(items: list[dict], iid: str, done: bool, now: str) -> dict:
    """Tick/untick an item – the same state goes to all of its sub-items.
    Done items lose their reminder and go back to "open" (no "on it"/"later" left over)."""
    node, _, _, _ = find(items, iid)
    for n, _, _, _ in walk([node]):
        n["done"] = bool(done)
        n["done_at"] = now if done else None
        n["cancelled"] = False
        if done:
            n["remind_at"] = None
            n["state"], n["later_until"] = "open", None
    return node


def set_cancelled(items: list[dict], iid: str, cancel: bool, now: str) -> dict:
    """Call an item off: closed with a red tick, like done – together with its still open sub-items
    (sub-items already done stay done). Undo re-opens everything that was called off."""
    node, _, _, _ = find(items, iid)
    for n, _, _, _ in walk([node]):
        if cancel:
            if n is node or not n["done"]:
                n["done"], n["cancelled"], n["done_at"] = True, True, now
                n["remind_at"], n["state"], n["later_until"] = None, "open", None
        elif n.get("cancelled"):
            n["done"], n["cancelled"], n["done_at"] = False, False, None
    return node


def set_state(items: list[dict], iid: str, state: str, until: str | None = None) -> dict:
    """open | doing (I'm on it) | later (put off, optionally until a day)."""
    if state not in STATES:
        raise DumpError("invalid")
    node, _, _, _ = find(items, iid)
    if until is not None and not _DAY_RE.match(str(until)):
        raise DumpError("invalid")
    node["state"] = state
    node["later_until"] = until if state == "later" else None
    if state != "open" and node["done"]:
        node["done"], node["done_at"] = False, None
    return node


def set_remind(items: list[dict], iid: str, at: str | None) -> dict:
    node, _, _, _ = find(items, iid)
    if at is not None and not _DT_RE.match(str(at)):
        raise DumpError("invalid")
    node["remind_at"] = at[:16] if at else None
    return node


def deferred(it: dict, today: date | None) -> bool:
    """Put off and not due yet (an expired "later" counts as open again)."""
    if it.get("done") or it.get("state") != "later":
        return False
    until = it.get("later_until")
    return until is None or today is None or until > today.isoformat()


def reminders(items: list[dict]) -> dict[str, str]:
    """{item id: remind_at} of all open items with a reminder (for the server-side schedule)."""
    return {n["id"]: n["remind_at"] for n, _, _, _ in walk(items) if n.get("remind_at") and not n["done"]}


def fold(text: str) -> str:
    """Lower case without accents (search: 'Arzt' finds 'ärzt…' and vice versa only by letters)."""
    t = unicodedata.normalize("NFKD", str(text or "").lower())
    return "".join(c for c in t if not unicodedata.combining(c)).replace("ß", "ss")


def search(items: list[dict], query: str) -> list[str]:
    """Ids of items whose text contains every word of the query (accents and case ignored)."""
    words = [w for w in fold(query).split() if w]
    if not words:
        return []
    return [n["id"] for n, _, _, _ in walk(items) if all(w in fold(n["text"]) for w in words)]


def edit(items: list[dict], iid: str, text: str) -> dict:
    node, _, _, _ = find(items, iid)
    t = clean_text(text)
    if not t:
        raise DumpError("empty")
    node["text"] = t
    return node


def delete(items: list[dict], iid: str) -> int:
    node, sibs, _, _ = find(items, iid)
    n = count([node])
    sibs.remove(node)
    return n


def move(items: list[dict], iid: str, parent_id: str | None, index: int) -> None:
    """Move an item (with its sub-items) to another parent and/or position."""
    node, sibs, _, _ = find(items, iid)
    if parent_id:
        if parent_id == iid or any(n["id"] == parent_id for n, _, _, _ in walk(node["children"])):
            raise DumpError("into_itself")
        parent, _, pdepth, _ = find(items, parent_id)
        if pdepth + height(node) > MAX_DEPTH:
            raise DumpError("too_deep")
        target = parent["children"]
    else:
        target = items
    old_index = sibs.index(node)
    sibs.remove(node)
    if target is sibs and index > old_index:
        index -= 1
    index = max(0, min(len(target), int(index)))
    target.insert(index, node)


def step(items: list[dict], iid: str, direction: str) -> None:
    """Small sorting steps for touch: up / down / indent (into previous sibling) / outdent."""
    node, sibs, depth, parent = find(items, iid)
    i = sibs.index(node)
    if direction == "up" and i > 0:
        sibs[i - 1], sibs[i] = sibs[i], sibs[i - 1]
    elif direction == "down" and i < len(sibs) - 1:
        sibs[i + 1], sibs[i] = sibs[i], sibs[i + 1]
    elif direction == "indent" and i > 0:
        move(items, iid, sibs[i - 1]["id"], len(sibs[i - 1]["children"]))
    elif direction == "outdent" and parent is not None:
        _, psibs, _, _ = find(items, parent["id"])
        move(items, iid, None if depth == 2 else _parent_id(items, parent["id"]), psibs.index(parent) + 1)


def _parent_id(items: list[dict], iid: str) -> str | None:
    _, _, _, parent = find(items, iid)
    return parent["id"] if parent else None


def open_items(items: list[dict], today: date | None = None) -> list[dict]:
    """Top-level items that are not done and not put off (with their sub-items) – for ticking off in the evening."""
    return [it for it in items if not it["done"] and not deferred(it, today)]


def preview(items: list[dict], today: date | None = None) -> dict:
    """The two oldest and the two newest open top-level items (collapsed), "on it" items, plus counters."""
    open_ = [it for it in items if not it["done"] and not deferred(it, today)]
    by_age = sorted(open_, key=lambda it: it.get("created") or "")
    oldest = by_age[:2]
    newest = [it for it in reversed(by_age[2:]) if it not in oldest][:2]

    def brief(it: dict) -> dict:
        sub = [n for n, _, _, _ in walk(it["children"])]
        return {"id": it["id"], "text": it["text"], "created": it.get("created"),
                "sub": len(sub), "sub_done": sum(1 for n in sub if n["done"])}
    total = count(items)
    done = sum(1 for n, _, _, _ in walk(items) if n["done"] and not n.get("cancelled"))
    cancelled = sum(1 for n, _, _, _ in walk(items) if n.get("cancelled"))
    doing = [n for n, _, _, _ in walk(items) if n.get("state") == "doing" and not n["done"]]
    return {"oldest": [brief(i) for i in oldest if i.get("state") != "doing"],
            "newest": [brief(i) for i in newest if i.get("state") != "doing"],
            "doing": [brief(i) for i in doing[:3]], "doing_n": len(doing),
            "later": sum(1 for it in items if deferred(it, today)),
            "open": len(open_), "total": total, "done": done, "cancelled": cancelled}
