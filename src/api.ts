import { EventSourceParserStream } from "eventsource-parser/stream";
import type { ChatTransport, UIMessage, UIMessageChunk } from "ai";

export const defaults = {
  base: "https://api.openai.com/v1",
  key: "",
  remember: false,
  protocol: "Images",
  model: "gpt-image-2.6",
  main: "",
  stream: true,
  size: "1024x1024",
  quality: "auto",
  format: "png",
  background: "auto",
  count: 1,
  dark: false,
};
export type Settings = typeof defaults;
export type Job = { settings: Settings; prompt: string; files: File[] };
export function endpoint(input: string) {
  if (!URL.canParse(input)) throw Error("请输入完整的 Base URL");
  const u = new URL(input);
  if (
    u.protocol !== "https:" &&
    !(
      u.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
    )
  )
    throw Error("请使用 HTTPS 或本机服务");
  if (u.username || u.password || u.search || u.hash)
    throw Error("服务地址不能包含凭据、查询或片段");
  return u.origin + (u.pathname.replace(/\/+$/, "") || "/v1");
}
export function reason(e: unknown) {
  if (e instanceof DOMException && e.name === "QuotaExceededError")
    return "浏览器存储空间不足，请下载作品并清理空间";
  return e instanceof Error ? e.message : String(e);
}
async function request(url: string, init: RequestInit) {
  let r: Response;
  try {
    r = await fetch(url, { ...init, credentials: "omit", redirect: "error" });
  } catch (e) {
    if (init.signal?.aborted) throw e;
    throw Error("无法连接，请检查服务地址、网络和跨域权限 CORS");
  }
  if (!r.ok) {
    const labels: Record<number, string> = {
      401: "鉴权失败，请检查 API Key",
      403: "没有访问权限",
      404: "服务地址或接口不支持",
      405: "接口不支持",
      429: "请求受限，请检查频率与额度",
    };
    const body = await r.text();
    let msg = "";
    if (body.trim().startsWith("{")) {
      try {
        msg = JSON.parse(body)?.error?.message;
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e;
      }
    }
    throw Error(
      [
        r.status,
        labels[r.status] || "请求失败",
        typeof msg === "string" ? msg.slice(0, 240) : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  return r;
}
function auth(s: Settings) {
  if (!s.key.trim()) throw Error("请填写 API Key");
  return { Authorization: "Bearer " + s.key.trim() };
}
export async function models(s: Settings, signal: AbortSignal) {
  const r = await request(endpoint(s.base) + "/models", {
    headers: auth(s),
    signal,
  });
  const list = (await r.json())?.data;
  if (
    !Array.isArray(list) ||
    !list.length ||
    !list.every((x) => typeof x?.id === "string" && x.id.trim())
  )
    throw Error("未收到有效的模型列表，请手动填写模型 ID");
  return [...new Set<string>(list.map((x) => x.id))].sort();
}
async function dataUrl(f: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(f);
  });
}
function unpack(data: unknown, mime: string) {
  if (typeof data !== "string" || !data) throw Error("图片数据缺失");
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], {
    type: mime,
  });
}
type Item = { type?: string; result?: string; url?: string; b64_json?: string };
function output(value: { output?: Item[]; status?: string }) {
  if (value?.status && value.status !== "completed")
    throw Error("生成未完成：" + value.status);
  if (!Array.isArray(value?.output)) throw Error("Responses 返回格式异常");
  return value.output.filter((i) => i?.type === "image_generation_call");
}
async function streamResults(
  r: Response,
  mime: string,
  partial: (blob: Blob) => void,
) {
  if (!r.body) throw Error("响应为空");
  const items: Item[] = [];
  const reader = r.body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream({ onError: "terminate" }))
    .getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || value.data === "[DONE]") break;
      const e = JSON.parse(value.data);
      const type = e.type || value.event;
      if (type === "response.image_generation_call.partial_image")
        partial(unpack(e.partial_image_b64, mime));
      if (
        type === "response.output_item.done" &&
        e.item?.type === "image_generation_call"
      )
        items.push(e.item);
      if (type === "response.completed") {
        const final = output(e.response);
        return final.length ? final : items;
      }
      if (["response.failed", "response.incomplete", "error"].includes(type))
        throw Error(e.response?.error?.message || e.message || "生成未完成");
    }
    if (!items.length) throw Error("图片流提前结束");
    return items;
  } finally {
    await reader.cancel();
  }
}
export async function generate(
  { settings: s, files, prompt }: Job,
  signal: AbortSignal | undefined,
  partial: (blob: Blob) => void,
) {
  const responses = s.protocol === "Responses";
  const mime = "image/" + s.format;
  const params = {
    size: s.size,
    quality: s.quality,
    output_format: s.format,
    background: s.background,
  };
  if (s.format === "jpeg" && s.background === "transparent")
    throw Error("透明背景请选择 PNG 或 WebP");
  const headers = new Headers(auth(s));
  let body: string | FormData;
  let path: string;
  if (responses) {
    path = "/responses";
    const images = await Promise.all(
      files.map(async (file) => ({
        type: "input_image",
        image_url: await dataUrl(file),
      })),
    );
    body = JSON.stringify({
      model: s.main,
      stream: s.stream,
      store: false,
      input: [
        {
          role: "user",
          content: [{ type: "input_text", text: prompt }, ...images],
        },
      ],
      tools: [
        {
          type: "image_generation",
          model: s.model,
          ...params,
          ...(s.stream ? { partial_images: 2 } : {}),
        },
      ],
      tool_choice: { type: "image_generation" },
    });
  } else {
    const fields = { model: s.model, prompt, n: s.count, ...params };
    if (files.length) {
      path = "/images/edits";
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.set(k, String(v));
      for (const f of files)
        form.append(files.length === 1 ? "image" : "image[]", f);
      body = form;
    } else {
      path = "/images/generations";
      body = JSON.stringify(fields);
    }
  }
  if (typeof body === "string") headers.set("Content-Type", "application/json");
  const r = await request(endpoint(s.base) + path, {
    method: "POST",
    headers,
    body,
    signal,
  });
  const items: Item[] = responses
    ? r.headers.get("content-type")?.includes("text/event-stream")
      ? await streamResults(r, mime, partial)
      : output(await r.json())
    : (await r.json())?.data;
  if (!Array.isArray(items) || !items.length)
    throw Error("未收到图片，请检查模型与协议");
  return Promise.all(
    items.map(async (i) => {
      if (!responses && typeof i?.url === "string" && !i.b64_json) {
        const url = new URL(i.url);
        if (!["https:", "http:"].includes(url.protocol))
          throw Error("图片地址无效");
        const blob = await (await request(url.href, { signal })).blob();
        if (!["image/jpeg", "image/png", "image/webp"].includes(blob.type))
          throw Error("图片格式无效");
        return blob;
      }
      return unpack(responses ? i?.result : i?.b64_json, mime);
    }),
  );
}
export const transport: ChatTransport<UIMessage> = {
  reconnectToStream: async () => null,
  async sendMessages({ body, abortSignal }) {
    const job = (body as { job: Job }).job;
    return new ReadableStream<UIMessageChunk>({
      async start(ctrl) {
        const send = (
          type: "data-preview" | "data-images",
          data: Blob | Blob[],
        ) => ctrl.enqueue({ type, data, transient: true });
        try {
          const blobs = await generate(job, abortSignal, (b) =>
            send("data-preview", b),
          );
          abortSignal?.throwIfAborted();
          send("data-images", blobs);
          ctrl.close();
        } catch (e) {
          ctrl.error(e);
        }
      },
    });
  },
};
