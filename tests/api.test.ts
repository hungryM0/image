import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults, endpoint, generate, models, type Job } from "../src/api.ts";
import { work } from "../src/storage.ts";
const settings = { ...defaults, key: "fake" };
const job: Job = { settings, prompt: "山", files: [] };
const controller = new AbortController();
const noop = () => {};
test("默认图片模型使用 gpt-image-2.6", () => {
  assert.equal(defaults.model, "gpt-image-2.6");
  assert.equal(defaults.main, "");
});
test("地址规范化与边界", () => {
  assert.equal(endpoint("https://example.test/"), "https://example.test/v1");
  assert.equal(
    endpoint("https://example.test/api/v1///"),
    "https://example.test/api/v1",
  );
  assert.throws(() => endpoint("https://a.test/?key=x"));
  assert.throws(() => endpoint("http://a.test"));
});
test("模型列表", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, settings.base + "/models");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer fake");
    return Response.json({ data: [{ id: "b" }, { id: "a" }, { id: "a" }] });
  });
  assert.deepEqual(await models(settings, controller.signal), ["a", "b"]);
});
test("文生图和远程图片不传密钥", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url === "https://cdn.test/img") {
      assert.equal(init.headers, undefined);
      return new Response(new Blob(["url"], { type: "image/png" }));
    }
    assert.equal(url, settings.base + "/images/generations");
    assert.equal(JSON.parse(String(init.body)).prompt, "山");
    return Response.json({
      data: [{ b64_json: "YWJj" }, { url: "https://cdn.test/img" }],
    });
  });
  const results = await generate(job, undefined, noop);
  assert.deepEqual(await Promise.all(results.map((b) => b.text())), [
    "abc",
    "url",
  ]);
  assert.ok(!JSON.stringify(work(job, results[0])).includes("fake"));
});
test("多张参考图", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.ok(url.endsWith("/images/edits"));
    assert.ok(init.body instanceof FormData);
    assert.equal(init.body.getAll("image[]").length, 2);
    return Response.json({ data: [{ b64_json: "YQ==" }] });
  });
  await generate(
    { ...job, files: [new File(["a"], "a.png"), new File(["b"], "b.png")] },
    undefined,
    noop,
  );
});
const responses = { ...job, settings: { ...settings, protocol: "Responses" } };
const output = [{ type: "image_generation_call", result: "YQ==" }];
test("非流式 Responses", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.ok(url.endsWith("/responses"));
    const b = JSON.parse(String(init.body));
    assert.equal(b.stream, false);
    assert.equal(b.model, settings.main);
    assert.equal(b.tools[0].model, settings.model);
    return Response.json({ output });
  });
  const [result] = await generate(
    { ...responses, settings: { ...responses.settings, stream: false } },
    undefined,
    noop,
  );
  assert.equal(await result.text(), "a");
});
test("流式预览、去重及最终图片", async (t) => {
  const events = [
    {
      type: "response.image_generation_call.partial_image",
      partial_image_b64: "Yg==",
    },
    { type: "response.output_item.done", item: output[0] },
    { type: "response.completed", response: { output } },
  ];
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join(""),
        { headers: { "Content-Type": "text/event-stream" } },
      ),
  );
  const previews: Blob[] = [];
  const result = await generate(responses, undefined, (b) => previews.push(b));
  assert.equal(await previews[0].text(), "b");
  assert.equal(result.length, 1);
  assert.equal(await result[0].text(), "a");
});
test("不重试失败的请求", async (t) => {
  let total = 0;
  t.mock.method(globalThis, "fetch", async () => {
    total++;
    return new Response(null, { status: 429 });
  });
  await assert.rejects(generate(job, undefined, noop), /请求受限/);
  assert.equal(total, 1);
});
test("异常结果", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ output: [] }));
  await assert.rejects(generate(responses, undefined, noop), /未收到图片/);
});
test("取消请求", async (t) => {
  t.mock.method(globalThis, "fetch", async (_: string, opt: RequestInit) =>
    opt.signal?.throwIfAborted(),
  );
  await assert.rejects(generate(job, AbortSignal.abort(), noop), {
    name: "AbortError",
  });
});
