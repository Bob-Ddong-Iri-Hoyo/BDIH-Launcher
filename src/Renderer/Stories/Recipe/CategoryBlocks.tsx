import { ViewportPortal } from "@xyflow/react";
import { Palette, Ungroup } from "lucide-react";
import type { Graph, RecipeNode } from "./graph";

type Block = NonNullable<RecipeNode["data"]["block"]>;
const colors = ["#75b9ff", "#c49bff", "#f3ac78", "#64d2af", "#ff94b1"];

export function assignBlock(graph: Graph, members: Set<string>, block?: Block): Graph {
  return { ...graph, nodes: graph.nodes.map(n => members.has(n.id) ? { ...n, data: { ...n.data, block } } : n) };
}

// Only the backdrop changes. The member nodes keep their ports, positions and execution scope.
export function CategoryBlocks({ graph, change, select }: {
  graph: Graph;
  change?: (graph: Graph) => void;
  select?: (ids: Set<string>) => void;
}) {
  const blocks = new Map<string, RecipeNode[]>();
  for (const node of graph.nodes) {
    const block = node.data.block;
    if (!block) continue;
    const group = blocks.get(block.id) ?? [];
    group.push(node);
    blocks.set(block.id, group);
  }
  return <ViewportPortal>
    {[...blocks].map(([id, nodes]) => {
      const block = nodes[0].data.block!;
      const left = Math.min(...nodes.map(n => n.position.x)) - 19;
      const top = Math.min(...nodes.map(n => n.position.y)) - 54;
      const width = Math.max(...nodes.map(n => n.position.x + (n.measured?.width ?? 230))) + 19 - left;
      const height = Math.max(...nodes.map(n => n.position.y + (n.measured?.height ?? 162))) + 19 - top;
      const ids = new Set(nodes.map(n => n.id));
      const edit = (next?: Block) => change?.(assignBlock(graph, ids, next));
      return <div className="nr-block" key={id} style={{ left, top, width, height, color: block.color }}>
        <div className="nodrag nopan">
          {change ? <>
            <input aria-label="블록 이름" key={block.title} defaultValue={block.title}
              onBlur={e => {
                const title = e.target.value.trim() || block.title;
                e.target.value = title;
                if (title !== block.title) edit({ ...block, title });
              }} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
            <button title="블록 전체 선택" onClick={() => select?.(ids)}>{nodes.length}개 선택</button>
            <button title="블록 색상 변경" onClick={() => edit({ ...block, color: colors[(colors.indexOf(block.color) + 1) % colors.length] })}><Palette size={15} /></button>
            <button title="분류 블록 해제" onClick={() => edit()}><Ungroup size={15} /></button>
          </> : <strong>{block.title}</strong>}
        </div>
      </div>;
    })}
  </ViewportPortal>;
}
