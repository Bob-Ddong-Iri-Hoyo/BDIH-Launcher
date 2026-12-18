import type { Connection, Edge, Node, XYPosition } from "@xyflow/react";

import { parseScript, type Script } from "./script";

export type Kind = "typescript" | "stringOp" | "between" | "split" | "parseJson" | "getField" | "variable" | "constant" | "prefix" | "shell" | "launch" | "directory" | "file" | "manifest" | "appInfo" | "compare" | "custom"
  | "appStart" | "bottleStart" | "installStart" | "create" | "register" | "branch" | "emit" | "receive" | "switch"
  | "runtime" | "command" | "windows" | "curl" | "vulkan" | "customInput" | "customOutput"
  | "bottle" | "wine" | "graphics" | "if" | "and" | "or" | "for";
export const portTypes = {
  array: "배열", object: "객체", vulkan: "Vulkan 구현", text: "텍스트", condition: "조건", graphics: "Graphics", prefix: "Prefix",
  script: "스크립트", path: "파일 경로", command: "실행 명령", runtime: "실행 환경",
};
type PortType = keyof typeof portTypes | "exec";
export type Enumeration = { name: string; values: string };
export type Input = {
  id: string; label: string; type: PortType; accepts?: PortType; optional?: boolean;
  digitsOnly?: boolean; description?: string; defaultValue?: string; enumeration?: Enumeration; pathRule?: keyof typeof pathRules;
};
export const isInterface = (kind: Kind) => kind === "customInput" || kind === "customOutput";
export const editable = (p: Input) => ["text", "path", "script", "condition"].includes(p.type);
type Definition = {
  group: string;
  label: string;
  description: string;
  valueLabel?: string;
  initial: string;
  api?: string;
  inputs: Input[];
  output?: { label: string; type: PortType };
};

const booleanInputs: Input[] = ["a", "b"].map(id => ({ id, label: id.toUpperCase(), type: "condition", accepts: "text" }));
const bottleInput: Input = { id: "bottle", label: "Bottle ID", type: "text", optional: true };
const execution: Input = { id: "exec", label: "실행", type: "exec" };
const next = { label: "다음", type: "exec" } as const;
export type RecipeType = "bottle" | "app";
export const events = { appStart: "앱 시작", installStart: "탐색 요청", bottleStart: "Bottle 생성 요청" };
export const inputTypes = { string: "문자열", select: "선택 목록", path: "경로" };
export const pathRules = { file: "기존 파일", directory: "기존 폴더", create: "새 폴더 · 부모 폴더 확인" };

export function allowed(kind: Kind, type: RecipeType) {
  if (type === "app") return kind !== "create" && kind !== "bottleStart";
  return !["appStart", "installStart", "launch", "register", "bottle", "prefix", "runtime",
    "command", "windows", "appInfo"].includes(kind);
}

export const appFields = {
  id: "앱 ID", key: "고유 키", name: "앱 이름", bottle: "Bottle ID", path: "실행 파일", directory: "설치 폴더",
  args: "실행 인자", metadata: "메타데이터", recipe: "실행 레시피 ID",
};
export const comparisons = {
  equals: "같음", notEquals: "다름", contains: "포함", startsWith: "시작 문자열", endsWith: "끝 문자열",
  exists: "값 있음", empty: "비어 있음",
};
export const stringOps = { trim: "앞뒤 공백 제거", lower: "소문자", upper: "대문자", filename: "파일 이름", parent: "상위 경로" };
const textInput: Input = { id: "text", label: "텍스트", type: "text", accepts: "path" };
export const starter = `import { defineNode, Input, Output } from "@bdih/sdk";

export default defineNode({
  id: "user.trim",
  name: "텍스트 정리",
  category: "Text",
  tags: ["trim"],
  permissions: [],
  inputs: { text: Input.string() },
  outputs: { value: Output.string() },
  execute(ctx, input) {
    return { value: ctx.text.trim(input.text) };
  },
});`;
const defaultScript = parseScript(starter);

// Only describes the Storybook prototype. No calls to the preload bridge.
export const catalog: Record<Kind, Definition> = {
  typescript: {
    group: "TypeScript", label: "TS 스크립트", description: "BDIH SDK · .ts 노드 작성", initial: "", inputs: [],
  },
  stringOp: {
    group: "Text", label: "문자열 변환", description: "공백 · 대소문자 · 경로", initial: "trim", valueLabel: "변환 방식",
    inputs: [textInput], output: { label: "결과", type: "text" },
  },
  between: {
    group: "Text", label: "구간 추출", description: "두 구분자 사이의 첫 문자열", initial: "=", valueLabel: "시작 구분자",
    inputs: [textInput], output: { label: "추출 값", type: "text" },
  },
  split: {
    group: "Array", label: "문자열 분리", description: "구분자로 배열 만들기", initial: ",", valueLabel: "구분자 · 비우면 줄바꿈",
    inputs: [textInput], output: { label: "항목", type: "array" },
  },
  parseJson: {
    group: "JSON", label: "JSON 파싱", description: "문자열을 객체로 변환", initial: "",
    inputs: [textInput], output: { label: "객체", type: "object" },
  },
  getField: {
    group: "Collection", label: "필드 읽기", description: "객체 키 또는 배열 인덱스", initial: "0", valueLabel: "키 경로 · 예시 games.0.id",
    inputs: [{ id: "data", type: "object", accepts: "array", label: "객체 / 배열" }], output: { label: "값", type: "text" },
  },
  appStart: { group: "Event", label: events.appStart, description: "앱 실행 요청", valueLabel: "실행 레시피 ID", initial: "", inputs: [], output: next },
  installStart: { group: "Event", label: events.installStart, description: "실행 파일 탐색 시작", initial: "", inputs: [], output: next },
  bottleStart: { group: "Event", label: events.bottleStart, description: "새 Bottle 설정", initial: "", inputs: [], output: next },
  create: {
    group: "Bottle", label: "Bottle 생성", description: "새 Bottle 설정 저장", initial: "",
    inputs: [execution, { id: "name", type: "text", label: "이름" }, { id: "path", type: "path", label: "저장 경로" },
      { id: "wine", type: "text", label: "Wine", accepts: "path" }, { id: "graphics", type: "graphics", accepts: "text", label: "Graphics" }],
  },
  register: {
    group: "Discovery", label: "앱 등록", description: "고유 키 · 메타데이터 · 실행 레시피", initial: "", valueLabel: "실행 레시피",
    inputs: [execution, { ...bottleInput, optional: false }, { id: "path", type: "path", label: "실행 파일" },
      { id: "key", type: "text", label: "고유 키", optional: true },
      { id: "name", type: "text", label: "앱 이름", optional: true },
      { id: "metadata", type: "object", label: "메타데이터", optional: true },
      { id: "args", type: "array", label: "실행 인자", optional: true }],
    output: next,
  },
  branch: {
    group: "Flow", label: "Branch", description: "조건으로 실행 경로 분기", initial: "",
    inputs: [execution, { id: "when", label: "조건", type: "condition", accepts: "text" }],
    output: { label: "참", type: "exec" },
  },
  emit: {
    group: "Event", label: "이벤트 보내기", description: "이름과 값 전달", initial: "app.result",
    valueLabel: "이벤트 이름", inputs: [execution, { id: "payload", label: "전달 값", type: "text", optional: true }],
  },
  receive: {
    group: "Event", label: "이벤트 받기", description: "같은 이름의 이벤트 수신", initial: "app.result",
    valueLabel: "이벤트 이름", inputs: [], output: next,
  },
  switch: {
    group: "Flow", label: "Switch", description: "값에 따라 실행 분기", initial: "A\nB",
    valueLabel: "분기 값 · 한 줄에 하나", inputs: [execution, { id: "key", label: "비교 값", type: "text" }],
  },
  variable: {
    group: "User Input", label: "사용자 입력", description: "문자열 · 선택 목록 · 경로",
    valueLabel: "미리보기 기본값", initial: "steam-main", inputs: [],
    output: { label: "값", type: "text" },
  },
  constant: {
    group: "Constant", label: "상수", description: "고정된 경로 또는 문자열",
    valueLabel: "고정값", initial: "steam.exe", inputs: [],
    output: { label: "값", type: "text" },
  },
  bottle: {
    group: "Bottle", label: "Bottle 정보", description: "ID · 경로 · 버전 · 상태 선택",
    initial: "id", valueLabel: "출력 필드", inputs: [], output: { label: "필드 값", type: "text" },
  },
  wine: {
    group: "Wine", label: "Wine", description: "Bottle · BDIH · 커스텀 경로",
    initial: "bottle", valueLabel: "Wine 선택", inputs: [bottleInput],
    output: { label: "ID / 경로", type: "text" },
  },
  graphics: {
    group: "Graphics", label: "Graphics", description: "DXMT · D3DMetal · DXVK · 사용자 정의",
    initial: "bottle", valueLabel: "그래픽 백엔드", inputs: [bottleInput,
      { id: "package", label: "패키지", type: "path", optional: true },
      { id: "vulkan", label: "Vulkan 구현", type: "vulkan", optional: true }],
    output: { label: "그래픽", type: "graphics" },
  },
  prefix: {
    group: "BDIH API", label: "Prefix 준비", description: "Wine 환경 초기화",
    api: "bottle:setup-prefix", initial: "", valueLabel: "Prefix 폴더 이름",
    inputs: [{ id: "bottle", label: "Bottle ID", type: "text" }],
    output: { label: "Prefix", type: "prefix" },
  },
  runtime: {
    group: "Runtime", label: "실행 환경", description: "Wine · 그래픽 · 프리셋",
    valueLabel: "Wine 설정 · JSON", initial: "{}",
    inputs: [
      { id: "prefix", label: "Prefix", type: "prefix" },
      { id: "wine", label: "Wine ID / 경로", type: "text" },
      { id: "graphics", label: "Graphics", type: "graphics" },
    ],
    output: { label: "환경", type: "runtime" },
  },
  customInput: { group: "Input", label: "입력 정의", description: "외부에서 전달할 값", initial: "", inputs: [] },
  customOutput: { group: "Output", label: "출력 정의", description: "외부로 반환할 값", initial: "", inputs: [] },
  curl: {
    group: "Download", label: "cURL 다운로드", description: "HTTPS URL → 파일 경로", initial: "https://example.invalid/package.zip",
    valueLabel: "다운로드 URL", inputs: [{ id: "url", label: "URL", type: "text", optional: true },
      { id: "file", label: "저장 경로", type: "text", accepts: "path", optional: true }],
    output: { label: "다운로드 경로", type: "path" },
  },
  vulkan: {
    group: "Graphics", label: "Vulkan 구현", description: "MoltenVK · Vulkan → Metal", initial: "MoltenVK",
    valueLabel: "구현 이름", inputs: [{ id: "package", label: "패키지", type: "path", optional: true }],
    output: { label: "Vulkan 구현", type: "vulkan" },
  },
  windows: {
    group: "Wine", label: "Windows 경로", description: "Wine 드라이브 경로 변환", initial: "",
    inputs: [{ id: "exe", label: "경로", type: "text", accepts: "path" }], output: { label: "Windows 경로", type: "text" },
  },
  command: {
    group: "Command", label: "명령 구성", description: "실행 파일과 인자 조합", initial: "", valueLabel: "인자 · 한 줄에 하나",
    inputs: [{ id: "exe", label: "실행 파일", type: "text", accepts: "path" },
      { id: "first", label: "인자 A", type: "text", optional: true }, { id: "second", label: "인자 B", type: "text", optional: true },
      { id: "working", label: "작업 기준 파일", type: "text", accepts: "path", optional: true }],
    output: { label: "명령", type: "command" },
  },
  launch: {
    group: "BDIH API", label: "앱 실행", description: "Wine으로 실행 파일 열기",
    api: "bottle:run-executable", initial: "", valueLabel: "실행 인자",
    output: next, inputs: [execution,
      { id: "when", label: "적용 조건", type: "condition", optional: true },
      { id: "prefix", label: "Prefix", type: "prefix", accepts: "runtime" },
      { id: "executable", label: "실행 파일", type: "text", accepts: "command" },
      { id: "before", label: "실행 전 스크립트", type: "script", optional: true },
    ],
  },
  shell: {
    group: "Shell Script", label: "셸 스크립트", description: "사용자 정의 셸 명령",
    valueLabel: "스크립트", initial: "export MTL_HUD_ENABLED=1",
    inputs: [
      { id: "input", label: "$INPUT", type: "text", optional: true },
      { id: "file", label: "파일", type: "script", optional: true },
    ],
    output: { label: "스크립트", type: "script" },
  },
  directory: {
    group: "Directory", label: "디렉터리 검색", description: "폴더에서 파일 찾기",
    valueLabel: "검색 경로 · * 와일드카드", initial: "~/Scripts/*.sh",
    inputs: [{ id: "pattern", label: "경로", type: "text", optional: true }],
    output: { label: "첫 경로", type: "path" },
  },
  file: {
    group: "Read File", label: "파일 읽기", description: "스크립트 내용 불러오기",
    valueLabel: "파일 경로", initial: "~/Scripts/metal.sh",
    inputs: [{ id: "path", label: "경로", type: "path", optional: true }],
    output: { label: "스크립트", type: "script" },
  },
  manifest: {
    group: "Wine JSON", label: "Wine 메타데이터", description: "launcher-options.json 조회",
    valueLabel: "JSON 키 경로", initial: "capabilities.bdihProcessTelemetry.transport",
    inputs: [{ id: "wine", label: "Wine", type: "text", optional: true }], output: { label: "필드 값", type: "text" },
  },
  if: {
    group: "If", label: "If", description: "조건에 따라 값 선택", initial: "text", valueLabel: "분기 값 유형",
    inputs: [
      { id: "when", label: "조건", type: "condition", accepts: "text" },
      { id: "then", label: "참일 때", type: "text", accepts: "condition" },
      { id: "else", label: "거짓일 때", type: "text", accepts: "condition" },
    ], output: { label: "선택한 값", type: "text" },
  },
  and: {
    group: "Logic", label: "And", description: "두 조건 모두 참", initial: "",
    inputs: booleanInputs, output: { label: "결과", type: "condition" },
  },
  or: {
    group: "Logic", label: "Or", description: "하나 이상의 조건이 참", initial: "",
    inputs: booleanInputs, output: { label: "결과", type: "condition" },
  },
  for: {
    group: "For", label: "For", description: "목록의 각 항목을 변환", initial: "{{item}}",
    valueLabel: "반복할 템플릿", inputs: [{ id: "items", label: "목록", type: "text", accepts: "array" }],
    output: { label: "결과 텍스트", type: "text" },
  },
  appInfo: {
    group: "App Info", label: "앱 정보", description: "현재 앱의 등록 정보 읽기",
    valueLabel: "출력 필드", initial: "name", inputs: [],
  },
  compare: {
    group: "Compare", label: "비교", description: "두 값 비교 · 존재 여부 확인",
    valueLabel: "비교 방식", initial: "equals",
    inputs: [{ id: "left", label: "값 A", type: "text", accepts: "path" },
      { id: "right", label: "값 B", type: "text", accepts: "path", optional: true }],
    output: { label: "결과", type: "condition" },
  },
  custom: {
    group: "Custom Node", label: "커스텀 노드", description: "새 그래프로 직접 만들기", initial: "", inputs: [],
  },
};

export type RecipeNode = Node<{
  kind: Kind; name: string; value: string; graph?: Graph; pins?: Input[]; args?: Record<string, string>; literal?: Input;
  enumeration?: Enumeration; tags?: string; description?: string; origin?: string;
  packagePath?: string; layerName?: string; layerVersion?: string; targetApi?: "Metal" | "Vulkan";
  destination?: string; script?: Script; delimiter?: string;
  bottleId?: string; winePath?: string; dxmtVersion?: string;
  inputType?: keyof typeof inputTypes; options?: string; pathRule?: keyof typeof pathRules;
  metadata?: string; fallback?: string; operand?: string;
  resultOptions?: string; asApp?: boolean; sharedBottle?: boolean;
  block?: { id: string; title: string; color: string };
}, "recipe">;
export type Graph = { previewApp?: string; recipeType: RecipeType; nodes: RecipeNode[]; edges: Edge[] };

export function makeNode(kind: Kind, id: string, position: XYPosition, name = catalog[kind].label): RecipeNode {
  return { id, position, type: "recipe", data: { kind, name, value: catalog[kind].initial,
    ...(kind === "typescript" && { script: defaultScript }) } };
}

export function connect(source: string, target: string, targetHandle: string, sourceHandle = "out"): Edge {
  return { id: target + "-" + targetHandle, source, sourceHandle, target, targetHandle };
}

export const example: Graph = {
  recipeType: "app",
  nodes: [
    makeNode("appStart", "event", { x: 312, y: -185 }),
    makeNode("bottle", "id", { x: 0, y: 0 }),
    makeNode("prefix", "prefix", { x: 312, y: 0 }),
    makeNode("constant", "exe", { x: 0, y: 199 }, "실행 파일"),
    makeNode("shell", "script", { x: 312, y: 343 }, "Metal HUD 설정"),
    makeNode("launch", "run", { x: 629, y: 142 }, "Steam 실행"),
  ],
  edges: [
    connect("event", "run", "exec"),
    connect("id", "prefix", "bottle"), connect("prefix", "run", "prefix"),
    connect("exe", "run", "executable"), connect("script", "run", "before"),
  ],
};

export function resultChoices(data: RecipeNode["data"]) {
  const text = data.enumeration?.values ?? (data.kind === "switch" ? data.value : data.resultOptions ?? "");
  return [...new Set(text.split("\n").map(s => s.trim()).filter(Boolean))];
}

// A boundary handle is identified by the member and its own handle, never its editable label.
export function ports(data: RecipeNode["data"]): { inputs: Input[]; outputs: Input[] } {
  const def = catalog[data.kind];
  const inner = data.graph;
  if (data.kind === "typescript" && data.script) return data.script;
  if (data.kind === "appInfo") {
    const field = data.value as keyof typeof appFields;
    const type = field === "metadata" ? "object" : field === "args" ? "array" :
      field === "path" || field === "directory" ? "path" : "text";
    return { inputs: [], outputs: [{ id: "out", label: appFields[field], type }, { id: "exists", type: "condition", label: "값 있음" }] };
  }
  if (data.kind === "compare" && ["exists", "empty"].includes(data.value)) {
    return { inputs: def.inputs.slice(0, 1), outputs: [{ id: "out", label: "결과", type: "condition" }] };
  }
  if (data.kind === "customInput") return { inputs: [], outputs: data.pins ?? [] };
  if (data.kind === "customOutput") return { inputs: data.pins ?? [], outputs: [] };
  if (data.literal) return { inputs: [], outputs: [{ ...data.literal, id: "out" }] };
  if (!inner) {
    if (data.kind === "if" && data.value !== "text") {
      const type = data.value as keyof typeof portTypes;
      const inputs = def.inputs.map(p => p.id === "when" ? p : { id: p.id, label: p.label, type });
      return { inputs, outputs: [{ id: "out", label: portTypes[type], type }] };
    }
    const outputs: Input[] = def.output ? [{ id: "out", ...def.output }] : [];
    if ((data.kind === "variable" || data.kind === "getField") && data.inputType === "path") outputs[0] = { id: "out", label: "경로", type: "path" };
    if (data.kind === "register") outputs.push({ id: "registeredId", type: "text", label: "앱 ID" });
    if (data.kind === "file") outputs.push({ id: "content", label: "텍스트", type: "text" });
    if (data.kind === "branch") outputs.push({ id: "false", label: "거짓", type: "exec" });
    if (data.kind === "launch" && resultChoices(data).length) outputs.push({ id: "result", label: "Result", type: "text" });
    if (data.kind === "receive") outputs.push({ id: "payload", label: "수신 값", type: "text" });
    if (data.kind === "switch") {
      for (const key of resultChoices(data)) outputs.push({ id: "case-" + encodeURIComponent(key), label: key, type: "exec" });
      outputs.push({ id: "default", label: "기타", type: "exec" });
    }
    if (data.kind === "wine") outputs.push({ id: "metadata", label: "BDIH 메타데이터 있음", type: "condition" });
    if (data.kind === "for") outputs.push({ id: "script", label: "스크립트", type: "script" });
    if (data.kind === "directory") outputs.push({ id: "matches", label: "전체 목록", type: "text" });
    if (data.enumeration) {
      const typed = (p: Input) => p.type === "text" ? { ...p, enumeration: data.enumeration } : p;
      return { inputs: def.inputs.map(typed), outputs: outputs.map(typed) };
    }
    return { inputs: def.inputs, outputs };
  }
  return {
    inputs: inner.nodes.find(n => n.data.kind === "customInput")?.data.pins ?? [],
    outputs: inner.nodes.find(n => n.data.kind === "customOutput")?.data.pins ?? [],
  };
}

export function customGraph(recipeType: RecipeType, width = 330): Graph {
  const input = makeNode("customInput", "@in", { x: -310, y: 0 });
  const output = makeNode("customOutput", "@out", { x: width + 310, y: 0 });
  for (const n of [input, output]) {
    n.deletable = false;
    n.data.pins = [];
  }
  return { recipeType, nodes: [input, output], edges: [] };
}

function reachable(graph: Graph, start: string, end: string) {
  const queue = [start];
  const seen = new Set<string>();
  while (queue.length) {
    const id = queue.pop()!;
    if (id === end) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const edge of graph.edges) if (edge.source === id) queue.push(edge.target);
  }
  return false;
}

export function compatible(graph: Graph, link: Connection | Edge): boolean {
  const from = graph.nodes.find(n => n.id === link.source);
  const to = graph.nodes.find(n => n.id === link.target);
  if (!from || !to || reachable(graph, to.id, from.id)) return false;
  const input = ports(to.data).inputs.find(p => p.id === link.targetHandle);
  const output = ports(from.data).outputs.find(p => p.id === link.sourceHandle);
  if (!input || !output) return false;
  if (input.enumeration && output.enumeration && (input.enumeration.name !== output.enumeration.name ||
    input.enumeration.values !== output.enumeration.values)) return false;
  if (output.type === "exec") {
    if (from.data.kind === "installStart" && to.data.kind === "launch") return false;
    if (to.data.kind === "register" && ["appStart", "launch"].includes(from.data.kind)) return false;
  }
  return input.type === output.type || input.accepts === output.type ||
    (output.type === "path" && ["exe", "executable", "loader", "pattern"].includes(input.id.split(":").at(-1)!));
}

export function inputSource(graph: Graph, nodeId: string, handle: string) {
  const edge = graph.edges.find(e => e.target === nodeId && e.targetHandle === handle);
  return graph.nodes.find(n => n.id === edge?.source);
}

export function collapse(graph: Graph, ids: Set<string>, id: string, name: string): Graph {
  ids = new Set(graph.nodes.filter(n => ids.has(n.id) && !isInterface(n.data.kind)).map(n => n.id));
  const members = graph.nodes.filter(n => ids.has(n.id));
  if (!members.length) return graph;
  const left = Math.min(...members.map(n => n.position.x));
  const top = Math.min(...members.map(n => n.position.y));
  const group = makeNode("custom", id, { x: left, y: top }, name);
  group.selected = true;
  const inner: Graph = {
    recipeType: graph.recipeType,
    nodes: members.map(n => ({ ...n, selected: false, position: { x: n.position.x - left, y: n.position.y - top } })),
    edges: [],
  };
  const [input, output] = customGraph(graph.recipeType, Math.max(...inner.nodes.map(n => n.position.x))).nodes;
  inner.nodes.push(input, output);
  const edges: Edge[] = [];
  for (const edge of graph.edges) {
    const src = ids.has(edge.source), dst = ids.has(edge.target);
    if (src && dst) inner.edges.push({ ...edge, selected: false });
    else if (src) {
      const port = edge.source + ":" + edge.sourceHandle;
      if (!output.data.pins!.some(p => p.id === port)) {
        const member = members.find(n => n.id === edge.source)!;
        const pin = ports(member.data).outputs.find(p => p.id === edge.sourceHandle)!;
        output.data.pins!.push({ ...pin, id: port, label: member.data.name + " · " + pin.label });
        inner.edges.push(connect(member.id, output.id, port, pin.id));
      }
      edges.push(connect(id, edge.target, edge.targetHandle!, port));
    } else if (dst) {
      const member = members.find(n => n.id === edge.target)!;
      const pin = { ...ports(member.data).inputs.find(p => p.id === edge.targetHandle)! };
      const producer = graph.nodes.find(n => n.id === edge.source)!;
      const from = ports(producer.data).outputs.find(p => p.id === edge.sourceHandle)!;
      if (from.type !== pin.type) {
        pin.type = from.type;
        pin.accepts = undefined;
      }
      if (pin.type === "path") pin.pathRule = from.pathRule ?? producer.data.pathRule ?? (member.data.kind === "create" ? "create" : "file");
      const shared = input.data.pins!.find(p => p.label === pin.label && p.type === pin.type && p.pathRule === pin.pathRule &&
        edges.some(e => e.target === id && e.targetHandle === p.id && e.source === edge.source && e.sourceHandle === edge.sourceHandle));
      const port = shared?.id ?? edge.target + ":" + edge.targetHandle;
      if (!shared) {
        input.data.pins!.push({ ...pin, id: port });
        edges.push(connect(edge.source, id, port, edge.sourceHandle!));
      } else if (!pin.optional) shared.optional = false;
      inner.edges.push(connect(input.id, member.id, pin.id, port));
    } else edges.push(edge);
  }
  group.data.graph = inner;
  return { ...graph, nodes: [...graph.nodes.filter(n => !ids.has(n.id)).map(n => ({ ...n, selected: false })), group], edges };
}

// Resolve both sides through actual interface wires, including fan-out and pass-through.
export function expand(graph: Graph, group: RecipeNode, evaluating = false): Graph {
  const inner = group.data.graph!;
  const memberId = (id: string) => group.id + "_" + id;
  const input = inner.nodes.find(n => n.data.kind === "customInput")!;
  const output = inner.nodes.find(n => n.data.kind === "customOutput")!;
  const nodes = graph.nodes.filter(n => n.id !== group.id).map(n => ({ ...n, selected: false }));
  const edges = graph.edges.filter(e => e.source !== group.id && e.target !== group.id);
  for (const n of inner.nodes) {
    if (isInterface(n.data.kind)) continue;
    nodes.push({ ...n, id: memberId(n.id), selected: true,
      position: { x: group.position.x + n.position.x, y: group.position.y + n.position.y } });
  }
  for (const edge of inner.edges) {
    let source = memberId(edge.source), handle = edge.sourceHandle!;
    const constraints: Input[] = [];
    const trace = [memberId(edge.id)];
    if (edge.source === input.id) {
      const pin = input.data.pins!.find(p => p.id === handle)!;
      const wire = graph.edges.find(e => e.target === group.id && e.targetHandle === handle);
      if (wire) {
        source = wire.source;
        handle = wire.sourceHandle!;
        trace.push(...(wire.data?.trace as string[] ?? [wire.id]));
        constraints.push(...(wire.data?.constraints as Input[] ?? []), pin);
      } else {
        const value = group.data.args?.[pin.id] ?? pin.defaultValue ?? "";
        if (pin.type === "exec" || (pin.optional && !value) || (!evaluating && !editable(pin))) continue;
        source = memberId(input.id + "~" + pin.id);
        handle = "out";
        if (!nodes.some(n => n.id === source)) {
          const literal = makeNode("constant", source, {
            x: group.position.x + input.position.x,
            y: group.position.y + input.position.y + input.data.pins!.indexOf(pin) * 175,
          }, pin.label);
          nodes.push({ ...literal, selected: true, data: { ...literal.data, value, literal: pin } });
        }
      }
    }
    const targets = edge.target === output.id
      ? graph.edges.filter(e => e.source === group.id && e.sourceHandle === edge.targetHandle)
      : [{ ...edge, target: memberId(edge.target) }];
    for (const target of targets) {
      const link = connect(source, target.target, target.targetHandle!, handle);
      const checks = [...constraints, ...(target.data?.constraints as Input[] ?? [])];
      if (evaluating) {
        const outgoing = edge.target === output.id ? (target.data?.trace as string[] ?? [target.id]) : [];
        link.data = { constraints: checks, trace: [...trace, ...outgoing] };
      }
      edges.push(link);
    }
  }
  return { ...graph, nodes, edges };
}

export function flatten(graph: Graph): Graph {
  let flat = graph;
  let group;
  while ((group = flat.nodes.find(n => n.data.graph))) flat = expand(flat, group, true);
  return flat;
}

export function serialize(graph: Graph, name: string) {
  function encode(g: Graph): object {
    return {
      nodes: g.nodes.map(({ id, position, data }) => ({
        id, position, ...data, script: data.script?.source, graph: data.graph && encode(data.graph), api: catalog[data.kind].api,
      })),
      edges: g.edges.map(({ source, sourceHandle, target, targetHandle }) => ({ source, output: sourceHandle, target, input: targetHandle })),
    };
  }
  return JSON.stringify({ name, recipeType: graph.recipeType, previewApp: graph.previewApp, ...encode(graph) }, null, 2);
}

const automation: Graph = {
  recipeType: "app",
  nodes: [
    makeNode("appStart", "event", { x: 0, y: -45 }),
    makeNode("appInfo", "current", { x: 0, y: -250 }),
    makeNode("compare", "when", { x: 315, y: -45 }),
    makeNode("bottle", "id", { x: 0, y: 143 }),
    makeNode("prefix", "prefix", { x: 315, y: 143 }),
    makeNode("constant", "exe", { x: 0, y: 330 }, "실행 파일"),
    makeNode("manifest", "wine", { x: 0, y: 535 }, "Wine 전송 방식"),
    makeNode("directory", "dir", { x: 315, y: 510 }),
    makeNode("file", "file", { x: 620, y: 510 }),
    makeNode("shell", "shell", { x: 925, y: 510 }, "시작 스크립트"),
    makeNode("launch", "run", { x: 665, y: 191 }, "이터널 리턴 실행"),
  ],
  edges: [
    connect("event", "run", "exec"),
    connect("current", "when", "left"), connect("when", "run", "when"), connect("id", "prefix", "bottle"), connect("prefix", "run", "prefix"),
    connect("exe", "run", "executable"), connect("wine", "shell", "input"), connect("dir", "file", "path"),
    connect("file", "shell", "file"), connect("shell", "run", "before"),
  ],
};
automation.previewApp = "steam:1049590";
automation.nodes.find(n => n.id === "when")!.data.operand = "이터널 리턴";
automation.nodes.find(n => n.id === "run")!.data.value = "-applaunch 1049590";
export const advanced = collapse(automation, new Set(["dir", "file", "shell"]), "prepare", "스크립트 준비");

// Named lists are scoped to one graph so editing a copy cannot change its source template.
export function syncEnums(previous: Graph, next: Graph, id: string) {
  const before = previous.nodes.find(n => n.id === id)!.data;
  const after = next.nodes.find(n => n.id === id)!.data;
  const changed = [after.enumeration !== before.enumeration ? after.enumeration : undefined,
    ...after.pins?.filter(p => p.enumeration !== before.pins?.find(old => p.id === old.id)?.enumeration).map(p => p.enumeration) ?? []]
    .find(Boolean);
  if (!changed) return;
  next.nodes = next.nodes.map(n => {
    const data = { ...n.data };
    if (data.enumeration?.name === changed.name) data.enumeration = changed;
    if (data.pins) data.pins = data.pins.map(p => p.enumeration?.name === changed.name ? { ...p, enumeration: changed } : p);
    return { ...n, data };
  });
}
