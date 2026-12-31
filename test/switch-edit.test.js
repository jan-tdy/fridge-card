// Run with: node --test test/*.test.js
// Loads fridge-card.js in a stubbed browser-ish context and exercises the
// edit-form switching logic (issue #37) without a DOM.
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

// Fake the open edit form: values are what the user "typed".
function makeCard(items, editingUid, form, confirmAnswer) {
  const { Card, ctx } = load();
  ctx.confirm = () => {
    ctx.confirmCalls = (ctx.confirmCalls || 0) + 1;
    return confirmAnswer;
  };
  const card = Object.create(Card.prototype);
  const inputs = {
    ".edit-name": { value: form.name || "" },
    ".edit-qty": { value: form.qty || "" },
    ".edit-cond": { value: form.cond || "" },
    ".edit-note": { value: form.note || "" },
    ".edit-brand": { value: form.brand || "" },
    ".edit-due": { value: form.due || "" },
    ".edit-sidedoor": { checked: !!form.sideDoor },
    ".edit-freezer": { checked: !!form.freezer },
  };
  const formEl = { querySelector: (s) => inputs[s] };
  card._itemsEl = { querySelector: (s) => (s === ".item-editing" ? formEl : null) };
  card._imageWrapEl = { classList: { remove() {} } };
  card._items = items;
  card._editingUid = editingUid;
  card._pendingBoxes = undefined;
  card._draft = null;
  return { card, ctx };
}

const base = () => [
  { uid: "a", summary: "Milk", description: "", due: null },
  { uid: "b", summary: "Eggs", description: "", due: null },
];

test("clean edit form switches without prompting", () => {
  const { card, ctx } = makeCard(base(), "a", { name: "Milk" }, false);
  assert.strictEqual(card._switchEditTarget("b"), true);
  assert.strictEqual(card._editingUid, "b");
  assert.ok(!ctx.confirmCalls);
});

test("dirty edit form asks and stays open when declined", () => {
  const { card, ctx } = makeCard(base(), "a", { name: "Milk 2L" }, false);
  assert.strictEqual(card._switchEditTarget("b"), false);
  assert.strictEqual(card._editingUid, "a");
  assert.strictEqual(ctx.confirmCalls, 1);
});

test("dirty edit form switches when confirmed", () => {
  const { card } = makeCard(base(), "a", { name: "Milk 2L" }, true);
  assert.strictEqual(card._switchEditTarget("b"), true);
  assert.strictEqual(card._editingUid, "b");
  assert.strictEqual(card._draft, null);
});

test("pending (hand-drawn) boxes count as unsaved", () => {
  const { card, ctx } = makeCard(base(), "a", { name: "Milk" }, false);
  card._pendingBoxes = [];
  assert.strictEqual(card._switchEditTarget("b"), false);
  assert.strictEqual(ctx.confirmCalls, 1);
});

test("clean Add-item form is dropped with its placeholder", () => {
  const items = [{ uid: "__new__", summary: "", description: "", due: null }, ...base()];
  const { card, ctx } = makeCard(items, "__new__", {}, false);
  assert.strictEqual(card._switchEditTarget("b"), true);
  assert.ok(!ctx.confirmCalls);
  assert.ok(!card._items.some((i) => i.uid === "__new__"));
});

test("typed Add-item form asks; declined keeps form and placeholder", () => {
  const items = [{ uid: "__new__", summary: "", description: "", due: null }, ...base()];
  const { card } = makeCard(items, "__new__", { name: "Cheese", qty: "2" }, false);
  assert.strictEqual(card._switchEditTarget("b"), false);
  assert.strictEqual(card._editingUid, "__new__");
  assert.ok(card._items.some((i) => i.uid === "__new__"));
});

test("confirmed discard of Add-item form removes placeholder", () => {
  const items = [{ uid: "__new__", summary: "", description: "", due: null }, ...base()];
  const { card } = makeCard(items, "__new__", { name: "Cheese" }, true);
  assert.strictEqual(card._switchEditTarget("b"), true);
  assert.ok(!card._items.some((i) => i.uid === "__new__"));
});
