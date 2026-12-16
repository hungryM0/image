import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults } from "../src/api.ts";
import { load, save } from "../src/storage.ts";
function storage() {
  const values = new Map<string, string>();
  return {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
    removeItem: (k: string) => {
      values.delete(k);
    },
  };
}
function stores() {
  return { local: storage(), session: storage() };
}
test("保存默认设置不会固化默认值", () => {
  const s = stores();
  save({ ...defaults, dark: true }, s);
  assert.deepEqual(JSON.parse(s.local.getItem("atelier.settings")!), {
    dark: true,
  });
  assert.equal(load(s).model, "gpt-image-2.6");
});
test("未覆盖的字段读取当前默认值", () => {
  const s = stores();
  save({ ...defaults, dark: true }, s);
  const previous = defaults.model;
  try {
    defaults.model = "future-default";
    assert.equal(load(s).model, "future-default");
  } finally {
    defaults.model = previous;
  }
});
test("显式配置刷新保留且读取不改写存储", () => {
  const s = stores();
  save({ ...defaults, model: "custom-image", key: "secret" }, s);
  const raw = s.local.getItem("atelier.settings");
  assert.equal(load(s).model, "custom-image");
  assert.equal(load(s).key, "secret");
  assert.equal(s.local.getItem("atelier.settings"), raw);
});
test("恢复默认清除覆盖项", () => {
  const s = stores();
  save({ ...defaults, model: "custom-image" }, s);
  save({ ...load(s), model: defaults.model }, s);
  assert.deepEqual(JSON.parse(s.local.getItem("atelier.settings")!), {});
});
test("切换地址不复用密钥，长期保存关闭会清除长期密钥", () => {
  const s = stores();
  save({ ...defaults, key: "secret", remember: true }, s);
  save({ ...load(s), remember: false }, s);
  assert.equal(s.local.getItem("atelier.key"), null);
  assert.equal(load(s).key, "secret");
  s.local.setItem(
    "atelier.settings",
    JSON.stringify({ base: "https://other.test/v1" }),
  );
  assert.equal(load(s).key, "");
});
