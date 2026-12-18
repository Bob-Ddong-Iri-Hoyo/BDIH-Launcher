import { pack, unpack } from "../../../src/Renderer/Stories/Recipe/bundle";
import { collapse, compatible, connect, makeNode, ports, serialize, type Graph } from "../../../src/Renderer/Stories/Recipe/graph";
import { bottleGraph, discoveryGraph, graphicsGraph, hoyoGraph, logicGraph, scriptGraph } from "../../../src/Renderer/Stories/Recipe/launchExamples";
import { parseScript, sampleSource, simulate } from "../../../src/Renderer/Stories/Recipe/script";
import { plan } from "../../../src/Renderer/Stories/Recipe/preview";
import { matchesNode } from "../../../src/Renderer/Stories/Recipe/nodeMenu";

describe("Portable Storybook recipes", () => {
  for (const make of [scriptGraph, hoyoGraph, bottleGraph, graphicsGraph, discoveryGraph, logicGraph]) {
    it("preserves the graph, edges and preview for " + make.name, () => {
      const graph = make();
      const raw = JSON.stringify(pack(graph, "Sample"));
      const restored = unpack(raw);
      expect(JSON.parse(serialize(restored.graph, restored.name))).toEqual(JSON.parse(serialize(graph, "Sample")));
      expect(plan(restored.graph).errors).toEqual([]);
      expect(plan(restored.graph).processes).toEqual(plan(graph).processes);
    });
  }

  it("bundles nested sources once and resolves native contracts at import", () => {
    const graph = scriptGraph();
    const reader = graph.nodes.find(n => n.id === "reader")!;
    graph.nodes.push({ ...reader, id: "second" });
    const grouped = collapse(graph, new Set(["reader", "normalize"]), "fields", "Fields");
    const pkg = pack(grouped, "Steam");
    expect(pkg.scripts).toHaveLength(1);
    expect(pkg.scripts[0].source).toBe(sampleSource);
    expect(pkg.sdk).toContain("@bdih/sdk");
    expect(pkg.native.some(n => n.kind === "wine")).toBe(true);
    expect(pkg.native.some(n => n.kind === "typescript")).toBe(false);
    const restored = unpack(JSON.stringify(pkg)).graph;
    expect(plan(restored).processes[0].args.at(-1)).toBe("1049590");
    expect(restored.nodes.find(n => n.id === "fields")!.data.graph!.nodes.find(n => n.id === "@in")!.deletable).toBe(false);
    expect(() => unpack(JSON.stringify({ ...pkg, scripts: [] }))).toThrow(/TS/);
    expect(() => unpack(JSON.stringify({ ...pkg, native: [] }))).toThrow(/Native/);
    pkg.native[0].version++;
    expect(() => unpack(JSON.stringify(pkg))).toThrow(/버전/);
  });

  it("rejects invalid packages before replacing the canvas", () => {
    const pkg = pack(scriptGraph(), "bad");
    pkg.recipe.edges.push(pkg.recipe.edges[0]);
    expect(() => unpack(JSON.stringify(pkg))).toThrow(/연결/);
    pkg.recipe.edges.pop();
    pkg.scripts[0].source = sampleSource.replace("ctx.text.between", "fetch");
    expect(() => unpack(JSON.stringify(pkg))).toThrow(/SDK/);
  });
});

describe("SDK preview", () => {
  it("derives typed pins from source and propagates the selected output, including booleans", () => {
    const graph = scriptGraph();
    const reader = graph.nodes.find(n => n.id === "reader")!;
    expect(matchesNode("#acf in:text", reader.data)).toBe(true);
    const script = parseScript(sampleSource.replace("title: Output.string", "title: Output.boolean")
      .replace(/title: ctx.text.between.+/, 'title: ctx.text.contains(text, "Eternal"),'));
    reader.data.script = script;
    expect(ports(reader.data).outputs[1].type).toBe("condition");
    const result = plan(graph);
    expect(result.steps.find(s => s.node.id === "reader")!.outputs).toEqual({ appId: "1049590", title: true });
    expect(result.processes[0].args.at(-1)).toBe("1049590");
  });

  it("validates selector inputs and reads files only through the declared fixture API", () => {
    const graph = scriptGraph();
    const node = graph.nodes.find(n => n.id === "reader")!;
    node.data.script = parseScript(sampleSource.replace('Input.string({ label: "파일 내용" })',
      'Input.enum({ options: ["one", "two"], default: "one" })').replace("const text: string = input.content;", "const text = input.content;")
      .replace(/title: ctx.text.between.+/, "title: text,"));
    graph.edges = graph.edges.filter(e => e.target !== "reader");
    expect(plan(graph, {}, "", "reader").steps[0].outputs.title).toBe("one");
    node.data.args = { content: "wrong" };
    expect(plan(graph, {}, "", "reader").errors.join()).toContain("목록");
    const source = sampleSource.replace("= input.content;", "= ctx.fs.readText(input.content);");
    expect(() => parseScript(source)).toThrow(/fs.read/);
    const allowed = parseScript(source.replace("permissions: []", 'permissions: ["fs.read"]'));
    expect(simulate(allowed, { content: "test" }, { test: '"name" "abc"' }).title).toBe("abc");
    expect(() => simulate(allowed, { content: "/etc/hosts" }, {})).toThrow(/예제/);
    expect(() => parseScript(sampleSource.replace("ctx.text.between", "globalThis.eval"))).toThrow(/SDK/);
  });

  it("combines generic JSON, collection and text nodes", () => {
    const nodes = (["constant", "parseJson", "getField", "split", "getField", "between"] as const)
      .map((k, i) => makeNode(k, String(i), { x: i * 250, y: 0 }));
    const graph: Graph = { nodes, recipeType: "app", edges: ["text", "data", "text", "data", "text"].map((id, i) =>
      connect(String(i), String(i + 1), id)) };
    nodes[0].data.value = '{"games":[{"ids":"a=1.,b=2."}]}';
    nodes[2].data.value = "games.0.ids";
    nodes[4].data.value = "1";
    nodes[5].data.delimiter = ".";
    expect(graph.edges.every(e => compatible(graph, e))).toBe(true);
    expect(plan(graph, {}, "", "5").results.get("5")).toBe("2");
  });
});
