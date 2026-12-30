package bootstrap

const telegramPlaywrightSetupScript = `#!/usr/bin/env python3
import argparse
import json
import os
import re
import sys
import time

from playwright.sync_api import sync_playwright


def emit(event):
    sys.stdout.write(json.dumps(event, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def phase(name, progress, message):
    emit({"type": "phase", "phase": name, "progress": progress, "message": message})


def log(message):
    emit({"type": "log", "message": message})


FIELD_LOCATE_JS = r"""
(args) => {
  const re = new RegExp(args.pattern, 'i');
  const selector = args.selector || 'input,textarea';
  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  const mark = (el) => {
    el.setAttribute('data-me2-field', args.key);
    return true;
  };
  const attrs = (el) => [
    el.name,
    el.id,
    el.placeholder,
    el.getAttribute('aria-label'),
  ].filter(Boolean);
  const inputs = [...document.querySelectorAll(selector)];
  const byAttr = inputs.find((el) => visible(el) && attrs(el).some((v) => re.test(v)));
  if (byAttr) return mark(byAttr);
  for (const label of [...document.querySelectorAll('label')]) {
    if (!re.test(label.textContent || '')) continue;
    const forId = label.getAttribute('for');
    if (forId) {
      const el = document.getElementById(forId);
      if (el && visible(el)) return mark(el);
    }
    const nested = label.querySelector(selector) ||
      (label.parentElement && label.parentElement.querySelector(selector));
    if (nested && visible(nested)) return mark(nested);
  }
  const nodes = [...document.querySelectorAll('div,span,p,label,strong')].filter(
    (node) => visible(node) &&
      (node.textContent || '').trim().length > 0 &&
      (node.textContent || '').trim().length < 120 &&
      re.test(node.textContent || '')
  );
  for (const node of nodes) {
    let parent = node.parentElement;
    for (let depth = 0; depth < 5 && parent; depth++, parent = parent.parentElement) {
      const matches = [...parent.querySelectorAll(selector)].filter(visible);
      if (matches.length === 1) return mark(matches[0]);
    }
  }
  return false;
}
"""


def fill_field(page, key, patterns, value, selector="input,textarea", required=False):
    for pattern in patterns:
        try:
            found = page.evaluate(
                FIELD_LOCATE_JS,
                {"key": key, "pattern": pattern, "selector": selector},
            )
        except Exception:
            found = False
        if not found:
            continue
        locator = page.locator(f'[data-me2-field="{key}"]').first
        try:
            locator.fill(value, timeout=4000)
            return True
        except Exception:
            try:
                locator.click(timeout=2000)
                locator.press("Control+A")
                locator.type(value, delay=10)
                return True
            except Exception:
                continue
    if required:
        raise RuntimeError(f"Could not find the {key.replace('_', ' ')} field")
    log(f"Field '{key}' was not found; skipping it.")
    return False


def extract_credentials(page):
    api_id = None
    api_hash = None
    try:
        fields = page.evaluate(
            """() => [...document.querySelectorAll('input,textarea')].map((el) => ({
                id: el.id || '', name: el.name || '', aria: el.getAttribute('aria-label') || '',
                value: (el.value || '').trim()
            }))"""
        )
    except Exception:
        fields = []
    for field in fields:
        key = f"{field.get('id', '')} {field.get('name', '')} {field.get('aria', '')}"
        value = field.get("value", "")
        if re.search(r"api[_\s-]*id", key, re.I) and re.fullmatch(r"\d{5,12}", value):
            api_id = value
        if re.search(r"api[_\s-]*hash", key, re.I) and re.fullmatch(r"[0-9a-fA-F]{32}", value):
            api_hash = value
    if api_id and api_hash:
        return api_id, api_hash

    try:
        text = page.locator("body").inner_text(timeout=4000)
    except Exception:
        text = ""
    id_match = re.search(r"(?i)api[_\s-]*id[^\d]{0,80}(\d{5,12})", text)
    hash_match = re.search(r"(?i)api[_\s-]*hash[^\da-fA-F]{0,80}([0-9a-fA-F]{32})", text)
    if id_match:
        api_id = id_match.group(1)
    if hash_match:
        api_hash = hash_match.group(1)
    if api_id and api_hash:
        return api_id, api_hash
    if re.search(r"(?i)api[_\s-]*hash", text) and not api_hash:
        any_hash = re.search(r"\b([0-9a-fA-F]{32})\b", text)
        if any_hash:
            api_hash = any_hash.group(1)
    if re.search(r"(?i)api[_\s-]*id", text) and not api_id:
        any_id = re.search(r"(?i)api[_\s-]*id[^\d]{0,80}(\d{5,12})", text)
        if any_id:
            api_id = any_id.group(1)
    return api_id, api_hash


def is_apps_page(page):
    try:
        if "/auth" in page.url:
            return False
        text = page.locator("body").inner_text(timeout=1500)
    except Exception:
        return False
    lowered = text.lower()
    if "create new application" in lowered or "create application" in lowered:
        return True
    if "api_id" in lowered or "api id" in lowered or "api_hash" in lowered or "api hash" in lowered:
        return True
    try:
        if page.locator("input[name*='title' i], input[id*='title' i], input[placeholder*='app title' i]").count() > 0:
            return True
    except Exception:
        pass
    return False


def select_desktop_platform(page):
    candidates = [
        'label:has-text("Desktop")',
        'button:has-text("Desktop")',
        '[role="radio"]:has-text("Desktop")',
    ]
    for selector in candidates:
        locator = page.locator(selector).first
        try:
            if locator.count() > 0 and locator.is_visible():
                locator.click(timeout=2500)
                return True
        except Exception:
            continue
    return False


def click_create_application(page):
    candidates = [
        page.get_by_role("button", name=re.compile("create application", re.I)),
        page.get_by_role("link", name=re.compile("create application", re.I)),
        page.locator(
            'button:has-text("Create application"), '
            'input[type="submit"][value*="Create" i], '
            'a:has-text("Create application")'
        ),
    ]
    for locator in candidates:
        try:
            if locator.count() > 0 and locator.first.is_visible():
                locator.first.click(timeout=5000)
                return True
        except Exception:
            continue
    return False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="https://my.telegram.org/apps")
    parser.add_argument("--profile-dir", required=True)
    parser.add_argument("--result-path", required=True)
    parser.add_argument("--browser-path", default="")
    parser.add_argument("--title", default="Me2 Assistant")
    parser.add_argument("--short-name", default="me2assistant")
    parser.add_argument("--description", default="Personal assistant for reading Telegram chats and saving reply drafts.")
    parser.add_argument("--timeout", type=int, default=600)
    args = parser.parse_args()

    phase("starting", 5, "Preparing Playwright browser automation…")
    os.makedirs(args.profile_dir, exist_ok=True)
    launch_kwargs = {
        "user_data_dir": args.profile_dir,
        "headless": False,
        "viewport": {"width": 1280, "height": 900},
        "args": ["--no-sandbox", "--disable-dev-shm-usage"],
    }
    if args.browser_path:
        launch_kwargs["executable_path"] = args.browser_path

    with sync_playwright() as playwright:
        phase("opening", 10, "Opening my.telegram.org/apps in the browser…")
        context = playwright.chromium.launch_persistent_context(**launch_kwargs)
        page = context.pages[0] if context.pages else context.new_page()
        page.set_default_timeout(15000)
        page.goto(args.url, wait_until="domcontentloaded", timeout=60000)

        phase(
            "waiting_login",
            25,
            "Log in to Telegram in the opened browser window. Setup continues automatically after login.",
        )
        deadline = time.time() + args.timeout
        authenticated = False
        while time.time() < deadline:
            try:
                if is_apps_page(page):
                    authenticated = True
                    break
            except Exception:
                pass
            try:
                page.wait_for_timeout(1000)
            except Exception:
                break
        if not authenticated:
            raise RuntimeError("Timed out waiting for Telegram login in the browser window.")

        phase("reading_page", 40, "Checking for an existing Telegram application…")
        api_id, api_hash = extract_credentials(page)

        if not (api_id and api_hash):
            create_link = page.locator(
                'a:has-text("Create new application"), button:has-text("Create new application")'
            )
            try:
                if create_link.count() > 0 and create_link.first.is_visible():
                    create_link.first.click(timeout=5000)
                    page.wait_for_timeout(1000)
                    api_id, api_hash = extract_credentials(page)
            except Exception:
                pass

        if not (api_id and api_hash):
            phase("filling", 55, "Filling the Create new application form…")
            fill_field(
                page,
                "app_title",
                [r"app[_\s-]*title", r"title"],
                args.title,
                required=True,
            )
            fill_field(
                page,
                "app_short_name",
                [r"short[_\s-]*name", r"app[_\s-]*short"],
                args.short_name,
                required=True,
            )
            fill_field(
                page,
                "app_url",
                [r"app[_\s-]*url", r"^url$"],
                "",
                required=False,
            )
            select_desktop_platform(page)
            fill_field(
                page,
                "app_description",
                [r"app[_\s-]*description", r"description"],
                args.description,
                selector="textarea,input",
                required=False,
            )
            phase("creating", 70, "Creating the Telegram application…")
            if not click_create_application(page):
                raise RuntimeError("Could not find the Create application button.")
            phase("extracting", 85, "Waiting for Telegram to show the API credentials…")
            extract_deadline = time.time() + 45
            while time.time() < extract_deadline:
                try:
                    page.wait_for_timeout(1000)
                except Exception:
                    break
                api_id, api_hash = extract_credentials(page)
                if api_id and api_hash:
                    break

        if not (api_id and api_hash):
            raise RuntimeError(
                "Could not read the API ID and API Hash from the Telegram page. "
                "Complete the form in the browser or enter the credentials manually."
            )

        phase("saving", 95, "Saving API credentials…")
        os.makedirs(os.path.dirname(args.result_path), exist_ok=True)
        with open(args.result_path, "w", encoding="utf-8") as handle:
            json.dump({"api_id": api_id, "api_hash": api_hash}, handle)
        try:
            os.chmod(args.result_path, 0o600)
        except OSError:
            pass
        log("API ID and API Hash extracted from Telegram.")
        try:
            page.wait_for_timeout(800)
            context.close()
        except Exception:
            pass


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        log("Playwright setup failed: " + str(exc))
        sys.exit(1)
`
