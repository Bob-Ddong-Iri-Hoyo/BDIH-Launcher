import {
  appFields, comparisons, allowed, catalog, compatible, connect, isInterface, makeNode, ports, portTypes, serialize,
  type Graph, type Kind, type Input, type RecipeNode,
} from "./graph";
import { parseScript, sdk, type Script } from "./script";

const format = "bdih.recipe";
const version = 1;
export const fileLimit = 2_000_000;
type Native = { kind: Kind; version: number; label: string; api?: string; signatures: ReturnType<typeof ports>[] };
type Serialized = {
  nodes: (Omit<RecipeNode["data"], "graph" | "script"> & {
    id: string; position: RecipeNode["position"]; graph?: Serialized; script?: string; api?: string;
  })[];
  edges: { source: string; target: string; input: string; output: string }[];
};

export function pack(graph: Graph, name: string) {
  const recipe = JSON.parse(serialize(graph, name)) as Serialized & { previewApp?: string; recipeType: Graph["recipeType"]; name: string };
  const native = new Map<Kind, Native>();
  const scripts: { file: string; source: string; permissions: string[] }[] = [];
  let groups = 0;
  function visit(current: Graph, encoded: Serialized) {
    current.nodes.forEach(({ data }, i) => {
      const { kind, script } = data;
      const node = encoded.nodes[i];
      if (data.graph) {
        groups++;
        visit(data.graph, node.graph!);
      } else if (script) {
        let entry = scripts.find(s => s.source === script.source);
        if (!entry) {
          entry = { file: "scripts/" + (scripts.length + 1) + "-" + script.id + ".ts", source: script.source, permissions: script.permissions };
          scripts.push(entry);
        }
        node.script = entry.file;
      } else {
        const def = catalog[kind];
        const spec = native.get(kind) ?? { kind, version: 1, label: def.label, api: def.api, signatures: [] };
        const signature = ports(data);
        if (!spec.signatures.some(s => JSON.stringify(s) === JSON.stringify(signature))) spec.signatures.push(signature);
        native.set(kind, spec);
      }
    });
  }
  visit(graph, recipe);
  return { format, version, recipe, groups, native: [...native.values()], scripts, sdk: scripts.length ? sdk : undefined };
}

function check(value: unknown, reason = "레시피 파일 형식을 확인하세요."): asserts value {
  if (!value) throw Error(reason);
}
const string = (v: unknown) => typeof v === "string";
const signatureKey = (value: ReturnType<typeof ports>) => JSON.stringify(value, (_, v) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v);
function validatePin(p: Input) {
  check(p && string(p.id) && p.id && string(p.label) && (p.type === "exec" || Object.hasOwn(portTypes, p.type)));
  if (p.enumeration) check(string(p.enumeration.name) && string(p.enumeration.values));
  if (p.defaultValue !== undefined) check(string(p.defaultValue));
  if (p.description !== undefined) check(string(p.description));
}

// Rebuild against local node definitions. Only TS source is portable, never a compiled instruction tree.
export function unpack(raw: string) {
  check(raw.length <= fileLimit, "2 MB 이하의 패키지를 선택하세요.");
  const pkg = JSON.parse(raw) as ReturnType<typeof pack>;
  check(pkg?.format === format && pkg.version === version, "지원하지 않는 패키지 형식 또는 버전입니다.");
  const { recipe, scripts, native } = pkg;
  check(recipe && string(recipe.name) && ["app", "bottle"].includes(recipe.recipeType));
  check(Array.isArray(scripts) && Array.isArray(native));
  if (scripts.length) check(pkg.sdk === sdk, "스크립트 SDK 선언이 누락되었거나 호환되지 않습니다.");
  const required = new Map<Kind, Native>();
  for (const def of native) {
    check(def && Object.hasOwn(catalog, def.kind) && def.version === 1 && def.api === catalog[def.kind].api &&
      !required.has(def.kind), "지원하지 않는 Native 노드 또는 API 버전입니다.");
    required.set(def.kind, def);
  }
  const sources = new Map<string, Script>();
  for (const s of scripts) {
    check(string(s.file) && string(s.source) && !sources.has(s.file));
    const script = parseScript(s.source);
    check(JSON.stringify(s.permissions) === JSON.stringify(script.permissions), "스크립트의 권한 선언이 다릅니다.");
    sources.set(s.file, script);
  }
  let count = 0;
  function decode(g: Serialized, depth: number): Graph {
    check(depth <= 12 && Array.isArray(g.nodes) && Array.isArray(g.edges));
    count += g.nodes.length + g.edges.length;
    check(count <= 1500, "그래프가 너무 큽니다.");
    const graph: Graph = { recipeType: recipe.recipeType, nodes: [], edges: [] };
    const ids = new Set<string>();
    for (const row of g.nodes) {
      const { id, position, graph: inner, script, api, ...data } = row;
      const { kind, name, value } = data;
      check(string(id) && /^[\w:@.~-]+$/.test(id) && !ids.has(id) && !Object.hasOwn(Object.prototype, id));
      ids.add(id);
      check(Number.isFinite(position.x) && Number.isFinite(position.y) && string(name) && string(value));
      check(Object.hasOwn(catalog, kind) && allowed(kind, graph.recipeType), "허용되지 않은 노드가 있습니다.");
      check((kind === "custom") === !!inner && (kind === "typescript") === !!script);
      const node = makeNode(kind, id, { x: position.x, y: position.y }, name);
      for (const [key, v] of Object.entries(data)) {
        if (!["pins", "literal", "enumeration", "block", "args", "asApp", "sharedBottle"].includes(key)) check(string(v));
      }
      if (data.block) check(string(data.block.id) && string(data.block.title) && /^#[0-9a-f]{6}$/i.test(data.block.color));
      if (data.args) check(Object.values(data.args).every(string));
      if (data.enumeration) check(string(data.enumeration.name) && string(data.enumeration.values));
      if (data.literal) { check(kind === "constant"); validatePin(data.literal); }
      if (kind === "appInfo") check(Object.hasOwn(appFields, value));
      if (kind === "compare") check(Object.hasOwn(comparisons, value));
      if (kind === "if") check(Object.hasOwn(portTypes, value));
      if (isInterface(kind)) {
        check(depth && Array.isArray(data.pins) && new Set(data.pins.map(p => p.id)).size === data.pins.length);
        data.pins.forEach(validatePin);
        node.deletable = false;
      } else check(data.pins === undefined);
      node.data = data;
      if (inner) node.data.graph = decode(inner, depth + 1);
      else if (script) {
        check(sources.has(script), "패키지에 TS 원문이 누락되었습니다.");
        node.data.script = sources.get(script);
      } else {
        const def = required.get(kind);
        check(def && api === def.api, "필요한 Native 노드가 누락되었습니다.");
        const signature = signatureKey(ports(node.data));
        check(def.signatures.some(s => signatureKey(s) === signature), "Native 노드의 입출력 정의가 다릅니다.");
      }
      graph.nodes.push(node);
    }
    if (depth) {
      for (const side of ["customInput", "customOutput"]) check(graph.nodes.filter(n => n.data.kind === side).length === 1);
    }
    const links = new Set<string>();
    for (const e of g.edges) {
      check([e.source, e.target, e.input, e.output].every(string));
      const link = connect(e.source, e.target, e.input, e.output);
      check(!links.has(link.id) && compatible(graph, link), "연결할 수 없는 포트나 순환 연결이 있습니다.");
      links.add(link.id);
      graph.edges.push(link);
    }
    return graph;
  }
  check(recipe.previewApp === undefined || string(recipe.previewApp));
  const graph = decode(recipe, 0);
  graph.previewApp = recipe.previewApp;
  return { name: recipe.name, graph };
}
