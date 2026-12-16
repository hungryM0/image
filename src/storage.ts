import { openDB, type DBSchema } from "idb";
import { defaults, endpoint, type Settings, type Job } from "./api.ts";
const config = "atelier.settings",
  secret = "atelier.key";
type Stores = {
  local: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  session: Pick<Storage, "getItem" | "setItem" | "removeItem">;
};
const browserStores = (): Stores => ({
  local: localStorage,
  session: sessionStorage,
});
export function load(stores: Stores = browserStores()) {
  const raw = stores.local.getItem(config);
  const prefs = raw ? JSON.parse(raw) : {};
  if (!prefs || typeof prefs !== "object" || Array.isArray(prefs))
    throw Error("本地设置损坏，请重新配置");
  for (const [k, v] of Object.entries(prefs)) {
    if (
      k === "key" ||
      !(k in defaults) ||
      typeof v !== typeof defaults[k as keyof Settings]
    )
      throw Error("本地设置损坏，请重新配置");
  }
  const s: Settings = { ...defaults, ...prefs };
  const token = JSON.parse(
    (s.remember ? stores.local : stores.session).getItem(secret) ?? "null",
  );
  return {
    ...s,
    key:
      token?.base === endpoint(s.base) && typeof token.key === "string"
        ? token.key
        : "",
  };
}
export function save(
  { key, ...prefs }: Settings,
  stores: Stores = browserStores(),
) {
  const target = prefs.remember ? stores.local : stores.session;
  const other = prefs.remember ? stores.session : stores.local;
  const overrides = Object.fromEntries(
    Object.entries(prefs).filter(
      ([k, v]) => v !== defaults[k as keyof Settings],
    ),
  );
  if (key)
    target.setItem(secret, JSON.stringify({ base: endpoint(prefs.base), key }));
  else target.removeItem(secret);
  other.removeItem(secret);
  stores.local.setItem(config, JSON.stringify(overrides));
}
export function work({ prompt, settings: s }: Job, blob: Blob) {
  const { protocol, main, model, size, quality, background, format } = s;
  return {
    id: crypto.randomUUID(),
    time: Date.now(),
    star: false,
    blob,
    prompt,
    protocol,
    main,
    model,
    size,
    quality,
    background,
    format,
  };
}
export type Work = ReturnType<typeof work>;
interface Schema extends DBSchema {
  works: { key: string; value: Work };
}
export const db = () =>
  openDB<Schema>("atelier", 1, {
    upgrade(d) {
      d.createObjectStore("works", { keyPath: "id" });
    },
  });
