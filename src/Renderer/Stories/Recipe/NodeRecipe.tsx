import React, { useRef, useState } from "react";
import {
  Background, Controls, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider,
  applyEdgeChanges, applyNodeChanges, useReactFlow, useViewport, useNodeConnections, useUpdateNodeInternals,
  type NodeProps, type XYPosition,
} from "@xyflow/react";
import {
  Gamepad2, Package, FileCode2, Bug, Zap, ScanSearch, ChevronDown, Database, Monitor, GitBranch, GitMerge, Split, Repeat2,
  Cpu, Route, Layers, ArrowRight, Box, Braces, Check, CheckCircle2, CircleAlert, Copy, Download,
  GripVertical, Link2Off, ListTree, MousePointer2, PanelLeft,
  PanelRight, Pencil, Play, Plus, Redo2, Search, SquareTerminal, Trash2,
  Undo2, Variable, Workflow, X, FolderSearch, FileText, FileJson, ListFilter, Boxes, Group, Ungroup, ArrowLeft, Scissors,
} from "lucide-react";
import "@xyflow/react/dist/style.css";
import "./NodeRecipe.css";
import { Choice, choiceList, PinEditor, InstanceValue, EnumEditor } from "./InterfaceEditor";
import { PackageDialog, ScriptDialog } from "./RecipeFiles";
import { DebugView } from "./DebugView";
import { assignBlock, CategoryBlocks } from "./CategoryBlocks";
import {
  appFields, comparisons, stringOps, editable, customGraph, isInterface, syncEnums, catalog, compatible, connect, example, inputSource, makeNode, serialize, resultChoices, collapse, expand, ports, portTypes,
  allowed, events, flatten, inputTypes, pathRules, type RecipeType, type Graph, type Kind, type RecipeNode,
} from "./graph";

import { exampleApps, launchEntries, mergeApps, type AppRecord } from "./apps";
import { registrationGraph, scriptGraph, bottleGraph, discoveryGraph, hoyoGraph, customWineGraph, logicGraph, launches, launchGraph, builtinTemplates, graphicsGraph, type LaunchExample } from "./launchExamples";
import { downloadPath, bottleFields, bottleNames, builtinWine, customWine, defaultDXMT, graphicsOptions, wineOptions } from "./bottles";
import type { ProcessPreview } from "./launchPreview";
import { defaultApp, files, plan, searchFiles, type Scenario } from "./preview";

import { directories, options, sampleFiles } from "./inputs";
import { matchesNode, templateCopy, suggestions, type Anchor, type Suggestion } from "./nodeMenu";

const icons = {
  typescript: FileCode2, stringOp: FileText, between: Scissors, split: Split, parseJson: FileJson, getField: ListFilter,
  appStart: Zap, bottleStart: Zap, installStart: Zap, create: Database, register: ScanSearch, branch: Split, emit: ArrowRight, receive: Zap, switch: Split,
  bottle: Database, wine: Cpu, graphics: Monitor, if: GitBranch, and: GitMerge, or: Split, for: Repeat2,
  runtime: Cpu, command: SquareTerminal, windows: Route, curl: Download, vulkan: Layers, customInput: ArrowRight, customOutput: ArrowLeft,
  directory: FolderSearch, file: FileText, manifest: FileJson, appInfo: Gamepad2, compare: ListFilter, custom: Boxes, variable: Variable, constant: Box, prefix: Workflow, launch: Play, shell: SquareTerminal };
const colors = {
  typescript: "#6fdfca", stringOp: "#93b8ff", between: "#93b8ff", split: "#93b8ff", parseJson: "#93b8ff", getField: "#93b8ff",
  appStart: "#ff9c79", bottleStart: "#ff9c79", installStart: "#ff9c79", create: "#6bdeca", register: "#6bdeca", branch: "#ff92ac", emit: "#ffbb72", receive: "#ffbb72", switch: "#ff97b5",
  bottle: "#6bdeca", wine: "#79afff", graphics: "#9cb5ff", if: "#ff92ac", and: "#ff92ac", or: "#ff92ac", for: "#ffb58a",
  runtime: "#79afff", command: "#6ec9ff", windows: "#efba7a", curl: "#67d5ae", vulkan: "#9cb5ff", customInput: "#dca2ff", customOutput: "#dca2ff",
  directory: "#67d5ce", file: "#67d5ce", manifest: "#7ac7ff", appInfo: "#6bdeca", compare: "#ff92ac", custom: "#dca2ff", variable: "#bd9aff", constant: "#5edbc2", prefix: "#79afff", launch: "#79afff", shell: "#f5b66e" };
const groups: [string, Kind[]][] = [
  ["이벤트와 실행", ["appStart", "bottleStart", "installStart", "branch", "create", "launch", "register", "emit", "receive", "switch"]],
  ["데이터", ["appInfo", "bottle", "variable", "constant"]],
  ["문자열과 파싱", ["stringOp", "between", "split", "parseJson", "getField"]],
  ["실행 환경", ["wine", "graphics", "vulkan", "manifest", "prefix", "runtime"]],
  ["조건과 반복", ["compare", "if", "and", "or", "for"]], ["파일", ["directory", "file", "curl"]],
  ["실행 방식", ["command", "windows"]], ["사용자 정의", ["typescript", "shell", "custom"]],
];
const fit = { padding: 0.21, maxZoom: 1.15 };
const transferType = "application/x-bdih-recipe-node";
const selectors: Partial<Record<Kind, Record<string, string>>> = {
  appInfo: appFields, compare: comparisons, stringOp: stringOps, bottle: bottleFields, wine: wineOptions, graphics: graphicsOptions,
};
const SelectValue = React.createContext<(id: string, value: string) => void>(() => {});
const Results = React.createContext(new Map<string, string>());
const Replaying = React.createContext(false);

function Badge({ kind }: { kind: Kind }) {
  const Icon = icons[kind];
  return <span className="nr-badge" style={{ color: colors[kind] }}><Icon size={18} /></span>;
}

function Card({ id, data, selected }: NodeProps<RecipeNode>) {
  const selectValue = React.useContext(SelectValue);
  const replay = React.useContext(Replaying);
  const result = React.useContext(Results).get(id);
  const { kind, name, value } = data;
  const def = catalog[kind];
  const { inputs, outputs } = ports(data);
  const incoming = useNodeConnections({ handleType: "target" });
  const update = useUpdateNodeInternals();
  React.useEffect(() => { update(id); }, [id, data.graph, data.script, data.pins, data.enumeration, data.inputType, data.resultOptions, data.value, update]);
  const linked = (port: string) => incoming.some(c => c.targetHandle === port);
  let summary = def.api ?? (value || def.description);
  if (data.script) summary = data.script.id + ".ts";
  if (kind === "runtime") summary = "Wine · Graphics · 환경 변수";
  if (isInterface(kind)) summary = (data.pins?.length ?? 0) + "개 포트 · 클릭하여 정의";
  if (kind === "variable") summary = inputTypes[data.inputType ?? "string"] + " · " + value;
  if (kind === "prefix" && value) summary = value;
  if (kind === "if") summary = "참 / 거짓 → " + portTypes[value as keyof typeof portTypes];
  if (data.graph) summary = data.graph.nodes.length + "개 노드" + (replay ? "" : " · 더블클릭하여 편집");
  if (kind === "shell" && linked("file")) summary = "연결된 파일 사용";
  if (kind === "file" && linked("path")) summary = "연결된 경로 사용";
  if (kind === "directory" && linked("pattern")) summary = "연결된 검색 경로 사용";
  const choices = selectors[kind];
  const inherited = value === "bottle" && (kind === "wine" || kind === "graphics") && result
    ? (kind === "wine" ? (result === builtinWine ? "BDIH Wine" : "커스텀 Wine") : result) : "";
  return (
    <article className="nr-card" style={{ "--tint": colors[kind] } as React.CSSProperties}>
      <header>
        <Badge kind={kind} />
        <div><small>{def.group}</small><strong>{name || def.label}</strong></div>
        <GripVertical size={16} />
      </header>
      {choices && replay ? <code>{choices[value]}</code> : choices ? <Choice label={def.valueLabel ?? name} value={value}
        change={next => selectValue(id, next)} choices={inherited ? { ...choices, bottle: "Bottle · " + inherited } : choices} />
        : <code title={summary}>{summary}</code>}
      <div className={"nr-ports" + (data.graph || outputs.length > 1 ? " nr-boundary" : "")}>
        {inputs.map(port => (
          <div key={port.id} className={"nr-port" + (port.type === "exec" ? " nr-exec" : "")} title={port.description || port.label}>
            <Handle type="target" position={Position.Left} id={port.id} aria-label={port.label + " 입력"}
              className={linked(port.id) ? "nr-linked" : ""} title={linked(port.id) ? "우클릭하여 연결 해제" : port.type} />
            <em>{port.label}</em>{port.optional && !linked(port.id) && <span>선택</span>}
          </div>
        ))}
        {outputs.map(port => (
          <div className={"nr-output" + (port.type === "exec" ? " nr-exec" : "")} key={port.id} title={port.label}>
            <em>{port.label}</em>
            <Handle type="source" position={Position.Right} id={port.id} aria-label={port.label + " 출력"} title={port.type} />
          </div>
        ))}
      </div>
      {selected && <span className="nr-selected" />}
    </article>
  );
}
const nodeTypes = { recipe: Card };

function Library({ add, templates, reuse, recipeType }: {
  recipeType: RecipeType;
  add: (kind: Kind) => void; templates: RecipeNode[]; reuse: (node: RecipeNode) => void;
}) {
  const [query, search] = useState("");
  const [onlyTemplates, filterTemplates] = useState(false);
  const [closed, toggle] = useState<string[]>(["기본 템플릿", "파일", "실행 방식", "사용자 정의"]);
  const heading = (label: string, count: number) => <button className="nr-section" aria-expanded={!!query || !closed.includes(label)}
    onClick={() => toggle(closed.includes(label) ? closed.filter(v => v !== label) : [...closed, label])}>
    <ChevronDown size={13} />{label}<small>{count}</small></button>;
  const saved = templates.filter(n => matchesNode(query, n.data));
  const matches = (kind: Kind) => !onlyTemplates && allowed(kind, recipeType) && matchesNode(query, makeNode(kind, "", { x: 0, y: 0 }).data);
  function templateList(label: string, builtin: boolean) {
    const list = saved.filter(n => n.id.startsWith("builtin/") === builtin);
    return list.length > 0 && <section>{heading(label, list.length)}
      {list.map(n => <button key={n.id} draggable onClick={() => reuse(n)}
        title={[n.data.description, n.data.tags].filter(Boolean).join(" · ")}
        onDragStart={e => { e.dataTransfer.setData(transferType, "template:" + n.id); e.dataTransfer.effectAllowed = "copy"; }}>
        <Badge kind={n.data.kind} /><span><strong>{n.data.name}</strong><small>{n.data.description || "커스텀 노드 사본"}</small></span><Plus size={14} />
      </button>)}
    </section>;
  }
  return (
    <aside className="nr-library">
      <h2>노드 라이브러리</h2>
      <label className="nr-search"><Search size={15} /><input placeholder="노드 검색" value={query} onChange={e => search(e.target.value)} /></label>
      <small className="nr-search-help">이름 · #태그 · in:text · out:graphics</small>
      <div className="nr-library-tabs" role="group" aria-label="검색 범위">
        <button aria-pressed={!onlyTemplates} onClick={() => filterTemplates(false)}>전체</button>
        <button aria-pressed={onlyTemplates} onClick={() => {
          filterTemplates(true);
          toggle(closed.filter(label => !label.endsWith("템플릿")));
        }}>템플릿 {saved.length}</button>
      </div>
      {templateList("내 템플릿", false)}
      {templateList("기본 템플릿", true)}
      {groups.map(([label, kinds]) => kinds.some(matches) && (
        <section key={label}>
          {heading(label, kinds.filter(matches).length)}
          {kinds.filter(matches).map(kind => (
            <button key={kind} draggable onClick={() => add(kind)}
              onDragStart={e => { e.dataTransfer.setData(transferType, kind); e.dataTransfer.effectAllowed = "copy"; }}>
              <Badge kind={kind} />
              <span><strong>{catalog[kind].label}</strong><small>{catalog[kind].description}</small></span>
              <Plus size={14} />
            </button>
          ))}
        </section>
      ))}
      {!saved.length && !groups.some(([, kinds]) => kinds.some(matches)) && <p>검색 결과가 없습니다.</p>}
      <footer><MousePointer2 size={15} />클릭하거나 캔버스로 드래그</footer>
    </aside>
  );
}

function metadataKeys(value: unknown, prefix = "", depth = 0): string[] {
  if (!value || typeof value !== "object" || depth > 12) return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix + key;
    return [path, ...metadataKeys(child, path + ".", depth + 1)];
  });
}

type MenuPosition = { screen: XYPosition; point: XYPosition; anchor?: Anchor };

function NodeMenu({ menu, graph, templates, choose, close }: {
  menu: MenuPosition; graph: Graph; templates: RecipeNode[]; choose: (item: Suggestion) => void; close: () => void;
}) {
  const [query, search] = useState("");
  const items = suggestions(graph, menu.anchor, templates).filter(item =>
    matchesNode(query, item.template?.data ?? makeNode(item.kind, "", { x: 0, y: 0 }).data, item.detail));
  return <aside className="nr-popup" role="dialog" aria-label="노드 추가" style={{ left: menu.screen.x, top: menu.screen.y }}
    onKeyDown={e => { if (e.key === "Escape") close(); }}>
    <h2>{menu.anchor ? "연결 가능한 노드" : "노드 추가"}<button title="메뉴 닫기" onClick={close}><X size={16} /></button></h2>
    <label className="nr-search"><Search size={15} /><input autoFocus placeholder="노드 또는 포트 검색" value={query}
      onChange={e => search(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && items[0]) choose(items[0]); }} /></label>
    <div>{items.map((item, index) => <button key={index} onClick={() => choose(item)}>
      <Badge kind={item.kind} /><span><strong>{item.label}</strong><small>{item.template && (item.template.id.startsWith("builtin/") ? "기본 · " : "내 템플릿 · ")}{item.detail}</small></span>
    </button>)}
    {!items.length && <p>연결 가능한 노드가 없습니다.</p>}</div>
  </aside>;
}

type InspectorProps = {
  node: RecipeNode;
  graph: Graph;
  edit: (data: Partial<RecipeNode["data"]>) => void;
  checkpoint: () => void;
  duplicate: () => void;
  remove: () => void;
  unlink: (handle: string) => void;
  close: () => void;
  openGroup: () => void;
  ungroup: () => void;
  app: string;
  apps: AppRecord[];
  entries: RecipeNode[];
  editScript: () => void;
  saveTemplate: () => void;
};

function Inspector({ app, apps, entries, node, graph, edit, checkpoint, duplicate, remove, unlink, close, openGroup, ungroup, saveTemplate, editScript }: InspectorProps) {
  const { kind, name, value } = node.data;
  const def = catalog[kind];
  const { inputs, outputs } = ports(node.data);
  const choices = kind === "register" ? choiceList(entries.map(n => n.data.value.trim()), "실행 레시피 선택")
    : kind === "if" ? portTypes
    : kind === "variable" && node.data.inputType === "select" ? choiceList(options(node.data), "기본값 선택")
    : selectors[kind];
  const preview = (selectors[kind] || ["typescript", "between", "split", "parseJson", "getField", "if", "and", "or", "for", "manifest", "variable", "curl", "vulkan"].includes(kind))
    ? plan(graph, {}, app, node.id, { apps }) : undefined;
  const document = preview?.documents.get(node.id);
  const linkedValue = (kind === "shell" || kind === "file" || kind === "directory")
    && inputSource(graph, node.id, kind === "shell" ? "file" : kind === "file" ? "path" : "pattern");
  return (
    <aside className="nr-inspector">
      <h2>노드 속성<button title="속성 닫기" onClick={close}><X size={17} /></button></h2>
      <div className="nr-kind"><Badge kind={kind} /><div><strong>{def.label}</strong><small>{def.group}</small></div></div>
      <label>노드 이름<input value={name} onFocus={checkpoint} onChange={e => edit({ name: e.target.value })} /></label>
      {def.api && <label>API 채널<code>{def.api}</code></label>}
      {node.data.graph && <div className="nr-actions">
        <button onClick={openGroup}><Boxes size={15} />내부 그래프 편집</button>
        <button onClick={ungroup}><Ungroup size={15} />묶음 해제</button>
      </div>}
      {isInterface(kind) && <PinEditor {...{ node, graph, checkpoint, edit }} />}
      {node.data.script && <>
        <div className="nr-actions"><button onClick={editScript}><FileCode2 size={15} />TS 작성 · 가져오기</button></div>
        <label>SDK 노드 ID<code>{node.data.script.id}</code></label>
        <p>{node.data.script.category} · {node.data.script.permissions.join(", ") || "권한 요청 없음"}</p>
      </>}
      {kind === "between" && <label>끝 구분자<input value={node.data.delimiter ?? '"'} onFocus={checkpoint}
        onChange={e => edit({ delimiter: e.target.value })} /></label>}
      {(node.data.graph || node.data.script) && <details className="nr-save">
        <summary>내 템플릿으로 저장</summary>
        <p>{node.data.origin && "원본 · " + node.data.origin + " / "}현재 이름과 설정을 이 스토리에서 재사용합니다.</p>
        <label>한 줄 설명<input value={node.data.description ?? ""} onFocus={checkpoint} onChange={e => edit({ description: e.target.value })} /></label>
        <label>검색 태그<input placeholder="steam 이리 appid" value={node.data.tags ?? ""} onFocus={checkpoint} onChange={e => edit({ tags: e.target.value })} /></label>
        <button className="nr-json" onClick={saveTemplate}><Copy size={14} />새 템플릿 저장</button>
      </details>}
      {(["launch", "switch", "emit", "receive"].includes(kind) || (kind === "variable" && node.data.inputType === "select")) &&
        <EnumEditor graph={graph} current={node.data.enumeration} change={enumeration => {
          checkpoint();
          edit({ enumeration, ...(kind === "variable" && enumeration && { value: enumeration.values.split("\n")[0] }) });
        }} />}
      {linkedValue && <p>{linkedValue.data.name}의 출력을 사용합니다. 연결을 끊으면 아래 값을 사용합니다.</p>}
      {kind === "variable" && <>
        <label>입력 방식<Choice label="입력 방식" choices={inputTypes} value={node.data.inputType ?? "string"}
          change={v => { checkpoint(); edit({ inputType: v as keyof typeof inputTypes, enumeration: undefined }); }} /></label>
        {node.data.inputType === "select" && !node.data.enumeration && <label>선택 항목 · 한 줄에 하나
          <textarea value={node.data.options ?? ""} onFocus={checkpoint} onChange={e => edit({ options: e.target.value })} />
        </label>}
        {node.data.inputType === "path" && <label>경로 검사<Choice label="경로 검사" choices={pathRules} value={node.data.pathRule ?? "file"}
          change={v => { checkpoint(); edit({ pathRule: v as keyof typeof pathRules }); }} /></label>}
      </>}
      {kind === "bottle" && <label>예제 Bottle
        <Choice label="예제 Bottle" choices={{ "": "등록 앱의 Bottle · 기본 Steam", ...bottleNames }} value={node.data.bottleId ?? ""}
          change={v => { checkpoint(); edit({ bottleId: v || undefined }); }} />
      </label>}
      {def.valueLabel && !(kind === "switch" && node.data.enumeration) && (
        <label>{def.valueLabel}
          {choices ? <Choice label={def.valueLabel} choices={choices} value={value} change={v => { checkpoint(); edit({ value: v }); }} />
            : ["shell", "for", "switch", "command", "runtime"].includes(kind)
            ? <textarea spellCheck={false} value={value} onFocus={checkpoint} onChange={e => edit({ value: e.target.value })} />
            : <input placeholder={kind === "launch" ? "예: -applaunch 1049590" : "값 입력"} value={value}
                onFocus={checkpoint} onChange={e => edit({ value: e.target.value })} />}
        </label>
      )}
      {kind === "wine" && value === "custom" && <label>Wine 실행 파일
        <input value={node.data.winePath ?? customWine} onFocus={checkpoint} onChange={e => edit({ winePath: e.target.value })} />
      </label>}
      {kind === "graphics" && value === "DXMT" && <label>DXMT 버전
        <input value={node.data.dxmtVersion ?? defaultDXMT} onFocus={checkpoint} onChange={e => edit({ dxmtVersion: e.target.value })} />
      </label>}
      {kind === "curl" && <>
        <label>저장할 파일<input value={node.data.destination ?? downloadPath} onFocus={checkpoint}
          onChange={e => edit({ destination: e.target.value })} /></label>
        <p>연결된 값이 우선합니다. 네트워크 요청이나 디스크 쓰기는 수행하지 않습니다.</p>
      </>}
      {kind === "graphics" && value === "custom" && <>
        <label>구현 이름<input value={node.data.layerName ?? ""} onFocus={checkpoint} onChange={e => edit({ layerName: e.target.value })} /></label>
        <label>출력 API<Choice label="출력 API" choices={{ Metal: "Metal", Vulkan: "Vulkan" }}
          value={node.data.targetApi ?? "Metal"} change={v => { checkpoint(); edit({ targetApi: v as "Metal" | "Vulkan" }); }} /></label>
      </>}
      {(kind === "vulkan" || (kind === "graphics" && value !== "bottle")) && <>
        {value !== "DXMT" && <label>버전<input value={node.data.layerVersion ?? ""} onFocus={checkpoint}
          onChange={e => edit({ layerVersion: e.target.value })} /></label>}
        {inputSource(graph, node.id, "package") ? <p>연결된 패키지 경로 사용</p> :
          <label>패키지 경로 · 선택<input value={node.data.packagePath ?? ""} onFocus={checkpoint}
            onChange={e => edit({ packagePath: e.target.value })} /></label>}
      </>}
      {preview && <code className="nr-result">{preview.errors[0] ?? preview.steps.at(-1)?.detail}</code>}
      {(kind === "wine" || kind === "graphics") && value === "bottle" && !inputSource(graph, node.id, "bottle") &&
        <p>Bottle ID를 연결하지 않으면 Steam 예제 설정을 사용합니다.</p>}
      {kind === "wine" && <p>메타데이터 유무를 If 조건에 연결하면 커스텀 Wine에 별도 기본값을 사용할 수 있습니다.</p>}
      {(kind === "wine" || (kind === "manifest" && !inputSource(graph, node.id, "wine"))) && <details>
        <summary>예제 메타데이터 편집</summary>
        <label>launcher-options.json
          <textarea spellCheck={false} placeholder="비우면 메타데이터 없음" value={node.data.metadata ?? (document ? JSON.stringify(document, null, 2) : "")}
            onFocus={checkpoint} onChange={e => edit({ metadata: e.target.value })} />
        </label>
        <button onClick={() => { checkpoint(); edit({ metadata: undefined }); }}>Wine 기본값 복원</button>
      </details>}
      {kind === "graphics" && <p>선택한 백엔드는 실행 계획에만 반영됩니다. 실제 설치나 지원 여부는 확인하지 않습니다.</p>}
      {kind === "for" && <p>쉼표, 줄바꿈 또는 JSON 배열로 목록을 전달하세요. {"{{item}}"}은 항목, {"{{index}}"}는 0부터 시작하는 순번입니다. 최대 100회 반복해 줄바꿈으로 합칩니다.</p>}
      {["if", "and", "or"].includes(kind) && <p>빈 값, 0, false, null은 거짓입니다. 결과에 필요한 입력만 읽습니다.</p>}
      {kind === "command" && <p>각 줄은 인자 하나입니다. {"{{A}}"}와 {"{{B}}"} 자리에 연결된 값을 넣습니다.</p>}
      {kind === "runtime" && <p>metadata는 Wine 메타데이터가 있을 때, groups와 graphics는 해당 그룹과 백엔드에만 환경 변수를 적용합니다.</p>}
      {kind === "launch" && !node.data.enumeration && <label>예제 Result · 한 줄에 하나
        <textarea placeholder="결과 목록을 적으면 Result 포트가 생깁니다." value={node.data.resultOptions ?? ""}
          onFocus={checkpoint} onChange={e => edit({ resultOptions: e.target.value })} />
      </label>}
      {kind === "emit" && <p>연결된 값과 이벤트 이름을 수신 노드에 전달합니다. 결과가 비어 있으면 전송을 건너뜁니다.</p>}
      {kind === "receive" && <>
        <p>같은 이름으로 보낸 이벤트를 받으면 다음 노드를 실행합니다.</p>
        <label className="nr-check"><input type="checkbox" checked={!!node.data.asApp}
          onChange={e => { checkpoint(); edit({ asApp: e.target.checked }); }} />수신 값을 앱 ID로 사용</label>
      </>}
      {kind === "switch" && <p>입력과 일치하는 분기만 실행합니다. 일치하는 값이 없으면 기타로 이어집니다.</p>}
      {kind === "manifest" && <>
        <label>필드가 없을 때 기본값<input value={node.data.fallback ?? ""} onFocus={checkpoint} onChange={e => edit({ fallback: e.target.value })} /></label>
        <p>점으로 중첩 키와 배열 인덱스를 구분합니다. 연결된 Wine에서 JSON을 편집할 수 있습니다.</p>
        {document && <details><summary>현재 JSON 필드 선택</summary>
          {metadataKeys(document).map(key => <button key={key} onClick={() => { checkpoint(); edit({ value: key }); }}>{key}</button>)}
        </details>}
      </>}
      {(kind === "directory" || kind === "file") && !linkedValue && <>
        <code className="nr-result">{kind === "directory" ? searchFiles(value).join("\n") || "검색 결과 없음" : Object.hasOwn(files, value) ? files[value] : "파일 없음"}</code>
        <details><summary>예제 파일</summary>{Object.keys(files).map(path =>
          <button key={path} onClick={() => { checkpoint(); edit({ value: path }); }}>{path}</button>)}</details>
      </>}
      {kind === "register" && <p>연결한 Bottle과 고유 키로 앱을 구분합니다. 키와 이름을 비우면 파일 경로와 파일 이름을 사용합니다. 앱 시작 노드에 실행 레시피 ID를 먼저 지정하세요.</p>}
      {kind === "appStart" && <p>앱을 등록할 때 이 ID를 선택하면 해당 앱의 실행 요청이 여기에서 시작됩니다. 비우면 직접 실행용으로 사용합니다.</p>}
      {kind === "getField" && <label className="nr-check"><input type="checkbox" checked={node.data.inputType === "path"}
        onChange={e => { checkpoint(); edit({ inputType: e.target.checked ? "path" : "string" }); }} />기존 파일 경로로 읽기</label>}
      {kind === "appInfo" && <p>실행 요청의 등록 정보를 읽습니다. 메타데이터는 필드 읽기 노드에 연결하세요.</p>}
      {kind === "compare" && inputs.length === 2 && !inputSource(graph, node.id, "right") &&
        <label>값 B · 직접 입력<input value={node.data.operand ?? ""} onFocus={checkpoint}
          onChange={e => edit({ operand: e.target.value })} /></label>}
      {inputs.length > 0 && <section>
        <h3>입력 연결</h3>
        {inputs.map(port => {
          const source = inputSource(graph, node.id, port.id);
          return <div className="nr-input" key={port.id}>
            <small>{port.label}{port.optional && " · 선택"}</small>
            {source ? <div><i style={{ background: colors[source.data.kind] }} />{source.data.name}
              <button title={port.label + " 연결 해제"} onClick={() => unlink(port.id)}><Link2Off size={14} /></button>
            </div> : (node.data.graph || node.data.script) && editable(port) ? null : <p>{port.optional ? "연결 안 됨" : "연결 필요"}</p>}
            {(node.data.graph || node.data.script) && editable(port) && <InstanceValue {...{ graph, node, edit, checkpoint }} pin={port} />}
          </div>;
        })}
      </section>}
      {outputs.length > 0 && <section><h3>출력 연결</h3>
        {graph.edges.filter(e => e.source === node.id).map(edge => {
          const target = graph.nodes.find(n => n.id === edge.target);
          return target && <p key={edge.id}><ArrowRight size={14} /> {target.data.name} · {ports(target.data).inputs.find(p => p.id === edge.targetHandle)?.label}</p>;
        })}
        {!graph.edges.some(e => e.source === node.id) && <p>연결된 노드가 없습니다.</p>}
      </section>}
      {!isInterface(kind) && <footer>
        <button onClick={duplicate}><Copy size={14} />복제</button>
        <button onClick={remove}><Trash2 size={14} />삭제</button>
      </footer>}
    </aside>
  );
}

function ProcessSummary({ process }: { process: ProcessPreview }) {
  return <section className="nr-process">
    <h3><SquareTerminal size={15} />Wine 실행 계획 <span>{process.graphics.backend} · {process.env.WINEPREFIX.split("/").at(-1)}</span></h3>
    {process.graphics.vulkan && <p>{process.graphics.backend} → Vulkan → {process.graphics.vulkan.name} → Metal</p>}
    <code>{["wine", ...process.args].map(arg => /\s/.test(arg) ? '"' + arg + '"' : arg).join(" ")}</code>
    <details>
      <summary>실행 파일 · 작업 폴더 · 주요 환경 변수</summary>
      <pre>{JSON.stringify({ command: process.command, graphics: process.graphics, args: process.args, cwd: process.cwd, env: process.env }, null, 2)}</pre>
    </details>
    {process.notes.map(note => <p key={note}>{note}</p>)}
  </section>;
}

function choiceListApps(registry: AppRecord[], flat: Graph) {
  const keys = flat.nodes.filter(n => n.data.kind === "appStart").map(n => n.data.value.trim());
  return Object.fromEntries([["", "앱 선택 안 함"], ...registry.map(a =>
    [a.id, a.name + " · " + a.bottle + (keys.includes("") || keys.includes(a.recipe) ? "" : " · 다른 레시피")])]);
}

function Preview({ apps, register, selectedApp, graph, name, json, debug, close, breakpoints, setBreakpoints }: {
  apps: AppRecord[]; register: (entry: AppRecord) => void; selectedApp: string;
  graph: Graph; name: string; json: boolean; debug: boolean; close: () => void;
  breakpoints: Set<string>; setBreakpoints: (ids: Set<string>) => void;
}) {
  const [debugIndex, inspectStep] = useState<number | null>(debug ? 0 : null);
  const eventScroll = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [app, setApp] = useState(selectedApp);
  const registry = mergeApps(exampleApps, apps);
  const current = registry.find(a => a.id === app);
  const [scenario, setScenario] = useState<Scenario>(() => flatten(graph).nodes.some(n => n.data.kind === "installStart")
    ? { event: "installStart" } : {});
  const { steps, errors, unused, skipped, processes, drafts, candidates, event } = plan(graph, values, app, undefined, { ...scenario, apps });
  const flat = flatten(graph);
  const starts = flat.nodes.filter(n => n.data.kind in events);
  const resultNodes = flat.nodes.filter(n => n.data.kind === "launch" && resultChoices(n.data).length);
  const shared = flat.nodes.find(n => n.data.sharedBottle);
  const variables = steps.map(step => step.node).filter(node => node.data.kind === "variable" || (node.data.kind === "bottle" && !node.data.sharedBottle));
  if (debugIndex !== null) return <Replaying.Provider value={true}>
    <DebugView breakpoints={breakpoints} setBreakpoints={setBreakpoints} graph={graph} name={name} steps={steps} errors={errors}
      initialIndex={debugIndex} nodeTypes={nodeTypes} close={close} changeInputs={() => inspectStep(null)} />
  </Replaying.Provider>;
  const content = serialize(graph, name);
  return (
    <div className="nr-overlay" onClick={e => { if (e.target === e.currentTarget) close(); }}
      onKeyDown={e => { if (e.key === "Escape" && !document.querySelector('[role="listbox"]')) close(); }}>
    <dialog ref={eventScroll} open className="nr-dialog" aria-label={json ? "레시피 JSON" : "실행 미리보기"}>
      <div>
        <h2>{json ? <Braces /> : <ListTree />}{json ? "레시피 JSON" : "실행 미리보기"}
          <button autoFocus title="닫기" onClick={close}><X size={18} /></button>
        </h2>
        <p>{name} · {json ? "그래프 원본입니다. 다시 가져올 파일은 패키지 메뉴에서 내보내세요." : "예제 경로와 설정을 사용합니다. 실제로 실행하지 않습니다."}</p>
        {!json && graph.recipeType === "app" && <p>Wine과 Graphics 설정은 이번 실행에만 적용되며 Bottle 기본값은 유지됩니다.</p>}
        {json ? <pre>{content}</pre> : <>
          {new Set(starts.map(n => n.data.kind)).size > 1 && <label>시작 이벤트<Choice label="시작 이벤트" value={event}
            choices={Object.fromEntries(starts.map(n => [n.data.kind, n.data.name]))}
            change={v => setScenario({ ...scenario, event: v as Scenario["event"] })} /></label>}
          {shared && <label>공유 Bottle<Choice label="공유 Bottle" choices={bottleNames} value={scenario.bottleId ?? shared.data.bottleId ?? current?.bottle ?? "steam-main"}
            change={v => setScenario({ ...scenario, bottleId: v })} /></label>}
          {resultNodes.map(n => <label key={n.id}>{n.data.name} · Result
            <Choice label="실행 결과" choices={choiceList(resultChoices(n.data), "결과 없음")}
              value={values[n.id] ?? resultChoices(n.data)[0]} change={v => setValues({ ...values, [n.id]: v })} />
          </label>)}
          {event === "appStart" && <>
            <label>등록 앱<Choice label="등록 앱" value={app} change={setApp} choices={choiceListApps(registry, flat)} /></label>
            {current && <details className="nr-record"><summary>{current.bottle} · {current.recipe}</summary>
              <pre>{JSON.stringify(current, null, 2)}</pre></details>}
            {!current && starts.some(n => n.data.kind === "appStart" && n.data.value) &&
              <p>먼저 탐색 요청에서 앱을 등록하거나 기존 앱을 선택하세요.</p>}
          </>}
          {skipped > 0 && <p>{event === "installStart" ? "조건과 일치하는 등록 후보가 없습니다." : "실행 레시피 또는 조건이 맞지 않아 실행을 건너뛰었습니다."}</p>}
          {variables.map(n => <label key={n.id}>{n.data.name}
            {n.data.kind === "bottle"
              ? <Choice label={n.data.name} choices={bottleNames} value={values[n.id] ?? n.data.bottleId ?? (event === "appStart" ? current?.bottle : undefined) ?? "steam-main"}
                  change={v => setValues({ ...values, [n.id]: v })} />
              : n.data.inputType === "select" ? <Choice label={n.data.name} value={values[n.id] ?? n.data.value}
                  choices={choiceList(options(n.data), "선택하세요")} change={v => setValues({ ...values, [n.id]: v })} /> : <>
                <input value={values[n.id] ?? n.data.value} onChange={e => setValues({ ...values, [n.id]: e.target.value })} />
                {n.data.inputType === "path" && <>
                  <small>{pathRules[n.data.pathRule ?? "file"]} · 예제 파일 시스템</small>
                  <Choice label="예제 경로" value="" choices={choiceList(n.data.pathRule === "directory" ? [...directories] :
                    n.data.pathRule === "create" ? [...directories].map(p => p + "/new-bottle") : sampleFiles, "예제 경로 불러오기")}
                    change={v => { if (v) setValues({ ...values, [n.id]: v }); }} />
                </>}
              </>}
          </label>)}
          {errors.map((error, i) => <p className="nr-error" key={i}><CircleAlert size={15} />{error}</p>)}
          <button className="nr-json nd-open" onClick={() => inspectStep(Math.max(0, steps.findIndex(s => s.status === "failed")))}>
            <Bug size={16} />{errors.length ? "오류 단계 디버그" : "입력값으로 디버그"}
          </button>
          {unused > 0 && <p>결과에 연결되지 않은 노드 {unused}개는 제외됩니다.</p>}
          {!errors.length && drafts.map(d => <section className="nr-process" key={d.path}>
            <h3>Bottle 생성 계획<span>{d.graphics}</span></h3><strong>{d.name}</strong><code>{d.path}<br />{d.wine}</code>
            {d.configuration && <pre>{JSON.stringify(d.configuration, null, 2)}</pre>}
          </section>)}
          {!errors.length && candidates.map(c => <section className="nr-process" key={c.id}>
            <h3>앱 등록 후보<span>{c.bottle}</span></h3>
            <strong>{c.name} → {c.recipe}</strong><code>{c.path}</code>
            <p>고유 키 · {c.key}</p><code>{JSON.stringify(c.metadata)}</code>
            <button className="nr-primary" onClick={() => {
              register(c);
              setApp(c.id);
              setScenario({ event: "appStart" });
              eventScroll.current?.scrollTo({ top: 0 });
            }}><Check size={15} />{registry.some(a => a.id === c.id) ? "갱신" : "등록"} 후 실행 미리보기</button>
            <p>현재 스토리에서만 유지됩니다.</p>
          </section>)}
          {!errors.length && processes.map((process, i) => <ProcessSummary key={i} process={process} />)}
          {!errors.length && steps.map(({ node, detail }, i) => (
            <button key={node.id} className="nr-step" title="이 단계 검사" onClick={() => inspectStep(i)}>
              <small>{String(i + 1).padStart(2, "0")}</small><Badge kind={node.data.kind} />
              <div><strong>{node.data.name}</strong><code>{detail}</code></div>
            </button>
          ))}
        </>}
        <footer>
          {json && <a className="nr-primary" download={(name || "recipe") + ".json"}
            href={"data:application/json;charset=utf-8," + encodeURIComponent(content)}><Download size={15} />그래프 JSON 저장</a>}
          <button onClick={close}><Check size={15} />확인</button>
        </footer>
      </div>
    </dialog>
    </div>
  );
}

function Zoom() {
  const { zoom } = useViewport();
  return <span className="nr-zoom">{Math.round(zoom * 100)}%</span>;
}

type Mode = { debug?: boolean; blank?: boolean; sample?: LaunchExample; demo?: "register" | "script" | "graphics" | "hoyo" | "wine" | "logic" | "bottle" | "discovery" };
type InnerEdit = { entries: RecipeNode[]; node: RecipeNode; save: (graph: Graph, name: string) => void; cancel: () => void };

function Editor({ blank = false, sample, demo, inner, debug }: Mode & { inner?: InnerEdit }) {
  const flow = useReactFlow<RecipeNode>();
  const canvas = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const [initial] = useState(() => inner?.node.data.graph ?? (demo === "register" ? registrationGraph() : demo === "script" ? scriptGraph() : demo === "graphics" ? graphicsGraph() : demo === "hoyo" ? hoyoGraph() : demo === "bottle" ? bottleGraph()
    : demo === "discovery" ? discoveryGraph() : demo === "wine" ? customWineGraph() : demo === "logic" ? logicGraph()
    : sample ? launchGraph(sample) : example));
  const [name, rename] = useState(inner?.node.data.name ?? (demo === "register" ? "앱 등록과 실행" : demo === "script" ? "Steam · TS 필드 추출" : demo === "graphics" ? "DXVK + MoltenVK" : demo === "hoyo" ? "HoYoPlay 게임 분기" : demo === "bottle" ? "기본 Bottle"
    : demo === "discovery" ? "원신 탐색과 실행" : demo === "wine" ? "커스텀 Wine · 원신" : demo === "logic" ? "조건 분기와 반복"
    : blank ? "새 레시피" : sample ? launches[sample].label + " 실행" : "Steam 실행"));
  const [editing, setEditing] = useState<RecipeNode>();
  const [templates, setTemplates] = React.useContext(TemplateStore)!;
  const [graph, set] = useState<Graph>(() => blank ? { recipeType: initial.recipeType, nodes: [], edges: [] } : {
    ...initial, nodes: initial.nodes.map(n => ({ ...n, selected: n.id === (inner ? "@in" : demo === "register" ? "register" : demo === "script" ? "reader" : demo === "graphics" ? "package" : demo === "hoyo" ? "route" : demo === "bottle" ? "path" : demo === "discovery" ? "candidate" : demo === "wine" ? "bottle" : demo === "logic" ? "choose"
      : sample ? "route" : "run") })),
  });
  const defaults = React.useMemo(() => builtinTemplates(graph.recipeType), [graph.recipeType]);
  const [library, showLibrary] = useState(window.innerWidth > 760);
  const sequence = useRef(0);
  const [inspector, inspect] = useState(!blank && window.innerWidth >= (demo === "logic" ? 1380 : 1160));
  const [breakpoints, setBreakpoints] = useState(new Set<string>());
  const [modal, show] = useState<"script" | "package" | "json" | "plan" | "debug" | null>(debug ? "debug" : null);
  const [past, setPast] = useState<{graph: Graph; name: string}[]>([]);
  const [future, setFuture] = useState<typeof past>([]);
  const [hint, setHint] = useState("");
  const [menu, setMenu] = useState<MenuPosition>();
  function popup(x: number, y: number, anchor?: Anchor) {
    const rect = canvas.current!.getBoundingClientRect();
    setHint("");
    setMenu({
      anchor, point: flow.screenToFlowPosition({ x, y }),
      screen: { x: Math.max(6, Math.min(x - rect.left, rect.width - 304)), y: Math.max(6, Math.min(y - rect.top, rect.height - 390)) },
    });
  }
  const savedNodes = [...templates.filter(t => !t.data.graph || t.data.graph.recipeType === graph.recipeType), ...defaults];
  const selection = graph.nodes.filter(n => n.selected);
  const selected = selection.length === 1 ? selection[0] : undefined;
  const selectedEdge = graph.edges.find(e => e.selected);
  const [apps, setApps] = useState<AppRecord[]>([]);
  const selectedApp = apps.at(-1)?.id ?? defaultApp(graph);
  const entries = inner?.entries ?? launchEntries(graph);
  const { errors, results } = plan(graph, {}, selectedApp, undefined, { apps });

  // Keep the graph visible when a docked panel opens or the Storybook viewport changes.
  React.useEffect(() => {
    if (editing) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => void flow.fitView(fit));
    });
    observer.observe(canvas.current!);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [flow, editing]);

  function checkpoint() {
    setPast(history => [...history.slice(-49), {graph, name}]);
    setFuture([]);
  }
  function commit(next: Graph) {
    checkpoint();
    set(next);
    setHint("");
  }
  function restore(undo: boolean) {
    const from = undo ? past : future;
    if (!from.length) return;
    (undo ? setFuture : setPast)(history => [...history, {graph, name}]);
    (undo ? setPast : setFuture)(from.slice(0, -1));
    const entry = from[from.length - 1];
    set(entry.graph);
    rename(entry.name);
    setHint("");
  }
  function nextId() {
    let id: string;
    do { id = "node-" + ++sequence.current; } while (graph.nodes.some(n => n.id === id));
    return id;
  }
  function saveTemplate(node: RecipeNode) {
    const base = node.data.name.trim() || "커스텀 노드";
    let name = base, i = 1;
    while (savedNodes.some(t => t.data.name === name)) name = base + " (" + ++i + ")";
    const copy = templateCopy(node, crypto.randomUUID(), name);
    setTemplates(old => [copy, ...old]);
    setHint("내 템플릿에 저장했습니다 · " + name);
  }
  function groupSelection() {
    const id = nextId();
    const next = collapse(graph, new Set(selection.map(n => n.id)), id, "커스텀 노드 " + (templates.length + 1));
    if (next.edges.some(e => e.source === id && !compatible(next, e))) {
      setHint("묶으면 순환 연결이 생깁니다. 중간 노드도 함께 선택하세요.");
      return;
    }
    commit(next);
    inspect(true);
  }
  function groupBlock() {
    const ids = new Set(selection.map(n => n.id));
    let id = nextId();
    while (graph.nodes.some(n => n.data.block?.id === id)) id = nextId();
    commit(assignBlock(graph, ids, { id, title: "새 분류", color: "#75b9ff" }));
  }
  function disconnect(edgeId: string) {
    commit({ ...graph, edges: graph.edges.filter(e => e.id !== edgeId) });
  }
  function editNode(node: RecipeNode, patch: Partial<RecipeNode["data"]>) {
    const next = { ...graph, nodes: graph.nodes.map(n => n.id === node.id ? { ...n, data: { ...n.data, ...patch } } : n) };
    if ("enumeration" in patch || patch.pins) syncEnums(graph, next, node.id);
    if (patch.script || "enumeration" in patch || patch.pins || (["if", "switch", "compare", "appInfo"].includes(node.data.kind) && patch.value !== undefined) || patch.inputType || patch.resultOptions !== undefined) {
      next.edges = graph.edges.filter(e => compatible(next, e));
      if (next.edges.length < graph.edges.length) setHint("포트 유형과 맞지 않는 연결을 해제했습니다. 실행 취소로 복원할 수 있습니다.");
    }
    set(next);
  }
  function add(kind: Kind, position?: XYPosition, copy?: RecipeNode, suggestion?: Suggestion) {
    if (isInterface(kind) || !allowed(kind, graph.recipeType)) return;
    setMenu(undefined);
    const rect = canvas.current!.getBoundingClientRect();
    const center = flow.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    const point = position ?? { x: center.x - 112, y: center.y - 70 };
    if (!position) {
      const candidates = [0, 1, -1, 2, -2].flatMap(row =>
        [0, -1, 1, -2, 2].map(col => ({ x: point.x + col * 276, y: point.y + row * 193 })),
      );
      const free = candidates.find(p => graph.nodes.every(n =>
        Math.abs(n.position.x - p.x) >= 250 ||
        p.y >= n.position.y + (n.measured?.height ?? 156) + 16 ||
        n.position.y >= p.y + (kind === "launch" ? 230 : 170),
      ));
      if (free) Object.assign(point, free);
    }
    while (graph.nodes.some(n => Math.abs(n.position.x - point.x) < 16 && Math.abs(n.position.y - point.y) < 16)) {
      point.x += 30;
      point.y += 30;
    }
    const node = makeNode(kind, nextId(), point);
    if (copy) node.data = { ...structuredClone(copy.data), block: undefined, name: copy.data.name + (graph.nodes.includes(copy) ? " 복사본" : "") };
    if (suggestion?.data) Object.assign(node.data, suggestion.data);
    if (kind === "custom" && !copy) {
      node.data.graph = customGraph(graph.recipeType);
      node.data.name = "커스텀 노드 " + (templates.length + 1);
      setEditing(node);
      return;
    }
    const wire = suggestion?.wire;
    const origin = menu?.anchor?.id;
    const edge = origin && wire ? connect(wire.forward ? origin : node.id, wire.forward ? node.id : origin, wire.to, wire.from) : undefined;
    const next = {
      ...graph, nodes: [...graph.nodes.map(n => ({ ...n, selected: false })), { ...node, selected: true }],
      edges: graph.edges.filter(e => e.id !== edge?.id).map(e => ({ ...e, selected: false })),
    };
    if (edge && !compatible(next, edge)) return;
    commit(edge ? { ...next, edges: [...next.edges, edge] } : next);
    if (!position) requestAnimationFrame(() => void flow.fitView({ ...fit, duration: 180 }));
    if (window.innerWidth <= 760) showLibrary(false);
    inspect(window.innerWidth >= 1160);
    return node;
  }

  if (editing) {
    return <ReactFlowProvider><Editor inner={{
      entries, node: editing,
      cancel: () => setEditing(undefined),
      save: (updated, label) => {
        const node = { ...editing, data: { ...editing.data, graph: updated, name: label } };
        const previous = ports(editing.data).inputs;
        const updatedPins = ports(node.data).inputs;
        if (node.data.args) {
          node.data.args = Object.fromEntries(Object.entries(node.data.args).filter(([id]) =>
            updatedPins.some(p => p.id === id && p.type === previous.find(old => old.id === id)?.type)));
        }
        if (!graph.nodes.some(n => n.id === node.id)) {
          commit({
            ...graph, nodes: [...graph.nodes.map(n => ({ ...n, selected: false })), { ...node, selected: true }],
            edges: graph.edges.map(e => ({ ...e, selected: false })),
          });
          inspect(window.innerWidth >= 1160);
          if (window.innerWidth <= 760) showLibrary(false);
          setEditing(undefined);
          return;
        }
        const boundary = ports(node.data);
        const edges = graph.edges.filter(e =>
          (e.source !== node.id || boundary.outputs.some(p => p.id === e.sourceHandle)) &&
          (e.target !== node.id || boundary.inputs.some(p => p.id === e.targetHandle)));
        const next = { ...graph, nodes: graph.nodes.map(n => n.id === node.id ? node : n), edges };
        next.edges = edges.filter(e => compatible(next, e));
        commit(next);
        if (next.edges.length < graph.edges.length) setHint("사라진 포트의 연결을 해제했습니다. 실행 취소로 복원할 수 있습니다.");
        setEditing(undefined);
      },
    }} /></ReactFlowProvider>;
  }

  return (
    <main className="nr">
      <header className="nr-top">
        <span className="nr-logo"><Workflow size={21} /></span>
        {inner ? <button title="변경 취소" onClick={inner.cancel}><ArrowLeft size={16} />취소</button>
          : <strong>{graph.recipeType === "app" ? "앱 실행 레시피" : "Bottle 생성 레시피"}</strong>}
        <span className="nr-lab">{inner ? "내부 그래프" : "실험실"}</span>
        <i />
        <input ref={title} aria-label="레시피 이름" value={name} onChange={e => rename(e.target.value)}
          onBlur={() => rename(name.trim() || "새 레시피")} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        <button title="이름 변경" onClick={() => title.current?.select()}><Pencil size={14} /></button>
        <div className="nr-tools">
          <button title="실행 취소" disabled={!past.length} onClick={() => restore(true)}><Undo2 /></button>
          <button title="다시 실행" disabled={!future.length} onClick={() => restore(false)}><Redo2 /></button>
          <i />
          {!inner && <button title="레시피 패키지" className="nr-json" onClick={() => show("package")}><Package /><span>패키지</span></button>}
          <button title="JSON 보기" className="nr-json" onClick={() => show("json")}><Braces /><span>JSON</span></button>
          {!inner && <button title="디버그" className="nr-json" onClick={() => show("debug")}><Bug /><span>디버그</span></button>}
          {inner ? <button className="nr-primary" title="저장하고 돌아가기" disabled={!graph.nodes.length}
            onClick={() => inner.save(graph, name.trim() || "커스텀 노드")}><Check />저장 후 돌아가기</button>
            : <button title="실행 미리보기" className="nr-primary" onClick={() => show("plan")}><Play fill="currentColor" /><span>실행 미리보기</span></button>}
        </div>
      </header>
      <div className="nr-workspace">
        {library && <Library recipeType={graph.recipeType} add={add} templates={savedNodes} reuse={n => add(n.data.kind, undefined, n)} />}
        <div className="nr-canvas" ref={canvas}
          onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
          onDrop={e => {
            e.preventDefault();
            const kind = e.dataTransfer.getData(transferType) as Kind;
            const pt = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
            const position = { x: pt.x - 112, y: pt.y - 30 };
            const template = savedNodes.find(n => "template:" + n.id === kind);
            if (template) add(template.data.kind, position, template);
            else if (Object.hasOwn(catalog, kind)) add(kind, position);
          }}>
          <SelectValue.Provider value={(id, value) => {
            const node = graph.nodes.find(n => n.id === id);
            if (node) { checkpoint(); editNode(node, { value }); }
          }}>
          <Results.Provider value={results}>
          <ReactFlow<RecipeNode> nodes={graph.nodes} nodeTypes={nodeTypes} colorMode="dark"
            edges={graph.edges.map(edge => {
              const from = graph.nodes.find(n => n.id === edge.source);
              const exec = from && ports(from.data).outputs.find(p => p.id === edge.sourceHandle)?.type === "exec";
              return { ...edge, animated: false, style: { stroke: exec ? "#ffca91" : from && colors[from.data.kind],
                strokeWidth: edge.selected ? 5 : exec ? 3 : 2.2 } };
            })}
            fitView fitViewOptions={fit} minZoom={0.2} maxZoom={2} multiSelectionKeyCode={["Shift", "Meta", "Control"]} deleteKeyCode={modal || menu ? null : ["Backspace", "Delete"]}
            onEdgeDoubleClick={(_, edge) => disconnect(edge.id)}
            onEdgeContextMenu={(event, edge) => { event.preventDefault(); disconnect(edge.id); }}
            onNodeDoubleClick={(_, node) => { if (node.data.graph) setEditing(node); else if (node.data.script) show("script"); }}
            onNodeContextMenu={(event, node) => {
              const handle = (event.target as Element).closest(".react-flow__handle");
              if (!handle) return;
              event.preventDefault();
              const port = handle.getAttribute("data-handleid");
              const edges = graph.edges.filter(e => handle.classList.contains("target")
                ? e.target !== node.id || e.targetHandle !== port : e.source !== node.id || e.sourceHandle !== port);
              if (edges.length !== graph.edges.length) commit({ ...graph, edges });
            }}
            onNodesChange={changes => set(g => ({ ...g, nodes: applyNodeChanges(changes, g.nodes) }))}
            onEdgesChange={changes => set(g => ({ ...g, edges: applyEdgeChanges(changes, g.edges) }))}
            onNodeDragStart={checkpoint} onBeforeDelete={async () => { checkpoint(); return true; }}
            onNodeClick={e => { inspect(!(e.shiftKey || e.metaKey || e.ctrlKey)); if (window.innerWidth <= 760) showLibrary(false); setHint(""); }}
            onPaneContextMenu={e => { e.preventDefault(); popup(e.clientX, e.clientY); }}
            onPaneClick={() => { setMenu(undefined); setHint(""); if (window.innerWidth < 1160) inspect(false); }}
            onConnectStart={() => setHint("같은 유형의 입력 포트에 연결하세요. 기존 연결은 교체됩니다.")}
            isValidConnection={link => compatible(graph, link)}
            onConnectEnd={(e, state) => {
              if (state.fromHandle && !state.toNode && !state.isValid) {
                const at = "changedTouches" in e ? e.changedTouches[0] : e;
                const pin = state.fromHandle;
                popup(at.clientX, at.clientY, { id: pin.nodeId, handle: pin.id ?? undefined, direction: pin.type });
              } else setHint(state.isValid === false ? "연결할 수 없는 입력입니다. 포트 유형을 확인하세요." : "");
            }}
            onConnect={({ source, sourceHandle, target, targetHandle }) => {
              if (!targetHandle) return;
              const edge = connect(source, target, targetHandle, sourceHandle!);
              commit({ ...graph, edges: [...graph.edges.filter(e => e.id !== edge.id), edge] });
            }}>
            <Background color="#3a3e50" gap={21} size={1.15} />
            <CategoryBlocks graph={graph} change={commit} select={ids => {
              set({ ...graph, nodes: graph.nodes.map(n => ({ ...n, selected: ids.has(n.id) })) });
              inspect(false);
            }} />
            <Controls orientation="horizontal" showInteractive={false} fitViewOptions={fit}><Zoom /></Controls>
            {graph.nodes.length > 0 && <MiniMap pannable zoomable nodeColor={n => colors[n.data.kind as Kind]} nodeBorderRadius={5} />}
          </ReactFlow>
          </Results.Provider>
          </SelectValue.Provider>
          {menu && <>
            <div className="nr-dismiss" onPointerDown={() => setMenu(undefined)}
              onContextMenu={e => { e.preventDefault(); popup(e.clientX, e.clientY); }} />
            <NodeMenu menu={menu} graph={graph} templates={savedNodes} close={() => setMenu(undefined)}
              choose={item => {
                const anchor = graph.nodes.find(n => n.id === menu.anchor?.id);
                const forward = item.wire?.forward;
                const point = anchor && !menu.anchor?.handle
                  ? { x: anchor.position.x + (forward ? 303 : -303), y: anchor.position.y }
                  : { x: menu.point.x - (forward === false ? 230 : 0), y: menu.point.y - 78 };
                add(item.kind, point, item.template, item);
                requestAnimationFrame(() => void flow.fitView({ ...fit, duration: 180 }));
              }} />
          </>}
          <div className="nr-bar">
            <button title="노드 라이브러리 전환" onClick={() => { showLibrary(!library); if (window.innerWidth <= 760) inspect(false); }}><PanelLeft /></button>
            <span>노드 {graph.nodes.length} <b>·</b> 연결 {graph.edges.length}</span>
            {selection.length >= 2 && selection.every(n => !isInterface(n.data.kind)) && <>
              <button className="nr-group" onClick={groupBlock}><Layers />분류 블록</button>
              <button className="nr-group" onClick={groupSelection}><Group />커스텀 노드 ({selection.length})</button>
            </>}
            {selectedEdge && <button className="nr-cut" onClick={() => disconnect(selectedEdge.id)}><Scissors />연결 끊기</button>}
            {inner ? <span className="nr-inner-note">입력 정의와 출력 정의에서 외부 포트를 편집하세요.</span> :
            <button className="nr-status" title="실행 계획 확인" onClick={() => show("plan")}>
              {errors.length ? <><CircleAlert color="#f5b66e" />확인 필요</> : <><CheckCircle2 color="#5edbc2" />연결 완료</>}
            </button>}
            {!inspector && selected && <button title="노드 속성 열기" onClick={() => inspect(true)}><PanelRight /></button>}
          </div>
          {!graph.nodes.length && <div className="nr-empty"><Workflow size={36} /><strong>첫 노드를 추가하세요</strong>
            {inner && <p>필요한 노드를 배치하고 연결한 뒤 저장하세요.</p>}
            <button onClick={() => add(inner ? "variable" : graph.recipeType === "bottle" ? "bottleStart" : "appStart")}>
              <Plus size={15} />{inner ? "입력 추가" : "시작 이벤트 추가"}</button>
            {!inner && graph.recipeType === "bottle" && <button onClick={() => { commit(bottleGraph()); rename("기본 Bottle"); requestAnimationFrame(() => void flow.fitView(fit)); }}>Bottle 생성 예제</button>}
            {!inner && graph.recipeType === "app" && <button onClick={() => { commit(launchGraph("steam")); rename("Steam 실행"); requestAnimationFrame(() => void flow.fitView(fit)); }}>Steam 예제 불러오기</button>}
          </div>}
          {graph.nodes.length > 0 && <div className="nr-guide">우클릭으로 추가 · 포트를 빈 곳에 끌어 연결 · 더블클릭으로 끊기</div>}
          {hint && <div className="nr-hint" role="status">{hint}</div>}
        </div>
        {inspector && (selected ? <Inspector app={selectedApp} apps={apps} entries={entries} key={selected.id} graph={graph} node={selected} checkpoint={checkpoint}
          edit={patch => editNode(selected, patch)}
          editScript={() => show("script")}
          saveTemplate={() => saveTemplate(selected)}
          openGroup={() => setEditing(selected)}
          ungroup={() => { commit(expand(graph, selected)); inspect(false); requestAnimationFrame(() => void flow.fitView(fit)); }}
          close={() => inspect(false)}
          duplicate={() => add(selected.data.kind, { x: selected.position.x + 32, y: selected.position.y + 42 }, selected)}
          remove={() => commit({ ...graph, nodes: graph.nodes.filter(n => n !== selected), edges: graph.edges.filter(e => e.source !== selected.id && e.target !== selected.id) })}
          unlink={handle => commit({ ...graph, edges: graph.edges.filter(e => e.target !== selected.id || e.targetHandle !== handle) })}
        /> : <aside className="nr-inspector"><h2>노드 속성<button title="속성 닫기" onClick={() => inspect(false)}><X size={17} /></button></h2>
          <p>캔버스에서 편집할 노드를 선택하세요.</p></aside>)}
      </div>
      {modal === "package" && <PackageDialog graph={graph} name={name} close={() => show(null)} load={next => {
        commit(next.graph);
        rename(next.name);
        setBreakpoints(new Set());
        setApps([]);
        inspect(false);
        show(null);
        requestAnimationFrame(() => void flow.fitView(fit));
      }} />}
      {modal === "script" && selected?.data.script && <ScriptDialog script={selected.data.script} close={() => show(null)}
        apply={script => {
          checkpoint();
          const args = Object.fromEntries(Object.entries(selected.data.args ?? {}).filter(([key]) =>
            script.inputs.some(pin => pin.id === key && pin.type === selected.data.script?.inputs.find(old => old.id === key)?.type)));
          editNode(selected, { script, args, name: script.name, tags: script.tags.join(" "), description: script.category + " · TypeScript" });
          show(null);
        }} />}
      {(modal === "debug" || modal === "plan" || modal === "json") && <Preview apps={apps} selectedApp={selectedApp}
        register={entry => setApps(old => [...old.filter(a => a.id !== entry.id), entry])} breakpoints={breakpoints} setBreakpoints={setBreakpoints} graph={graph} name={name} json={modal === "json"} debug={modal === "debug"} close={() => show(null)} />}
    </main>
  );
}

const TemplateStore = React.createContext<[RecipeNode[], React.Dispatch<React.SetStateAction<RecipeNode[]>>] | null>(null);

function Session(props: Mode) {
  const store = useState<RecipeNode[]>([]);
  return <TemplateStore.Provider value={store}><ReactFlowProvider><Editor {...props} /></ReactFlowProvider></TemplateStore.Provider>;
}

export function NodeRecipe(props: Mode) {
  return <Session key={String(props.blank) + props.sample + props.demo + props.debug} {...props} />;
}
