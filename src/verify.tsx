import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  FileImage,
  LoaderCircle,
  ShieldAlert,
  Upload,
} from "lucide-react";
import {
  Context,
  Reader,
  createC2pa,
  type ManifestStore,
} from "@contentauth/c2pa-web";
import wasmUrl from "@contentauth/c2pa-web/resources/c2pa.wasm?url";
import { Button } from "./button";

const formats = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const labels = {
  Trusted: "凭证有效，签名者受信任",
  Valid: "凭证有效，签名者未获信任",
  Invalid: "凭证校验失败",
};

let runtime: ReturnType<typeof createC2pa> | undefined;

function getRuntime() {
  runtime ??= createC2pa({
    wasmSrc: new URL(wasmUrl, window.location.href).href,
  }).catch((error: unknown) => {
    runtime = undefined;
    throw error;
  });
  return runtime;
}

export function Verify() {
  const [file, setFile] = useState<File>();
  const [thumbnail, setThumbnail] = useState<{ file: File; url: string }>();
  const [store, setStore] = useState<ManifestStore | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const preview = thumbnail?.file === file ? thumbnail?.url : undefined;

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setThumbnail({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function selectFile(candidate?: File) {
    if (!candidate || busy) return;
    setStore(undefined);
    if (
      !formats.includes(candidate.type) ||
      !candidate.size ||
      candidate.size > 50 * 1024 * 1024
    ) {
      setFile(undefined);
      setError("请选择非空的 PNG、JPEG、WebP 或 GIF 图片，大小不超过 50 MiB。");
      return;
    }
    setError("");
    setFile(candidate);
  }

  async function verify() {
    if (!file || !preview || busy) return;
    setBusy(true);
    setError("");
    setStore(undefined);
    try {
      const image = new Image();
      image.src = preview;
      await image.decode();
      const reader = await Reader.fromBlob(
        await getRuntime(),
        file.type,
        file,
        new Context({
          verify: {
            verifyTrust: true,
            verifyAfterReading: true,
            remoteManifestFetch: false,
            ocspFetch: false,
          },
        }),
      );
      if (!reader) {
        setStore(null);
        return;
      }
      try {
        setStore(await reader.manifestStore());
      } finally {
        await reader.free();
      }
    } catch (cause) {
      setError(
        `无法验证图片：${cause instanceof Error ? cause.message : String(cause)}`,
      );
    } finally {
      setBusy(false);
    }
  }

  const state = store?.validation_state;
  const manifest = store?.active_manifest
    ? store.manifests?.[store.active_manifest]
    : undefined;
  const details = [
    ["标题", manifest?.title],
    [
      "凭证创建工具",
      manifest?.claim_generator_info?.map(({ name }) => name).join("、") ||
        manifest?.claim_generator,
    ],
    ["签名者", manifest?.signature_info?.common_name],
    ["证书签发者", manifest?.signature_info?.issuer],
    ["签名时间", manifest?.signature_info?.time],
  ].filter(([, value]) => value);

  return (
    <>
      <header>
        <a className="header-link" href="/">
          <ArrowLeft size={16} /> 图片生成
        </a>
      </header>
      <main className="verify-page">
        <h1>验证图片来源</h1>
        <div
          className="verify-card"
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = busy ? "none" : "copy";
          }}
          onDrop={(event) => {
            event.preventDefault();
            selectFile(event.dataTransfer.files[0]);
          }}
        >
          <input
            ref={picker}
            hidden
            type="file"
            accept={formats.join(",")}
            onChange={(event) => {
              selectFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          {file ? (
            <div className="verify-selected">
              {preview && <img src={preview} alt={file.name} />}
              <div className="row verify-file">
                <FileImage size={18} />
                <span>{file.name}</span>
              </div>
              <div className="row verify-actions">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => picker.current?.click()}
                >
                  更换图片
                </Button>
                <Button
                  disabled={busy || !preview}
                  onClick={() => void verify()}
                >
                  {busy ? (
                    <>
                      <LoaderCircle className="animate-spin" />
                      正在验证
                    </>
                  ) : (
                    "验证图片"
                  )}
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="verify-dropzone"
              onClick={() => picker.current?.click()}
            >
              <span className="verify-upload-icon">
                <Upload size={23} />
              </span>
              <strong>选择图片或拖放到这里</strong>
              <span>PNG、JPEG、WebP、GIF · 最大 50 MiB</span>
            </button>
          )}
        </div>
        {error && (
          <p className="verify-error" role="alert">
            {error}
          </p>
        )}
        {store !== undefined && (
          <section className="verify-result" aria-live="polite">
            <h2 className="row">
              {state === "Trusted" || state === "Valid" ? (
                <Check size={20} />
              ) : (
                <ShieldAlert size={20} />
              )}
              {store === null
                ? "未找到内嵌的 C2PA 凭证"
                : state
                  ? labels[state]
                  : "已读取凭证，校验状态未知"}
            </h2>
            {details.length > 0 && (
              <dl className="verify-details">
                {details.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {store && (
              <details className="verify-raw">
                <summary>查看凭证与校验详情</summary>
                <pre>{JSON.stringify(store, null, 2)}</pre>
              </details>
            )}
          </section>
        )}
      </main>
    </>
  );
}
