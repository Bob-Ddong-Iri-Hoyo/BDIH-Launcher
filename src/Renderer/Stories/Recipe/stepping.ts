import type { Graph } from "./graph";
import type { TraceStep } from "./preview";

export type Frame = { graph: Graph; prefix: string; name: string; id: string; pin?: string };
export type Cursor = { index: number; level: number };
export type StepMode = "into" | "over" | "out";

export type TraceRow = { start: number; end: number; depth: number; name: string; group: boolean };

export function traceRows(paths: Frame[][], cursor: Cursor, all: boolean) {
  const rows: TraceRow[] = [];
  const scope = paths[cursor.index];
  paths.forEach((path, i) => {
    let depth = 0;
    while (depth < cursor.level && path[depth + 1]?.prefix === scope[depth + 1].prefix) depth++;
    if (all) depth = path.length - 1;
    const frame = path[depth];
    const previous = rows.at(-1);
    const last = previous && paths[previous.start][previous.depth];
    if (previous && last?.prefix === frame.prefix && last.id === frame.id && last.pin === frame.pin) {
      previous.end = i;
    } else {
      const node = frame.graph.nodes.find(n => n.id === frame.id)!;
      rows.push({ start: i, end: i, depth, name: frame.pin ?? node.data.name, group: !!node.data.graph });
    }
  });
  return rows;
}

// expand() scopes each instance's node IDs, including IDs containing underscores.
export function framesFor(graph: Graph, id: string, name: string, prefix = ""): Frame[] {
  for (const node of graph.nodes) {
    const key = prefix + node.id;
    const frame = { graph, name, prefix, id: node.id };
    if (id === key) return [frame];
    if (node.data.kind === "customInput" && id.startsWith(key + "~")) {
      const pin = node.data.pins?.find(p => id === key + "~" + p.id);
      return [{ ...frame, pin: pin?.label }];
    }
    if (node.data.graph && id.startsWith(key + "_")) {
      const path = framesFor(node.data.graph, id, node.data.name, key + "_");
      if (path.length) return [frame, ...path];
    }
  }
  return [];
}

export function moveTrace(steps: TraceStep[], paths: Frame[][], at: Cursor, mode: StepMode, breaks: Set<string>): Cursor {
  const { index, level } = at;
  const path = paths[index];
  if (!path?.length || (mode === "out" && !level)) return at;
  if (mode === "into" && path[level + 1]) return { index, level: level + 1 };

  const depth = mode === "out" ? level - 1 : level;
  const current = path[depth];
  for (let i = index + 1; i < steps.length; i++) {
    const next = paths[i][depth];
    if (steps[i].status === "failed" || breaks.has(steps[i].node.id)) {
      return { index: i, level: paths[i].length - 1 };
    }
    if (mode === "into" || !next || current.prefix !== next.prefix || current.id !== next.id || current.pin !== next.pin) {
      // When a child returns, don't automatically enter its next sibling group.
      let common = 0;
      while (common < depth && paths[i][common + 1]?.prefix === path[common + 1].prefix) common++;
      return { index: i, level: common };
    }
  }
  return { index: steps.length - 1, level: depth };
}
