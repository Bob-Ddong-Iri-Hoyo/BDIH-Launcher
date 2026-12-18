import { useEffect, useRef, useState } from "react";
import { Background, Controls, ReactFlow, ReactFlowProvider, useReactFlow, type NodeTypes } from "@xyflow/react";
import { ArrowDownToLine, ArrowUpFromLine, StepForward, ArrowLeft, Bug, ChevronLeft, ChevronRight, Circle, Pause, Play, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { catalog, flatten, ports, type Graph, type RecipeNode } from "./graph";
import type { TraceStep } from "./preview";
import "./DebugView.css";
import { framesFor, moveTrace, traceRows, type Cursor, type StepMode } from "./stepping";
import { CategoryBlocks } from "./CategoryBlocks";

const labels = { ok: "완료", failed: "오류", skipped: "건너뜀", waiting: "이벤트 대기", blocked: "실행 차단" };
const outputLabels: Record<string, string> = {
  event: "시작 이벤트", process: "실행 계획", bottle: "Bottle 설정", candidate: "앱 등록 후보", app: "전달된 앱 ID",
};
const number = (index: number) => String(index + 1).padStart(2, "0");
const fit = { padding: 0.21, maxZoom: 1.08 };

function FitTrace() {
  const marker = useRef<HTMLSpanElement>(null);
  const { fitView } = useReactFlow();
  useEffect(() => {
    const canvas = marker.current?.closest(".nd-canvas");
    if (!canvas) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => void fitView(fit));
    });
    observer.observe(canvas);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [fitView]);
  return <span ref={marker} hidden />;
}


function display(value: unknown) {
  if (value === "") return '""';
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

type Props = {
  graph: Graph; name: string; steps: TraceStep[]; errors: string[]; nodeTypes: NodeTypes;
  breakpoints: Set<string>; setBreakpoints: (ids: Set<string>) => void;
  initialIndex: number; changeInputs: () => void; close: () => void;
};

function TraceInspector({ step, steps, jump, group, enter }: {
  step: TraceStep; steps: TraceStep[]; jump: (index: number) => void; group?: string; enter: () => void;
}) {
  const { inputs, outputs } = ports(step.node.data);
  const data = step.node.data;
  const pins = inputs.filter(p => p.type !== "exec" || step.sources.exec);
  return <aside className="nd-inspector">
    <div className="nd-heading"><span>단계 상세</span><b className={"nd-" + step.status}>{labels[step.status]}</b></div>
    {group && <button className="nd-enter" onClick={enter}><ArrowDownToLine size={14} />{group} 내부 보기</button>}
    <h2>{data.name}</h2>
    <small>{data.literal ? "Input" : catalog[data.kind].group} · {step.node.id}</small>
    {step.errors.map((error, i) => <p key={i} className="nd-failed">{error}</p>)}
    {step.status !== "failed" && <p>{step.detail}</p>}
    <h3>입력</h3>
    {step.app && <div className="nd-value"><small>현재 앱 ID</small><code>{step.app}</code></div>}
    {data.value && data.kind !== "variable" && <div className="nd-value">
      <small>{catalog[data.kind].valueLabel ?? "설정값"}</small><code>{data.value}</code>
    </div>}
    {data.kind === "variable" && <div className="nd-value"><small>사용자 입력</small><code>{display(step.inputs.value)}</code></div>}
    {data.kind === "bottle" && <div className="nd-value"><small>예제 Bottle</small><code>{step.inputs.bottleId}</code></div>}
    {data.kind === "receive" && step.sources.event && <div className="nd-value"><button onClick={() =>
      jump(steps.findIndex(s => s.node.id === step.sources.event))}><ArrowLeft size={12} />이벤트 발신 노드</button></div>}
    {pins.map(pin => {
      const source = steps.findIndex(s => s.node.id === step.sources[pin.id]);
      const upstream = steps[source];
      const bad = upstream && (upstream.status === "failed" || upstream.status === "blocked");
      return <div className="nd-value" key={pin.id}>
        <small>{pin.label}{upstream && <button title="입력 출처로 이동" onClick={() => jump(source)}>
          <ArrowLeft size={12} />{number(source)} {upstream.node.data.name}
        </button>}</small>
        {pin.type !== "exec" && <code>{bad ? "입력 오류" : Object.hasOwn(step.inputs, pin.id) ? display(step.inputs[pin.id])
          : step.errors.some(error => error.includes(pin.label + " 입력")) ? "연결 필요" : "사용하지 않음"}</code>
        }
      </div>;
    })}
    {!pins.length && !step.app && !data.value && data.kind !== "variable" && <small>입력 없음</small>}
    <h3>출력</h3>
    {Object.entries(step.outputs).map(([id, value]) => {
      const port = outputs.find(p => p.id === id);
      return <div key={id} className="nd-value">
        <small>{port?.label ?? outputLabels[id] ?? id}</small>
        <code>{port?.type === "exec" && Array.isArray(value) ? value.join(" · ") : display(value)}</code>
      </div>;
    })}
    {!Object.keys(step.outputs).length && <small>출력 없음</small>}
    {step.iterations && <details open>
      <summary>반복별 결과 · {step.iterations.length}회</summary>
      {step.iterations.map(({ item, value }, index) => <div key={index} className="nd-value">
        <small>[{index}] {item}</small><code>{display(value)}</code>
      </div>)}
    </details>}
  </aside>;
}

export function DebugView({ graph, name, steps, errors, nodeTypes, initialIndex, changeInputs, close, breakpoints, setBreakpoints }: Props) {
  const paths = steps.map(s => framesFor(graph, s.node.id, name));
  const [cursor, move] = useState<Cursor>(() => ({
    index: initialIndex, level: initialIndex > 0 ? paths[initialIndex].length - 1 : 0,
  }));
  const { index, level } = cursor;
  const [playing, play] = useState(false);
  const [all, showAll] = useState(false);
  const rows = traceRows(paths, cursor, all);
  const activeRow = useRef<HTMLDivElement>(null);
  const flat = flatten(graph);
  const visitedEdges = new Set<string>();
  const activeEdges = new Set<string>();
  for (const step of steps.slice(0, index + 1)) {
    for (const edge of flat.edges) {
      if (edge.target !== step.node.id || edge.source !== step.sources[edge.targetHandle!]) continue;
      for (const id of (edge.data?.trace as string[] ?? [edge.id])) {
        visitedEdges.add(id);
        if (step === steps[index]) activeEdges.add(id);
      }
    }
  }
  const unvisited = flat.nodes.filter(n => !steps.some(s => s.node.id === n.id));
  const step = steps[index];
  const last = index >= steps.length - 1;
  const frames = paths[index] ?? [];
  const frame = frames[level];
  const current = frame?.graph ?? graph;
  const prefix = frame?.prefix ?? "";
  const hasChild = frames.length > level + 1;
  const over = moveTrace(steps, paths, cursor, "over", breakpoints);

  function jump(i: number, depth?: number) {
    play(false);
    const next = Math.max(0, Math.min(i, steps.length - 1));
    const max = Math.max(0, (paths[next]?.length ?? 1) - 1);
    move({ index: next, level: Math.min(depth ?? max, max) });
  }
  function advance(mode: StepMode) {
    play(false);
    move(moveTrace(steps, paths, cursor, mode, breakpoints));
  }
  function toggle(i: number) {
    const id = steps[i].node.id;
    const next = new Set(breakpoints);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setBreakpoints(next);
  }
  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: "nearest" });
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (last) { play(false); return; }
      move(over);
      const next = steps[over.index];
      if (next.status === "failed" || breakpoints.has(next.node.id)) play(false);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [playing, index, level, breakpoints, steps, all]);

  const indicesFor = (node: RecipeNode) => {
    const key = prefix + node.id;
    return steps.flatMap((s, i) => s.node.id === key || (node.data.kind === "customInput" && s.node.id.startsWith(key + "~")) || (node.data.graph && s.node.id.startsWith(key + "_")) ? [i] : []);
  };
  const nodes = current.nodes.map(n => {
    const indices = indicesFor(n);
    const visited = indices.filter(i => i <= index);
    const lastSeen = steps[visited.at(-1) ?? -1];
    const status = lastSeen ? lastSeen.status : indices.length ? "pending" : "unused";
    const active = n.id === frame?.id;
    const marked = indices.some(i => breakpoints.has(steps[i].node.id));
    const className = "nd-node nd-" + status + (active ? " nd-active" : "") + (marked ? " nd-marked" : "");
    const data = n.data.kind === "variable" && lastSeen ? { ...n.data, value: lastSeen.inputs.value } : n.data;
    return { ...n, data, selected: false, className };
  });
  const edges = current.edges.map(edge => {
    const source = current.nodes.find(n => n.id === edge.source)!;
    const exec = ports(source.data).outputs.find(p => p.id === edge.sourceHandle)?.type === "exec";
    const used = visitedEdges.has(prefix + edge.id);
    const active = activeEdges.has(prefix + edge.id);
    return { ...edge, selected: false, animated: playing && active,
      style: { stroke: !used ? "#393f50" : exec ? "#ffca91" : "#78b4ff", strokeWidth: active ? 3.5 : 2 } };
  });

  return <dialog className="nr-debug" aria-label="레시피 디버그" ref={el => { if (el && !el.open) el.showModal(); }}
    onCancel={close} onKeyDown={e => {
      if (e.key === "ArrowLeft") jump(index - 1, level);
      else if (e.key === "ArrowRight" || e.key === "F10") advance("over");
      else if (e.key === "F11") advance(e.shiftKey ? "out" : "into");
      else return;
      e.preventDefault();
    }}>
    <div className="nd-top">
      <Bug size={19} /><strong>디버그</strong><span className="nr-lab">모의 실행 기록</span>
      <div className="nd-controls">
        <button title="처음으로" disabled={!steps.length} onClick={() => jump(0)}><RotateCcw /></button>
        <button title="이전 단계 (←)" disabled={!index} onClick={() => jump(index - 1, level)}><ChevronLeft /></button>
        <button className="nr-primary" title={playing ? "일시 정지" : "기록 재생"} disabled={!steps.length}
          onClick={() => { if (last) jump(0, 0); play(!playing); }}>
          {playing ? <Pause /> : <Play />}{playing ? "정지" : last ? "다시 재생" : index ? "계속" : "재생"}
        </button>
        <button title="Step Over (F10)" disabled={last} onClick={() => advance("over")}><StepForward /><span>Step Over</span></button>
        <button title="Step Into (F11)" disabled={last && !hasChild} onClick={() => advance("into")}><ArrowDownToLine /><span>Step Into</span></button>
        <button title="Step Out (Shift+F11)" disabled={!level} onClick={() => advance("out")}><ArrowUpFromLine /><span>Step Out</span></button>
        <span>{steps.length ? index + 1 : 0} / {steps.length}</span>
      </div>
      <button title="입력 변경" onClick={changeInputs}><SlidersHorizontal /><span>입력 변경</span></button>
      <button title="디버그 닫기" onClick={close}><X /></button>
    </div>
    <div className="nd-body">
      <aside className="nd-history">
        <div className="nd-heading">실행 순서
          <button className="nd-scope" aria-pressed={all} onClick={() => showAll(!all)}>{all ? "현재 범위만" : "전체 단계"}</button>
        </div>
        <small>왼쪽 원 또는 노드 우클릭으로 중단점 설정</small>
        <div className="nd-rows">{rows.map(({ start, end, depth, name: rowName, group }) => {
          const here = index >= start && index <= end;
          const marked = breakpoints.has(steps[start].node.id);
          const failure = steps.slice(start, end + 1).find(s => s.status === "failed");
          const status = failure?.status ?? steps[end].status;
          return <div key={start} className={"nd-row" + (here ? " nd-current" : "")} ref={here ? activeRow : undefined}>
            <button className="nd-break" aria-pressed={marked} title={number(start) + " 중단점"} onClick={() => toggle(start)}>
              <Circle size={10} fill={marked ? "currentColor" : "none"} />
            </button>
            <button onClick={() => jump(start, depth)} aria-current={here ? "step" : undefined}>
              <small>{number(start)}</small><strong>{rowName}</strong>
              <small className={end <= index || failure ? "nd-" + status : ""}>
                {end <= index || failure ? labels[status] : group ? (end - start + 1) + "단계" : "예정"}
              </small>
            </button>
          </div>;
        })}</div>
        {!steps.length && <p>기록된 단계가 없습니다.</p>}
        {unvisited.length > 0 && <details className="nd-unvisited">
          <summary>미실행 노드 {unvisited.length}개</summary>
          <small>이 이벤트와 분기에서 평가하지 않은 노드입니다.</small>
          {unvisited.map(n => <p key={n.id}>{n.data.name}<small>{n.id}</small></p>)}
        </details>}
        {errors.length > 0 && <button className="nd-failed" onClick={() => jump(steps.findIndex(s => s.status === "failed"))}>
          {errors[0]}
        </button>}
      </aside>
      <div className="nd-canvas">
        <div className="nd-breadcrumb">
          {frames.slice(0, level + 1).map((f, i) => <button key={f.prefix} onClick={() => jump(index, i)} aria-pressed={f === frame}>
            {i > 0 && <ChevronRight size={13} />}{f.name}
          </button>)}
          {hasChild && <button onClick={() => advance("into")}><ArrowDownToLine size={13} />{frames[level + 1].name} 내부</button>}
        </div>
        <ReactFlowProvider key={prefix}>
        <ReactFlow<RecipeNode> nodeTypes={nodeTypes} nodes={nodes} edges={edges} fitView
          fitViewOptions={fit} minZoom={0.15} colorMode="dark"
          nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} deleteKeyCode={null}
          onNodeClick={(_, n) => {
            const choices = indicesFor(n);
            if (choices.length) jump(choices.includes(index) ? index : choices[0], level);
          }}
          onNodeContextMenu={(e, n) => {
            e.preventDefault();
            const choices = indicesFor(n);
            if (choices.length) toggle(choices[0]);
          }}>
          <FitTrace />
          <CategoryBlocks graph={current} />
          <Background color="#373e51" gap={22} /><Controls showInteractive={false} orientation="horizontal" fitViewOptions={fit} />
        </ReactFlow>
        </ReactFlowProvider>
        <div className="nd-caption">
          {step && breakpoints.has(step.node.id) && !playing && <b>중단점</b>}
          <span>{step ? number(index) + " · " + step.node.data.name + " — " + step.detail : "시작 이벤트와 실행 연결을 확인하세요."}</span>
        </div>
      </div>
      {step && <TraceInspector key={index} step={step} steps={steps} jump={jump}
        group={frames[level + 1]?.name} enter={() => advance("into")} />}
    </div>
  </dialog>;
}
