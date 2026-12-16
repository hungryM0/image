import { useState, useRef, useEffect, type ReactNode } from "react";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogClose,
} from "@ui-sdk/react/dialog";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverClose,
} from "@ui-sdk/react/popover";
import {
  Eye,
  EyeOff,
  RefreshCw,
  X,
  ChevronDown,
  Check,
  LoaderCircle,
} from "lucide-react";
import { defaults, models, endpoint, reason, type Settings } from "./api";
import { Button, buttonVariants } from "./button";
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle";

export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogBackdrop className="overlay" />
      <DialogContent
        aria-describedby={undefined}
        className={"panel modal " + (wide ? "wide" : "")}
      >
        <div className="row justify-between mb-4">
          <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
          <DialogClose
            className={buttonVariants({ variant: "ghost", size: "icon" })}
            aria-label="关闭"
          >
            <X />
          </DialogClose>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}
export function Pop({
  label,
  children,
  name,
  chevron = true,
}: {
  label: ReactNode;
  children: ReactNode;
  name: string;
  chevron?: boolean;
}) {
  return (
    <Popover>
      <PopoverTrigger
        className={buttonVariants({
          variant: "ghost",
          size: "sm",
          className: "param",
        })}
        aria-label={name}
        title={name}
      >
        {label}
        {chevron && <ChevronDown className="size-3! opacity-60" />}
      </PopoverTrigger>
      <PopoverContent
        aria-label={name}
        className="panel popup"
        collisionPadding={12}
        sideOffset={8}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
export function Choices({
  options,
  value,
  change,
}: {
  options: Record<string, string>;
  value: string;
  change: (v: string) => void;
}) {
  return (
    <>
      {Object.entries(options).map(([k, v]) => (
        <PopoverClose
          key={k}
          className={buttonVariants({
            size: "sm",
            variant: "ghost",
            className: "w-full justify-between!",
          })}
          onClick={() => change(k)}
        >
          <span className="truncate">{v}</span>
          {k === value && <Check />}
        </PopoverClose>
      ))}
    </>
  );
}
export function Setup({
  initial,
  list,
  close,
  commit,
}: {
  initial: Settings;
  list: string[];
  close: () => void;
  commit: (s: Settings, list: string[]) => void;
}) {
  const [s, set] = useState(initial),
    [show, reveal] = useState(false),
    [ids, setIds] = useState(list),
    [loading, wait] = useState(false),
    [err, error] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  function update(p: Partial<Settings>) {
    error("");
    if ("base" in p || "key" in p) {
      active.current?.abort();
      wait(false);
      setIds([]);
    }
    set({ ...s, ...p });
  }
  async function fetchModels() {
    const c = new AbortController();
    active.current = c;
    wait(true);
    error("");
    try {
      const result = await models(s, c.signal);
      if (!c.signal.aborted) setIds(result);
    } catch (e) {
      if (!c.signal.aborted) error(reason(e));
    } finally {
      if (!c.signal.aborted) wait(false);
    }
  }
  function submit() {
    try {
      if (!s.model.trim() || (s.protocol === "Responses" && !s.main.trim()))
        throw Error("请填写模型 ID");
      commit(
        {
          ...s,
          base: endpoint(s.base.trim()),
          model: s.model.trim(),
          main: s.main.trim(),
          key: s.key.trim(),
          remember: s.remember && !!s.key.trim(),
        },
        ids,
      );
    } catch (e) {
      error(reason(e));
    }
  }
  return (
    <Modal title="连接设置" close={close}>
      <div className="stack">
        <ToggleGroup
          className="tabs"
          aria-label="请求协议"
          value={[s.protocol]}
          deselectable={false}
          onValueChange={([protocol]) => update({ protocol })}
        >
          {["Images", "Responses"].map((protocol) => (
            <Toggle key={protocol} value={protocol}>
              {protocol}
            </Toggle>
          ))}
        </ToggleGroup>
        <label>
          Base URL
          <input
            value={s.base}
            placeholder="https://api.openai.com/v1"
            onChange={(e) =>
              update({ base: e.target.value, key: "", remember: false })
            }
          />
        </label>
        <div>
          <label htmlFor="key">API Key</label>
          <div className="row">
            <input
              id="key"
              placeholder="sk-…"
              type={show ? "text" : "password"}
              autoComplete="off"
              value={s.key}
              onChange={(e) => update({ key: e.target.value })}
            />
            <Button
              variant="outline"
              size="icon"
              aria-label="显示或隐藏密钥"
              onClick={() => reveal(!show)}
            >
              {show ? <EyeOff /> : <Eye />}
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="清除密钥"
              onClick={() => update({ key: "", remember: false })}
            >
              <X />
            </Button>
          </div>
        </div>
        <div>
          <label className="row">
            <input
              type="checkbox"
              checked={s.remember}
              onChange={(e) => update({ remember: e.target.checked })}
            />
            在此设备记住密钥
          </label>
          {s.remember && (
            <p className="hint">
              密钥会以明文保存在本机浏览器，请勿在共享设备开启。
            </p>
          )}
        </div>
        <section className="model-settings">
          <div className="row justify-between">
            <h3>模型</h3>
            <Button
              variant="ghost"
              size="sm"
              disabled={loading || !s.key.trim()}
              onClick={fetchModels}
            >
              {loading ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <RefreshCw />
              )}
              {ids.length ? "刷新列表" : "获取列表"}
            </Button>
          </div>
          <datalist id="models">
            {ids.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>
          {s.protocol === "Responses" && (
            <label>
              主模型
              <input
                list="models"
                placeholder="选择支持图像工具的主模型 ID"
                value={s.main}
                onChange={(e) => update({ main: e.target.value })}
              />
            </label>
          )}
          <div>
            <div className="row justify-between">
              <label htmlFor="image-model">图片模型</label>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => update({ model: defaults.model })}
              >
                恢复默认
              </Button>
            </div>
            <input
              id="image-model"
              list="models"
              value={s.model}
              onChange={(e) => update({ model: e.target.value })}
            />
          </div>
          {ids.length > 0 && <small>已获取 {ids.length} 个模型</small>}
        </section>
        {s.protocol === "Responses" && (
          <label className="row">
            <input
              type="checkbox"
              checked={s.stream}
              onChange={(e) => update({ stream: e.target.checked })}
            />
            流式预览
          </label>
        )}
        {err && <p role="alert">{err}</p>}
        <Button disabled={loading} onClick={submit}>
          保存设置
        </Button>
      </div>
    </Modal>
  );
}
