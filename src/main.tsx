import { createRoot } from "react-dom/client";
import { useEffect, useState, useRef } from "react";
import { useChat } from "@ai-sdk/react";
import {
  Settings2,
  Settings as Cog,
  Sun,
  Moon,
  Plus,
  ArrowUp,
  Square,
  Box,
  Layers,
  ShieldCheck,
  LoaderCircle,
  X,
} from "lucide-react";
import { defaults, reason, transport, type Job, type Settings } from "./api";
import { db, load, save, work, type Work } from "./storage";
import { Setup, Pop, Choices } from "./settings";
import { Gallery, Photo } from "./gallery";
import { Button } from "./button";
import "./style.css";

const quality: Record<string, string> = {
  auto: "自动",
  low: "低",
  medium: "中",
  high: "高",
};
const ratios: Record<string, string> = {
  "1024x1024": "1:1",
  "1536x1024": "3:2",
  "1024x1536": "2:3",
  "1536x1152": "4:3",
  "1152x1536": "3:4",
  "1536x864": "16:9",
  "864x1536": "9:16",
  auto: "自动",
};
let initial = defaults,
  warning = "";
try {
  initial = load();
} catch (e) {
  warning = reason(e);
}
function App() {
  const [s, set] = useState(initial),
    [ids, models] = useState<string[]>([]),
    [open, setup] = useState(false);
  const [err, error] = useState(warning),
    [prompt, text] = useState(""),
    [files, refs] = useState<File[]>([]),
    [works, show] = useState<Work[]>([]);
  const [preview, partial] = useState<Blob>(),
    [filter, search] = useState(""),
    [drag, hover] = useState(false);
  const upload = useRef<HTMLInputElement>(null),
    editor = useRef<HTMLTextAreaElement>(null),
    job = useRef<Job | null>(null);
  const [database] = useState(db);
  useEffect(() => {
    database
      .then((d) => d.getAll("works"))
      .then(show)
      .catch((e) => error(reason(e)));
  }, [database]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", s.dark);
  }, [s.dark]);
  function update(p: Partial<Settings>) {
    const next = { ...s, ...p };
    try {
      save(next);
      set(next);
      return true;
    } catch (e) {
      error(reason(e));
      return false;
    }
  }
  async function change(w: Work, remove = false) {
    try {
      const d = await database;
      if (remove) await d.delete("works", w.id);
      else await d.put("works", w);
      show((old) =>
        remove
          ? old.filter((i) => i.id !== w.id)
          : old.map((i) => (i.id === w.id ? w : i)),
      );
      return true;
    } catch (e) {
      error(reason(e));
      return false;
    }
  }
  async function add(records: Work[]) {
    show((old) => [...records, ...old]);
    try {
      const tx = (await database).transaction("works", "readwrite");
      await Promise.all([...records.map((r) => tx.store.add(r)), tx.done]);
    } catch (e) {
      error("作品仅在本页可用，请及时下载。" + reason(e));
    }
  }
  const { sendMessage, status, stop, setMessages } = useChat({
    transport,
    onError: (e) => error(reason(e)),
    onData: (part) => {
      if (!job.current) return;
      if (part.type === "data-preview") partial(part.data as Blob);
      if (part.type === "data-images")
        void add((part.data as Blob[]).map((blob) => work(job.current!, blob)));
    },
  });
  const busy = status === "submitted" || status === "streaming";
  async function run() {
    if (job.current) return;
    error("");
    if (!s.key) {
      setup(true);
      return;
    }
    if (!prompt.trim()) {
      editor.current?.focus();
      error("请先输入提示词");
      return;
    }
    job.current = { settings: s, prompt: prompt.trim(), files };
    try {
      await sendMessage({ text: prompt }, { body: { job: job.current } });
    } finally {
      job.current = null;
      partial(undefined);
      setMessages([]);
    }
  }
  function attach(list: FileList) {
    const incoming = Array.from(list);
    if (
      incoming.some(
        (f) =>
          !["image/png", "image/jpeg", "image/webp"].includes(f.type) ||
          !f.size ||
          f.size > 50 * 1024 * 1024,
      )
    ) {
      error("请使用不超过 50 MB 的 PNG、JPEG 或 WebP 图片");
      return;
    }
    error("");
    refs((old) => [...old, ...incoming]);
  }
  function select(
    k: "size" | "quality" | "background" | "format" | "count",
    label: string,
    options: Record<string, string>,
  ) {
    return (
      <div className="parameter-field">
        <span>{label}</span>
        <Pop name={label} label={options[s[k]]}>
          <Choices
            options={options}
            value={String(s[k])}
            change={(value) =>
              update({ [k]: k === "count" ? Number(value) : value })
            }
          />
        </Pop>
      </div>
    );
  }
  return (
    <>
      <header>
        <a className="header-link" href="/verify">
          <ShieldCheck size={19} />
          图片验证
        </a>
        <Button
          size="icon"
          variant="ghost"
          aria-label="切换主题"
          onClick={() => update({ dark: !s.dark })}
        >
          {s.dark ? <Moon /> : <Sun />}
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label="设置"
          onClick={() => setup(true)}
        >
          <Cog />
        </Button>
      </header>
      <main>
        <section className="hero">
          <h1>描述你想创作的画面</h1>
          <div
            className={"composer " + (drag ? "drag" : "")}
            onDragOver={(e) => {
              e.preventDefault();
              hover(true);
            }}
            onDragLeave={() => hover(false)}
            onDrop={(e) => {
              e.preventDefault();
              hover(false);
              attach(e.dataTransfer.files);
            }}
            onPaste={(e) => {
              if (e.clipboardData.files.length) {
                e.preventDefault();
                attach(e.clipboardData.files);
              }
            }}
          >
            {files.length > 0 && (
              <div className="row flex-wrap mb-3">
                {files.map((f, i) => (
                  <div className="thumb" key={i}>
                    <Photo blob={f} alt={f.name} />
                    <button
                      aria-label="移除参考图"
                      onClick={() => refs(files.filter((_, j) => j !== i))}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <textarea
              ref={editor}
              placeholder="输入提示词，或拖入参考图片…"
              value={prompt}
              onChange={(e) => text(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void run();
                }
              }}
            />
            <div className="row bar">
              <input
                hidden
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                ref={upload}
                onChange={(e) => {
                  if (e.target.files) attach(e.target.files);
                  e.target.value = "";
                }}
              />
              <Button
                size="icon"
                variant="outline"
                title="添加参考图"
                aria-label="添加参考图"
                onClick={() => upload.current?.click()}
              >
                <Plus />
              </Button>
              <span className="divider desktop" />
              <Pop
                name="图片模型"
                label={
                  <>
                    <Box />
                    <span className="truncate max-w-36">{s.model}</span>
                  </>
                }
              >
                <input
                  placeholder="搜索或输入模型 ID"
                  value={filter}
                  onChange={(e) => search(e.target.value)}
                />
                <Choices
                  options={Object.fromEntries(
                    [...new Set([filter.trim(), s.model, ...ids])]
                      .filter(
                        (v) =>
                          v &&
                          v.toLowerCase().includes(filter.trim().toLowerCase()),
                      )
                      .map((v) => [v, v]),
                  )}
                  value={s.model}
                  change={(model) => {
                    update({ model });
                    search("");
                  }}
                />
                <Button variant="ghost" size="sm" onClick={() => setup(true)}>
                  <Cog />
                  连接设置
                </Button>
              </Pop>
              <div className="desktop">
                <Pop
                  name="画面比例"
                  label={
                    <>
                      <Square />
                      {ratios[s.size]}
                    </>
                  }
                >
                  <Choices
                    options={ratios}
                    value={s.size}
                    change={(size) => update({ size })}
                  />
                </Pop>
                <Pop
                  name="质量"
                  label={
                    <>
                      <Layers />
                      {quality[s.quality]}画质
                    </>
                  }
                >
                  <Choices
                    options={quality}
                    value={s.quality}
                    change={(quality) => update({ quality })}
                  />
                </Pop>
              </div>
              <Pop name="更多参数" label={<Settings2 />} chevron={false}>
                <div className="stack min-w-48">
                  <div className="mobile stack">
                    {select("size", "比例", ratios)}
                    {select("quality", "画质", quality)}
                  </div>
                  {s.protocol === "Images" &&
                    select("count", "生成数量", {
                      1: "1 张",
                      2: "2 张",
                      3: "3 张",
                      4: "4 张",
                    })}
                  {select("format", "输出格式", {
                    png: "PNG",
                    jpeg: "JPEG",
                    webp: "WebP",
                  })}
                  {select("background", "背景", {
                    auto: "自动",
                    opaque: "不透明",
                    transparent: "透明",
                  })}
                </div>
              </Pop>
              <Button
                className="run ml-auto"
                onClick={() => {
                  if (busy) void stop();
                  else void run();
                }}
              >
                {busy ? (
                  <>
                    <LoaderCircle className="animate-spin" />
                    停止
                  </>
                ) : (
                  <>
                    生成
                    <ArrowUp />
                  </>
                )}
              </Button>
            </div>
          </div>
          {err && (
            <button className="error" role="alert" onClick={() => error("")}>
              {err} ×
            </button>
          )}
          {preview && (
            <div className="preview" role="status" aria-label="生成预览">
              <Photo blob={preview} alt="生成预览" />
            </div>
          )}
        </section>
        <Gallery
          works={works}
          change={change}
          reuse={(w, edit) => {
            text(w.prompt);
            refs(
              edit
                ? [
                    new File(
                      [w.blob],
                      "reference." + w.blob.type.split("/")[1],
                      { type: w.blob.type },
                    ),
                  ]
                : [],
            );
            setTimeout(() => editor.current?.focus(), 100);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      </main>
      {open && (
        <Setup
          initial={s}
          list={ids}
          close={() => setup(false)}
          commit={(next, list) => {
            save(next);
            set(next);
            models(list);
            setup(false);
            error("");
          }}
        />
      )}
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
if (/^\/verify\/?$/.test(window.location.pathname)) {
  document.documentElement.classList.toggle("dark", initial.dark);
  void import("./verify").then(({ Verify }) => root.render(<Verify />));
} else {
  root.render(<App />);
}
