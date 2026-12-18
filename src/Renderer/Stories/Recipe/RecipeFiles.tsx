import React, { useMemo, useRef, useState } from "react";
import { Boxes, Check, CodeXml, Cpu, Download, FileCode2, Package, Upload, X } from "lucide-react";
import { catalog, portTypes, type Graph } from "./graph";
import { fileLimit, pack, unpack } from "./bundle";
import { parseScript, sdk, type Script } from "./script";
import "./RecipeFiles.css";

function save(name: string, data: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Load({ label, accept, read }: { label: string; accept: string; read: (raw: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, report] = useState("");
  return <>
    <input hidden type="file" accept={accept} ref={ref} aria-label={label} onChange={async e => {
      const file = e.currentTarget.files?.[0];
      e.currentTarget.value = "";
      if (!file) return;
      try {
        if (file.size > fileLimit) throw Error("2 MB 이하의 파일을 선택하세요.");
        read(await file.text());
        report("");
      } catch (err) { report((err as Error).message); }
    }} />
    <button className="nr-json" onClick={() => ref.current?.click()}><Upload size={15} />{label}</button>
    {error && <p className="nr-error" role="alert">{error}</p>}
  </>;
}

export function PackageDialog({ graph, name, close, load }: {
  graph: Graph; name: string; close: () => void; load: (value: ReturnType<typeof unpack>) => void;
}) {
  const [incoming, stage] = useState<ReturnType<typeof unpack>>();
  const bundle = useMemo(() => pack(incoming?.graph ?? graph, incoming?.name ?? name), [graph, name, incoming]);
  const { native, groups, scripts, recipe } = bundle;
  const json = JSON.stringify(bundle, null, 2);
  const size = new Blob([json]).size;
  return <div className="nr-overlay" onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <dialog open className="nr-dialog nf-package" aria-label="레시피 패키지">
      <div>
        <h2><Package />레시피 패키지<button title="닫기" onClick={close}><X size={18} /></button></h2>
        <p>{incoming ? "가져올 파일" : "현재 그래프"} · {recipe.recipeType === "app" ? "앱 실행" : "Bottle 생성"} · {(size / 1024).toFixed(1)} KB</p>
        <strong className="nf-title">{recipe.name}.bdih.json</strong>
        <div className="nf-counts">
          <span><Cpu size={16} />Native <b>{native.length}</b></span>
          <span><Boxes size={16} />Graph <b>{groups}</b></span>
          <span><FileCode2 size={16} />Script <b>{scripts.length}</b></span>
        </div>
        <p>내부 그래프와 사용한 노드를 한 파일에 담습니다. Native 노드는 버전과 포트 정의를 포함하며, 실행하려면 해당 런처 기능이 필요합니다.</p>
        <details><summary>Native 의존성 · {native.length}종</summary>
          {native.map(n => <div className="nf-row" key={n.kind}>{catalog[n.kind].label}<small>{n.api ?? n.kind} · v{n.version}</small></div>)}
        </details>
        {scripts.map(s => <details key={s.file}><summary>{s.file}</summary>
          <p>요청 권한 · {s.permissions.join(", ") || "없음"}</p><pre>{s.source}</pre></details>)}
        {scripts.length > 0 && <details><summary>bdih.d.ts · SDK 타입 선언 포함</summary><pre>{sdk}</pre></details>}
        <details><summary>패키지 JSON 확인</summary><pre>{json}</pre></details>
        {incoming ? <p>불러오면 현재 그래프를 교체합니다. 실행 취소로 이전 그래프를 복원할 수 있습니다.</p>
          : <p>공유하기 전에 스크립트, 로컬 경로와 입력값을 확인하세요.</p>}
        {size > fileLimit && <p className="nr-error">패키지 크기가 2 MB를 초과했습니다.</p>}
        <footer>
          {incoming ? <>
            <button onClick={() => stage(undefined)}>취소</button>
            <button className="nr-primary" onClick={() => load(incoming)}><Check size={15} />그래프 불러오기</button>
          </> : <>
            <Load label="패키지 가져오기" accept=".json" read={raw => stage(unpack(raw))} />
            <button className="nr-primary" disabled={size > fileLimit}
              onClick={() => save(name + ".bdih.json", json, "application/json")}><Download size={15} />패키지 내보내기</button>
          </>}
        </footer>
      </div>
    </dialog>
  </div>;
}

export function ScriptDialog({ script, close, apply }: {
  script: Script; close: () => void; apply: (next: Script) => void;
}) {
  const [source, change] = useState(script.source);
  const [reference, show] = useState(false);
  const { node, error } = useMemo(() => {
    try { return { node: parseScript(source) }; }
    catch (e) { return { error: (e as Error).message }; }
  }, [source]);
  return <div className="nr-overlay" onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <dialog open className="nr-dialog nf-editor" aria-label="TS 노드 편집">
      <div>
        <h2><CodeXml />TS 노드 편집<button title="편집 닫기" onClick={close}><X size={18} /></button></h2>
        <div className="nf-body">
          <div className="nf-code">
            <div className="nf-tabs">
              <button aria-pressed={!reference} onClick={() => show(false)}>node.ts</button>
              <button aria-pressed={reference} onClick={() => show(true)}>bdih.d.ts</button>
              <button title="현재 파일 저장" onClick={() => reference ? save("bdih.d.ts", sdk) : save((node?.id ?? "node") + ".ts", source)}><Download size={15} /></button>
            </div>
            <textarea key={String(reference)} aria-label={reference ? "SDK 타입 선언" : "TypeScript 원문"} spellCheck={false}
              readOnly={reference} value={reference ? sdk : source} onChange={e => change(e.target.value)} />
          </div>
          <section>
            <h3>노드 미리보기</h3>
            {node ? <>
              <strong>{node.name}</strong>
              <small>{node.category} · {node.id}</small>
              {(["inputs", "outputs"] as const).map(side => <React.Fragment key={side}>
                <h3>{side === "inputs" ? "입력" : "출력"}</h3>
                {node[side].map(p => <div className="nf-row" key={p.id}>{p.label}<small>{p.type === "exec" ? "실행" : portTypes[p.type]}</small></div>)}
              </React.Fragment>)}
              <h3>요청 권한</h3>
              <small>{node.permissions.join(", ") || "없음"}</small>
            </> : <p className="nr-error" role="alert">{error}</p>}
            <p>Storybook은 const와 return, SDK 함수만 해석합니다. 파일 읽기는 예제 경로에서만 동작합니다.</p>
          </section>
        </div>
        <footer>
          <Load label=".ts 가져오기" accept=".ts" read={raw => {
            if (raw.length > 32000) throw Error("32,000자 이하의 파일을 선택하세요.");
            change(raw); show(false);
          }} />
          <button onClick={close}>취소</button>
          <button className="nr-primary" disabled={!node} onClick={() => node && apply(node)}><Check size={15} />노드 적용</button>
        </footer>
      </div>
    </dialog>
  </div>;
}
