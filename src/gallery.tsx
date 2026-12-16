import { useEffect, useState } from "react";
import {
  ArrowDownWideNarrow,
  Download,
  Heart,
  Search,
  Trash2,
  Copy,
  ScanLine,
  X,
} from "lucide-react";
import { Button } from "./button";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";
import { Modal, Pop, Choices } from "./settings";
import type { Work } from "./storage";
export function Photo({ blob, alt }: { blob: Blob; alt: string }) {
  const [src, set] = useState<string>();
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img src={src} alt={alt} loading="lazy" />;
}
function download(w: Work) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(w.blob);
  a.download = "Atelier-" + w.id + "." + w.blob.type.split("/")[1];
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function Gallery({
  works,
  change,
  reuse,
}: {
  works: Work[];
  change: (w: Work, remove?: boolean) => Promise<boolean>;
  reuse: (w: Work, edit: boolean) => void;
}) {
  const [favorites, fav] = useState(false),
    [q, search] = useState(""),
    [sort, order] = useState("new"),
    [id, select] = useState(""),
    [searching, toggle] = useState(false);
  const list = works
    .filter(
      (w) =>
        (!favorites || w.star) &&
        w.prompt.toLowerCase().includes(q.trim().toLowerCase()),
    )
    .sort((a, b) => (sort === "new" ? b.time - a.time : a.time - b.time));
  const current = works.find((w) => w.id === id);
  const actions = (w: Work) => (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={w.star ? "取消收藏" : "收藏作品"}
        onClick={() => change({ ...w, star: !w.star })}
      >
        <Heart fill={w.star ? "currentColor" : "none"} />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="下载"
        onClick={() => download(w)}
      >
        <Download />
      </Button>
    </>
  );
  return (
    <section className="gallery">
      <div className="row tools">
        <h2>我的作品</h2>
        <span className="count">{list.length}</span>
        <ToggleGroup
          className="tabs ml-auto"
          aria-label="作品筛选"
          value={[favorites ? "favorites" : "all"]}
          deselectable={false}
          onValueChange={([value]) => fav(value === "favorites")}
        >
          <Toggle value="all">全部</Toggle>
          <Toggle value="favorites">
            <Heart size={14} />
            收藏
          </Toggle>
        </ToggleGroup>
        <span className="divider" />
        <Button
          variant="ghost"
          size="icon"
          aria-label="搜索"
          onClick={() => {
            toggle(!searching);
            search("");
          }}
        >
          {searching ? <X /> : <Search />}
        </Button>
        <Pop
          name="排序"
          label={
            <>
              <ArrowDownWideNarrow />
              <span className="desktop">
                {sort === "new" ? "最新优先" : "最早优先"}
              </span>
            </>
          }
        >
          <Choices
            value={sort}
            options={{ new: "最新优先", old: "最早优先" }}
            change={order}
          />
        </Pop>
      </div>
      {searching && (
        <input
          autoFocus
          placeholder="搜索提示词"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {list.length ? (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 mt-6">
          {list.map((w) => (
            <article key={w.id}>
              <button onClick={() => select(w.id)}>
                <Photo blob={w.blob} alt={w.prompt} />
              </button>
              <div className="actions">{actions(w)}</div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty">
          <div className="prints" aria-hidden="true">
            <i />
            <i />
            <i>
              <b />
            </i>
          </div>
          <h3>
            {q ? "没有匹配的作品" : favorites ? "还没有收藏" : "还没有作品"}
          </h3>
          <p>
            {q
              ? "换个关键词试试"
              : favorites
                ? "点击作品上的爱心即可收藏"
                : "生成的图片会保存在这里"}
          </p>
        </div>
      )}
      {current && (
        <Modal wide title="作品详情" close={() => select("")}>
          <Photo blob={current.blob} alt={current.prompt} />
          <p className="my-4 whitespace-pre-wrap break-all">{current.prompt}</p>
          <small>
            {[
              current.protocol,
              current.protocol === "Responses" ? current.main : "",
              current.model,
              current.size,
              current.quality,
              current.format,
              current.background,
              new Date(current.time).toLocaleString(),
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
          <div className="row flex-wrap mt-4">
            {actions(current)}
            <Button
              aria-label="删除"
              size="icon"
              variant="ghost"
              onClick={async () => {
                if (
                  confirm("永久删除这张作品？") &&
                  (await change(current, true))
                )
                  select("");
              }}
            >
              <Trash2 />
            </Button>
            <Button
              className="ml-auto"
              variant="outline"
              onClick={() => {
                reuse(current, false);
                select("");
              }}
            >
              <Copy />
              复用提示词
            </Button>
            <Button
              onClick={() => {
                reuse(current, true);
                select("");
              }}
            >
              <ScanLine />
              继续编辑
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}
