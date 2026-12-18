import { isInterface, portTypes, allowed, catalog, compatible, connect, makeNode, ports, type Graph, type Kind, type RecipeNode } from "./graph";

export type Anchor = { id: string; handle?: string; direction?: "source" | "target" };
export type Suggestion = {
  kind: Kind;
  label: string;
  detail: string;
  template?: RecipeNode;
  data?: Partial<RecipeNode["data"]>;
  wire?: { forward: boolean; from: string; to: string };
};

export function suggestions(graph: Graph, anchor?: Anchor, templates: RecipeNode[] = []) {
  const result: Suggestion[] = [];
  const origin = graph.nodes.find(n => n.id === anchor?.id);
  const candidates = (Object.keys(catalog) as Kind[]).filter(k => !isInterface(k) && allowed(k, graph.recipeType))
    .map(kind => makeNode(kind, "@candidate", { x: 0, y: 0 }));
  for (const candidate of [...candidates, ...templates]) {
    const { kind, name } = candidate.data;
    const entry = { kind, label: name, template: templates.includes(candidate) ? candidate : undefined };
    if (!anchor) {
      result.push({ ...entry, detail: candidate.data.description || catalog[kind].description });
      continue;
    }
    if (!origin) continue;
    for (const forward of [true, false]) {
      if (anchor.direction && (anchor.direction === "source") !== forward) continue;
      const originPorts = ports(origin.data);
      for (const pin of forward ? originPorts.outputs : originPorts.inputs) {
        if (anchor.handle && anchor.handle !== pin.id) continue;
        if (!forward && !anchor.handle && graph.edges.some(e => e.target === origin.id && e.targetHandle === pin.id)) continue;
        const data: Partial<RecipeNode["data"]> = {};
        if (!forward && kind === "variable" && pin.type === "path") {
          data.inputType = "path";
          data.pathRule = origin.data.kind === "create" ? "create" : "file";
        }
        if (kind === "if" && pin.type !== "exec") data.value = pin.type;
        const test = { ...candidate, id: "@candidate", data: { ...candidate.data, ...data } };
        const other = ports(test.data);
        for (const port of forward ? other.inputs : other.outputs) {
          const link = forward ? connect(origin.id, test.id, port.id, pin.id) : connect(test.id, origin.id, pin.id, port.id);
          if (!compatible({ ...graph, nodes: [...graph.nodes, test] }, link)) continue;
          const detail = forward ? pin.label + " → " + port.label : port.label + " → " + pin.label;
          result.push({ ...entry, data, detail, wire: { forward, from: link.sourceHandle!, to: link.targetHandle! } });
        }
      }
    }
  }
  return result;
}

export function templateCopy(node: RecipeNode, id: string, name: string): RecipeNode {
  return { ...makeNode("custom", id, { x: 0, y: 0 }), data: { ...structuredClone(node.data), block: undefined, name } };
}

// Use the same query syntax in the library, context menu and wire suggestions.
export function matchesNode(query: string, data: RecipeNode["data"], detail = "") {
  const def = catalog[data.kind];
  const { inputs, outputs } = ports(data);
  const describe = (pins: typeof inputs) => pins.map(p =>
    [p.type, p.type === "exec" ? "실행" : portTypes[p.type], p.label, p.enumeration?.name, p.description].join(" ")).join(" ").toLowerCase();
  const input = describe(inputs), output = describe(outputs);
  const all = [data.name, data.kind, def.label, def.description, def.group, def.api, data.description, data.tags,
    data.origin, data.script?.category, data.script?.id, data.script?.tags.join(" "), detail, input, output].join(" ").toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => {
    if (word.startsWith("in:")) return input.includes(word.slice(3));
    if (word.startsWith("out:")) return output.includes(word.slice(4));
    if (word.startsWith("#")) return [data.tags, ...data.script?.tags ?? []].join(" ").toLowerCase().includes(word.slice(1));
    return all.includes(word);
  });
}
