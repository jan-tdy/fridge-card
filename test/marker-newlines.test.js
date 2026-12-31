// Run with: node --test test/*.test.js
// Free-text values written into [[key:...]] markers must stay on one line
// (fridge-core's carry-forward regexes use `.`, which doesn't match "\n").
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function load() {
  const defined = {};
  const ctx = {
    HTMLElement: class {},
    customElements: { define: (n, c) => (defined[n] = c), get: (n) => defined[n] },
    window: {},
    console,
    confirm: () => true,
  };
  ctx.window.customCards = [];
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "fridge-card.js"), "utf8"), ctx);
  return { Card: defined["fridge-card"], ctx };
}

test("fieldMarker collapses newlines and strips brackets", () => {
  const { ctx } = load();
  assert.strictEqual(ctx.fieldMarker("note", "line1\nline2", true), "[[notem:line1 line2]]");
  assert.strictEqual(ctx.fieldMarker("note", "a\r\n\r\n  b\rc", true), "[[notem:a b c]]");
  assert.strictEqual(ctx.fieldMarker("note", "x [y]\n[z]", true), "[[notem:x y z]]");
  assert.strictEqual(ctx.fieldMarker("qty", "2 pcs", true), "[[qtym:2 pcs]]");
  assert.ok(!/[\r\n]/.test(ctx.fieldMarker("cond", "a\n\nb\n", false)));
});

test("saving a multi-line note and brand writes single-line markers", async () => {
  const { Card } = load();
  const card = Object.create(Card.prototype);
  const form = {
    ".edit-name": { value: "Milk" },
    ".edit-qty": { value: "2\n3" },
    ".edit-cond": { value: "ok\nfresh" },
    ".edit-note": { value: "line1\nline2\r\nline3" },
    ".edit-brand": { value: "Acme\nFoods [x]" },
    ".edit-due": { value: "" },
    ".edit-sidedoor": { checked: false },
    ".edit-freezer": { checked: false },
  };
  const itemEl = { querySelector: (s) => form[s] };
  const calls = [];
  card._hass = { callService: async (d, s, p) => calls.push(p) };
  card._config = { todo_entity: "todo.fridge" };
  card._items = [{ uid: "a", summary: "Milk", description: "", due: null }];
  card._eatenItems = [];
  card._pendingBoxes = [];
  card._fetchItems = async () => {};
  await card._saveItemOnce("a", itemEl);
  assert.strictEqual(calls.length, 1);
  const d = calls[0].description;
  assert.ok(!/[\r\n]/.test(d), JSON.stringify(d));
  assert.ok(d.includes("[[notem:line1 line2 line3]]"));
  assert.ok(d.includes("[[brand:Acme Foods x]]"));
  assert.ok(d.includes("[[qtym:2 3]]"));
  assert.ok(d.includes("[[condm:ok fresh]]"));
});
