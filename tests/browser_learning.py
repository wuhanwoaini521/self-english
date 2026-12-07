"""Run with uv run --with playwright==1.62 python -m tests.browser_learning."""

import os
import socket
import sqlite3
import tempfile
import threading
import time
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

import uvicorn
from playwright.sync_api import expect, sync_playwright

from app import catalog
from app.main import app
from scripts.build_catalog import write_catalog


def expect_study_deck(page):
    expect(page.locator(".study-deck")).to_be_visible()
    background = page.locator(".pixel-dither-bg").evaluate("""el => {
      const style = getComputedStyle(el, '::before');
      return {image: style.backgroundImage, mask: style.maskImage, pointerEvents: style.pointerEvents};
    }""")
    assert "data:image/svg+xml" in background["image"]
    assert "linear-gradient" in background["mask"]
    assert background["pointerEvents"] == "none"
    layers = page.evaluate("""() => ['::before', '::after'].map(pseudo => {
      const style = getComputedStyle(document.querySelector('.study-deck'), pseudo);
      return {
        background: style.backgroundImage,
        color: style.backgroundColor,
        transform: style.transform,
        animation: style.animationName,
        transition: style.transitionDuration,
      };
    })""")
    assert all(layer["background"] != "none" or layer["color"] != "rgba(0, 0, 0, 0)" for layer in layers)
    assert all(layer["transform"] != "none" for layer in layers)
    top = page.locator(".study-deck > .card").evaluate("""el => ({
      radius: parseFloat(getComputedStyle(el).borderRadius),
      shadow: getComputedStyle(el).boxShadow,
      filter: getComputedStyle(el).filter,
    })""")
    assert top["radius"] >= 16
    assert top["shadow"] != "none"
    assert top["filter"] == "none"
    arrows = page.locator(".study-deck .deck-arrow")
    expect(arrows).to_have_count(2)
    for arrow in [arrows.first, arrows.last]:
        expect(arrow).to_be_visible()
        box = arrow.bounding_box()
        assert box["width"] >= 44 and box["height"] >= 44
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    return layers


def mark_gloss_unknown(page, article_url):
    page.locator(".passage-card .mark-vocab").first.click()
    actions = page.locator(".gloss-mark-actions button")
    expect(actions).to_have_text(["不会", "会"])
    left, right = actions.nth(0).bounding_box(), actions.nth(1).bounding_box()
    assert left["x"] + left["width"] < right["x"]
    assert abs(left["y"] - right["y"]) < 1
    assert all(box["width"] >= 44 and box["height"] >= 44 for box in (left, right))
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    with page.expect_response(article_url), page.expect_response("**/api/headwords/*/mark") as saved:
        page.get_by_role("button", name="不会", exact=True).click()
    assert saved.value.ok
    assert saved.value.json()["result"] == "unknown"
    expect(page.locator(".gloss-card")).to_have_count(0)


def exercise(browser, url):
    desktop = browser.new_context(viewport={"width": 1366, "height": 850})
    mobile = browser.new_context(viewport={"width": 393, "height": 852}, has_touch=True, is_mobile=True)
    pc, phone = desktop.new_page(), mobile.new_page()
    first = "cet4-01-drop-course"
    for page in (pc, phone):
        page.route("https://fonts.**/*", lambda route: route.abort())
        page.goto(url + "/#/vocab")
        expect(page.locator(".vocab-word")).to_be_visible()
        expect(page.locator(".step-nav")).to_have_count(0)
        expect_study_deck(page)

    pc.goto(url + "/#/reading")
    phone.goto(url + "/#/reading")
    expect(pc.get_by_role("heading", name="长篇精读")).to_be_visible()
    expect(pc.locator(".today-lesson-btn")).to_have_count(14)
    expect(phone.locator(".today-lesson-btn")).to_have_count(14)
    assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth")

    pc.locator(".today-lesson-btn").first.click()
    phone.locator(".today-lesson-btn").first.click()
    expect(pc.locator(".passage-card")).to_be_visible()
    expect(pc.locator(".passage-card .passage-block")).to_have_count(1)
    expect(pc.locator(".study-deck")).to_have_count(1)
    expect(phone.locator(".passage-card")).to_be_visible()
    expect(phone.locator(".passage-card .passage-block")).to_have_count(1)
    assert pc.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth")
    expect(pc.get_by_role("button", name="会", exact=True)).to_have_count(0)

    pc_deck = pc.locator(".study-deck")
    first_paragraph = pc.locator(".passage-block .sentence").inner_text()
    expect(pc_deck).to_have_attribute("aria-label", "阅读，第 1 页，共 3 页")
    expect(pc_deck.locator(".deck-arrow.prev")).to_be_disabled()
    pc_deck.locator(".deck-arrow.next").click()
    expect(pc.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 2 页，共 3 页")
    assert pc.locator(".passage-block .sentence").inner_text() != first_paragraph
    pc.locator(".study-deck .deck-arrow.prev").click()
    expect(pc.locator(".passage-block .sentence")).to_have_text(first_paragraph)

    pc.locator(".study-deck").focus()
    pc.keyboard.press("ArrowRight")
    expect(pc.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 2 页，共 3 页")
    pc.keyboard.press("ArrowLeft")
    expect(pc.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 1 页，共 3 页")
    pc.locator(".study-deck .deck-arrow.next").click()
    pc.locator(".study-deck .deck-arrow.next").click()
    expect(pc.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 3 页，共 3 页")
    expect(pc.locator(".study-deck .deck-arrow.next")).to_be_disabled()
    pc.locator(".study-deck .deck-arrow.prev").click()
    pc.locator(".study-deck .deck-arrow.prev").click()
    expect(pc.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 1 页，共 3 页")

    pc.locator(".passage-card .speak").click()
    expect(pc.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 1 页，共 3 页")
    before = pc.locator(".passage-card .mark").count()
    assert before >= 1
    mark_gloss_unknown(pc, f"**/api/readings/{first}")
    expect(pc.locator(".passage-card .mark")).to_have_count(before)
    pc.locator(".passage-card .mark").first.click()
    expect(pc.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 1 页，共 3 页")
    expect(pc.locator(".gloss-card")).to_be_visible()
    expect(pc.get_by_role("button", name="会", exact=True)).to_be_visible()
    expect(pc.get_by_role("button", name="不会", exact=True)).to_be_visible()
    held_refresh = {}
    def hold_article_refresh(route):
        held_refresh["route"] = route
    pc.route(f"**/api/readings/{first}", hold_article_refresh)
    pc.locator(".passage-card").evaluate("el => window.stablePassageBeforeMark = el")
    with pc.expect_request(f"**/api/readings/{first}"):
        pc.get_by_role("button", name="会", exact=True).click()
    expect(pc.locator(".gloss-card")).to_have_count(0)
    try:
        assert pc.evaluate("document.querySelector('.passage-card') === window.stablePassageBeforeMark")
        expect(pc.locator(".loading")).to_have_count(0)
    finally:
        held_refresh["route"].continue_()
    pc.unroute(f"**/api/readings/{first}")
    pc.wait_for_function(f"document.querySelectorAll('.passage-card .mark').length < {before}")
    assert pc.evaluate("document.querySelector('.passage-card') === window.stablePassageBeforeMark")
    after = pc.locator(".passage-card .mark").count()
    assert after < before

    phone_deck = phone.locator(".study-deck")
    phone_deck.evaluate("""deck => {
      const start = {bubbles: true, isPrimary: true, pointerId: 7, pointerType: 'touch', button: 0, buttons: 1, clientX: 200, clientY: 200};
      deck.dispatchEvent(new PointerEvent('pointerdown', start));
      deck.dispatchEvent(new PointerEvent('pointerup', {...start, buttons: 0, clientY: 320}));
    }""")
    expect(phone.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 1 页，共 3 页")
    phone_deck.evaluate("""deck => {
      const start = {bubbles: true, isPrimary: true, pointerId: 8, pointerType: 'touch', button: 0, buttons: 1, clientX: 200, clientY: 200};
      deck.dispatchEvent(new PointerEvent('pointerdown', start));
      deck.dispatchEvent(new PointerEvent('pointerup', {...start, buttons: 0, clientX: 80}));
    }""")
    expect(phone.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 2 页，共 3 页")
    phone.locator(".study-deck .deck-arrow.prev").click()
    expect(phone.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 1 页，共 3 页")
    phone.locator(".study-deck .deck-arrow.next").scroll_into_view_if_needed()
    assert phone.evaluate("scrollY") > 0
    phone.locator(".study-deck .deck-arrow.next").click()
    expect(phone.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 2 页，共 3 页")
    phone.wait_for_function("""() => {
      const rect = document.querySelector('.passage-block').getBoundingClientRect();
      return rect.top >= 0 && rect.top < innerHeight;
    }""")
    phone.locator(".study-deck .deck-arrow.prev").click()
    expect(phone.locator(".study-deck")).to_have_attribute("aria-label", "阅读，第 1 页，共 3 页")
    phone.reload()
    expect(phone.locator(".passage-card .mark")).to_have_count(after)
    mark_gloss_unknown(phone, f"**/api/readings/{first}")
    phone.reload()
    expect(phone.locator(".passage-card .mark")).to_have_count(after)

    phone.goto(url + "/#/vocab")
    expect(phone.locator(".vocab-word")).to_be_visible()
    expect(phone.locator(".vocab-grades .vocab-next-btn")).to_have_text("下一个")
    phone_next = phone.locator(".vocab-grades .vocab-next-btn").bounding_box()
    assert phone_next["height"] >= 44 and phone_next["width"] >= 44
    pc.goto(url + "/#/vocab")
    expect(pc.locator(".vocab-word")).to_be_visible()
    expect(pc.locator(".vocab-grades .gloss-mark-btn.is-know")).to_have_text("会")
    expect(pc.locator(".vocab-grades .vocab-next-btn")).to_have_text("下一个")
    know_box = pc.locator(".vocab-grades .gloss-mark-btn.is-know").bounding_box()
    next_box = pc.locator(".vocab-grades .vocab-next-btn").bounding_box()
    assert know_box["height"] >= 44 and know_box["width"] >= 44
    assert next_box["height"] >= 44 and next_box["width"] >= 44
    pc.locator(".vocab-grades .vocab-next-btn").click()
    assert "第 2 页" in pc.locator(".study-deck").get_attribute("aria-label")
    pc.locator(".study-deck .deck-arrow.prev").click()
    assert "第 1 页" in pc.locator(".study-deck").get_attribute("aria-label")
    pc.emulate_media(reduced_motion="reduce")
    reduced_layers = pc.evaluate("""() => ['::before', '::after'].map(pseudo => {
      const style = getComputedStyle(document.querySelector('.study-deck'), pseudo);
      return {animation: style.animationName, transition: style.transitionDuration};
    })""")
    assert all(layer["animation"] == "none" and layer["transition"] == "0s" for layer in reduced_layers)
    pc.locator(".study-deck .deck-arrow.next").click()
    assert "第 2 页" in pc.locator(".study-deck").get_attribute("aria-label")
    pc.locator(".study-deck .deck-arrow.prev").click()
    pc.emulate_media(reduced_motion="no-preference")

    for name in ("talk", "progress", "today"):
        phone.goto(url + "/#/" + name)
        expect(phone.locator("#view .card").first).to_be_visible()
        assert phone.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(phone.locator(".step-nav")).to_have_count(0)

    phone.goto(url + "/#/talk")
    expect(phone.get_by_role("heading", name="选一个话题")).to_be_visible()
    phone.locator(".today-lesson-btn").first.click()
    phone.locator("#talk-input").fill("I will drop the course before the deadline because the workload is too heavy.")
    phone.locator(".talk-actions .primary").click()
    expect(phone.locator(".talk-ok")).to_be_visible()

    for page in (pc, phone):
        for scene_id in (
            "dialogue-ui-feedback-scene",
            "dialogue-review-buttons",
            "dialogue-selected-state",
            "dialogue-keep-study-flow",
        ):
            page.goto(url + f"/#/talk/{scene_id}")
            expect(page.locator(".dialogue-transcript .script")).to_have_count(9)
            expect(page.locator(".dialogue-transcript .english").first).to_be_visible()
            expect(page.locator(".dialogue-transcript .zh").first).to_be_visible()
            expect(page.locator("#talk-input")).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.get_by_role("button", name="返回话题列表").click()
            expect(page.get_by_role("heading", name="选一个话题")).to_be_visible()
        for article_id in ("product-13-word-popup", "product-14-selected-state"):
            page.goto(url + f"/#/reading/{article_id}")
            expect(page.locator(".passage-card")).to_be_visible()
            expect(page.locator(".passage-card .mark").first).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    pc.goto(url + "/#/today")
    expect(pc.locator(".today-task")).to_contain_text("这门选修该不该退")
    expect(pc.locator(".today-task .primary")).to_contain_text("阅读")
    expect(pc.locator(".today-progress-panel")).to_be_visible()
    expect(pc.locator(".today-review-panel")).to_be_visible()
    expect(pc.locator(".energy-ring")).to_be_visible()
    expect(pc.locator(".today-meta .hero-icon")).to_have_count(2)
    expect(pc.locator(".today-status .hero-icon")).to_have_count(1)
    expect(pc.locator(".today-foot .primary .hero-icon")).to_have_count(1)
    for selector in (".today-task h1", ".today-source-note", ".today-task .primary"):
        ratio = pc.locator(selector).first.evaluate("""el => {
          function luminance(color) {
            const rgb = color.match(/[0-9.]+/g).slice(0, 3).map(n => Number(n) / 255);
            const [r, g, b] = rgb.map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
            return .2126 * r + .7152 * g + .0722 * b;
          }
          let parent = el;
          while (getComputedStyle(parent).backgroundColor === "rgba(0, 0, 0, 0)") parent = parent.parentElement;
          const a = luminance(getComputedStyle(el).color), b = luminance(getComputedStyle(parent).backgroundColor);
          return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        }""")
        assert ratio >= 4.5, (selector, ratio)

    pc.goto(url + f"/#/reading/{first}")
    expect(pc.locator(".quiz-card")).to_have_count(0)
    expect(pc.locator(".choice")).to_have_count(0)
    pc.get_by_role("button", name="Finish", exact=True).click()
    expect(pc.get_by_role("button", name="Finished", exact=True)).to_be_visible()
    assert pc.request.get(url + "/api/today").json()["lesson_id"] != first
    desktop.close()
    mobile.close()


def exercise_offline(browser, url):
    import json
    import urllib.request

    def request(path, payload=None):
        data = None if payload is None else json.dumps(payload).encode()
        req = urllib.request.Request(url + path, data=data, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req) as response:
            return json.load(response)

    def check_sync_button(page):
        button = page.locator("#sync-button")
        expect(button).to_be_visible()
        box = button.bounding_box()
        assert box["width"] >= 44 and box["height"] >= 44
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        tab = page.locator(".tabbar")
        if tab.count() and tab.first.is_visible():
            assert box["y"] + box["height"] < tab.bounding_box()["y"]

    context = browser.new_context(viewport={"width": 393, "height": 852}, has_touch=True, is_mobile=True)
    page = context.new_page()
    page.goto(url + "/#/vocab")
    expect(page.locator(".vocab-word").first).to_be_visible()
    check_sync_button(page)
    word = page.locator(".vocab-word").first.inner_text().strip()
    known_before = sum(
        1 for item in request("/api/review/log")["items"] if item.get("result") == "known"
    )

    def abort_writes(route):
        if route.request.method == "GET":
            route.continue_()
        else:
            route.abort("failed")

    page.route("**/*", abort_writes)
    page.get_by_role("button", name="会", exact=True).first.click()
    expect(page.locator("#sync-button")).to_have_attribute("aria-label", "待同步 1")
    expect(page.locator("#sync-note")).to_contain_text("已记下，回家后写入")
    page.unroute("**/*", abort_writes)
    page.locator("#sync-button").click()
    expect(page.locator("#sync-button")).to_have_attribute("aria-label", "已同步", timeout=20000)
    log = request("/api/review/log")
    assert sum(1 for item in log["items"] if item.get("result") == "known") == known_before + 1
    page.locator("#sync-button").click()
    expect(page.locator("#sync-button")).to_have_attribute("aria-label", "已同步")
    assert sum(1 for item in request("/api/review/log")["items"] if item.get("result") == "known") == known_before + 1
    assert word not in {item.get("headword_id") or item.get("english") for item in request("/api/vocab/queue")["items"]}

    page.goto(url + "/#/reading/cet4-02-internship-email")
    page.route("**/*", abort_writes)
    page.get_by_role("button", name="Finish", exact=True).click()
    expect(page.locator("#sync-button")).to_have_attribute("aria-label", "待同步 1")
    page.unroute("**/*", abort_writes)
    page.locator("#sync-button").click()
    expect(page.locator("#sync-button")).to_have_attribute("aria-label", "已同步", timeout=20000)
    assert request("/api/lessons/cet4-02-internship-email/progress")["step"] == "done"

    progress = request("/api/lessons/cet4-01-drop-course/progress")
    request("/api/lessons/cet4-01-drop-course/progress", {
        "expected_revision": progress["revision"],
        "operation_id": "server-clash",
        "question_results": {"q1": "server"},
    })
    page.evaluate("""async () => {
      await Offline.enqueue({
        method: "POST",
        path: "/api/lessons/cet4-01-drop-course/progress",
        kind: "progress",
        body: {
          step: "done",
          expected_revision: 0,
          operation_id: "phone-clash",
          question_results: { q1: "phone" },
        },
      });
    }""")
    page.locator("#sync-button").click()
    expect(page.locator(".conflict-card")).to_contain_text("电脑是")
    expect(page.locator(".conflict-card")).to_contain_text("手机是")
    page.get_by_role("button", name="采用电脑的").click()
    expect(page.locator(".conflict-card")).to_have_count(0, timeout=20000)
    kept = request("/api/lessons/cet4-01-drop-course/progress")
    assert kept["question_results"]["q1"] == "server"
    context.close()

    wide = browser.new_context(viewport={"width": 1366, "height": 850})
    desktop = wide.new_page()
    desktop.goto(url + "/#/today")
    check_sync_button(desktop)
    wide.close()


def main():
    with tempfile.TemporaryDirectory() as folder, socket.socket() as sock:
        database = Path(folder) / "catalog.db"
        with closing(sqlite3.connect(database)) as conn:
            travel = [{"english": f"travel {i}", "chinese": "旅行"} for i in range(18)]
            write_catalog(conn, [], travel, [{"english": "work", "chinese": "工作"}], [("read", "读", "")])
        sock.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{sock.getsockname()[1]}"
        with patch.dict(os.environ, SELF_ENGLISH_LEARNING_DB=str(Path(folder) / "learning.db")), patch.object(catalog, "DB_PATH", database):
            server = uvicorn.Server(uvicorn.Config(app, log_level="error"))
            thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
            thread.start()
            try:
                for _ in range(100):
                    if server.started:
                        break
                    time.sleep(.05)
                with sync_playwright() as pw:
                    browser = pw.chromium.launch(executable_path=os.getenv("STUDY_TEST_CHROME"))
                    exercise(browser, url)
                    exercise_offline(browser, url)
                    browser.close()
            finally:
                server.should_exit = True
                thread.join(timeout=2)


if __name__ == "__main__":
    main()
