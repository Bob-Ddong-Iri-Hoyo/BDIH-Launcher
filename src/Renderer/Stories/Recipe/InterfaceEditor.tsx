import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Select } from "../../Component/Primitives/Select";
import { editable, inputSource, pathRules, portTypes, type Enumeration, type Input, type Graph, type RecipeNode } from "./graph";

export function Choice({ label, choices, value, change }: {
  label: string; choices: Record<string, string>; value: string; change: (value: string) => void;
}) {
  const entries = Object.entries(choices).map(([id, text]) => ({ value: id, label: text }));
  return <Select label={label} value={value} options={entries} onChange={change}
    className="nr-choice nodrag nopan" searchPlaceholder="항목 검색" compact />;
}

export function choiceList(items: string[], empty: string) {
  return Object.fromEntries([["", empty], ...items.map(item => [item, item])]);
}

export function EnumEditor({ graph, current, change }: {
  graph: Graph; current?: Enumeration; change: (value?: Enumeration) => void;
}) {
  const definitions = new Map<string, Enumeration>();
  for (const { data } of graph.nodes) {
    for (const item of [data, ...data.pins ?? []]) {
      if (item.enumeration) definitions.set(item.enumeration.name, item.enumeration);
    }
  }
  const [draft, set] = useState<Enumeration>();
  const values = [...new Set(draft?.values.split("\n").map(s => s.trim()).filter(Boolean))];
  return <div className="nr-enum">
    <label>선택 목록 · Enum<Choice label="Enum 선택" value={current?.name ?? ""}
      choices={choiceList([...definitions.keys()], "직접 입력")}
      change={v => { set(undefined); change(definitions.get(v)); }} /></label>
    {!draft ? <button onClick={() => set(current ?? { name: "", values: "" })}>
      {current ? "목록 편집" : "+ 새 목록 정의"}</button> : <>
      <label>목록 이름<input value={draft.name} onChange={e => set({ ...draft, name: e.target.value })} /></label>
      <label>항목 · 한 줄에 하나<textarea value={draft.values} onChange={e => set({ ...draft, values: e.target.value })} /></label>
      {definitions.has(draft.name.trim()) && <p>이 그래프에서 같은 이름의 목록을 함께 변경합니다.</p>}
      <button disabled={!draft.name.trim() || !values.length}
        onClick={() => { change({ name: draft.name.trim(), values: values.join("\n") }); set(undefined); }}>목록 적용</button>
      <button onClick={() => set(undefined)}>취소</button>
    </>}
  </div>;
}

function Value({ pin, label, value, change, checkpoint }: {
  pin: Input; label: string; value: string; change: (v: string) => void; checkpoint: () => void;
}) {
  const items = pin.enumeration?.values.split("\n") ?? (pin.type === "condition" ? ["true", "false"] : undefined);
  return <label>{label}
    {items ? <Choice label={label} value={value} choices={choiceList(items, "값 없음")}
      change={v => { checkpoint(); change(v); }} />
      : pin.type === "script" ? <textarea value={value} onFocus={checkpoint} onChange={e => change(e.target.value)} />
      : <input value={value} onFocus={checkpoint} onChange={e => change(e.target.value)} />}
  </label>;
}

type Props = {
  graph: Graph; node: RecipeNode; checkpoint: () => void;
  edit: (patch: Partial<RecipeNode["data"]>) => void;
};

export function PinEditor({ graph, node, checkpoint, edit }: Props) {
  const pins = node.data.pins ?? [];
  const input = node.data.kind === "customInput";
  const [active, setActive] = useState("");
  const pin = pins.find(p => p.id === active) ?? pins[0];
  function update(patch: Partial<Input>) {
    edit({ pins: pins.map(p => p === pin ? { ...p, ...patch } : p) });
  }
  const types = { exec: "실행", ...portTypes };
  return <section className="nr-pins">
    <h3>외부 {input ? "입력" : "출력"} · {pins.length}</h3>
    {pins.map(p => <button className="nr-pin-tab" key={p.id} aria-pressed={p === pin} onClick={() => setActive(p.id)}>
      <strong>{p.label || "이름 없음"}</strong><small>{types[p.type]}</small></button>)}
    <button className="nr-json" onClick={() => {
      const id = crypto.randomUUID();
      checkpoint();
      edit({ pins: [...pins, { id, type: "text", label: (input ? "입력 " : "출력 ") + (pins.length + 1) }] });
      setActive(id);
    }}><Plus size={14} />{input ? "입력" : "출력"} 추가</button>
    {pin && <div key={pin.id}>
      <label>포트 이름<input value={pin.label} onFocus={checkpoint} onChange={e => update({ label: e.target.value })} /></label>
      <label>데이터 유형<Choice label="데이터 유형" value={pin.type} choices={types} change={v => {
        checkpoint();
        update({ type: v as Input["type"], accepts: undefined, digitsOnly: undefined, defaultValue: undefined, enumeration: undefined, pathRule: undefined, optional: false });
      }} /></label>
      <label>설명<input value={pin.description ?? ""} onFocus={checkpoint} onChange={e => update({ description: e.target.value })} /></label>
      {input && pin.type !== "exec" && <>
        <label className="nr-check"><input type="checkbox" checked={!pin.optional}
          onChange={e => { checkpoint(); update({ optional: !e.target.checked }); }} />필수 입력</label>
        {pin.type === "text" && <label className="nr-check"><input type="checkbox" checked={!!pin.digitsOnly}
          onChange={e => { checkpoint(); update({ digitsOnly: e.target.checked }); }} />숫자만 허용</label>}
        {pin.type === "text" && <EnumEditor graph={graph} current={pin.enumeration} change={enumeration => {
          checkpoint();
          update({ enumeration, defaultValue: enumeration?.values.split("\n")[0] });
        }} />}
        {pin.type === "path" && <label>경로 검사<Choice label="경로 검사" choices={pathRules} value={pin.pathRule ?? "file"}
          change={v => { checkpoint(); update({ pathRule: v as Input["pathRule"] }); }} /></label>}
        {editable(pin) && <Value pin={pin} label="기본값" value={pin.defaultValue ?? ""} checkpoint={checkpoint}
          change={defaultValue => update({ defaultValue })} />}
      </>}
      <button className="nr-delete" onClick={() => { checkpoint(); edit({ pins: pins.filter(p => p !== pin) }); }}>
        <Trash2 size={14} />포트 삭제</button>
    </div>}
  </section>;
}

export function InstanceValue({ graph, node, checkpoint, edit, pin }: Props & { pin: Input }) {
  const args = { ...node.data.args };
  const wired = inputSource(graph, node.id, pin.id);
  return <>
    {pin.description && <p>{pin.description}</p>}
    {!wired && <Value pin={pin} label={args[pin.id] === undefined ? "기본값" : "이 노드의 값"}
      checkpoint={checkpoint} value={args[pin.id] ?? pin.defaultValue ?? ""}
      change={v => edit({ args: { ...args, [pin.id]: v } })} />}
    {!wired && args[pin.id] !== undefined && <button onClick={() => {
      checkpoint(); delete args[pin.id]; edit({ args });
    }}>기본값 복원</button>}
  </>;
}
