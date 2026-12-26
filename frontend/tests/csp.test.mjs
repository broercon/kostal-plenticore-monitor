// Die Content-Security-Policy aus backend/app/main.py erlaubt nur Dateien vom
// eigenen Server und nichts Eingebettetes. Ein Verstoss faellt sonst erst im
// Browser auf.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const FRONTEND_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

for (const page of ["index.html", "login.html"]) {
  test(`${page} haelt die Content-Security-Policy ein`, () => {
    const { document } = new JSDOM(readFileSync(join(FRONTEND_DIR, page), "utf8")).window;

    assert.equal(document.querySelectorAll("style, [style]").length, 0);
    for (const element of document.querySelectorAll("*")) {
      const handlers = element.getAttributeNames().filter((name) => name.startsWith("on"));
      assert.deepEqual(handlers, [], `Inline-Handler an <${element.localName}>`);
    }
    for (const script of document.querySelectorAll("script")) {
      assert.ok(script.getAttribute("src"), "Inline-Skript");
    }
    for (const element of document.querySelectorAll("script, link")) {
      const path = element.getAttribute("src") ?? element.getAttribute("href");
      assert.ok(existsSync(join(FRONTEND_DIR, path)), `${path} liegt nicht im Frontend`);
    }
  });
}
