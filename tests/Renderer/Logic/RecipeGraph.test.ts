import {
  advanced, collapse, compatible, connect, example, expand, flatten, makeNode, ports, serialize,
} from "../../../src/Renderer/Stories/Recipe/graph";
import { lookup, plan } from "../../../src/Renderer/Stories/Recipe/preview";
import { logicGraph } from "../../../src/Renderer/Stories/Recipe/launchExamples";

describe("Storybook recipe graph", () => {
  it("selects a field on a single Bottle node", () => {
    const graph = logicGraph();
    const bottle = graph.nodes.find(n => n.data.kind === "bottle")!;
    bottle.data.value = "jadeiteVersionId";
    expect(plan(graph, { bottle: "hoyo-main" }).results.get("bottle")).toBe("v5.0.1");
    expect(plan(graph).errors.join()).toContain("Bottle ID");
    bottle.data.value = "path";
    expect(plan(graph).results.get("bottle")).toMatch(/Bottles\/steam-main$/);
  });

  it("short-circuits And, Or and If and maps lists from either branch", () => {
    const graph = logicGraph();
    expect(graph.edges.every(e => compatible(graph, e))).toBe(true);
    const result = plan(graph);
    expect(result.errors).toEqual([]);
    expect(result.results.has("families")).toBe(false);
    expect(result.results.has("er")).toBe(false);
    expect(result.results.get("each")).toBe('echo "0 · custom"\necho "1 · portable"');
    expect(plan(graph, {}, "steam:1049590").skipped).toBe(0);
    expect(plan(graph, { enabled: "false" }).skipped).toBe(1);
    expect(plan(graph, { enabled: "0" }).skipped).toBe(1);
    const skipped = plan(graph, {}, "hoyo:zzz");
    expect(skipped.skipped).toBe(1);
    expect(skipped.results.has("enabled")).toBe(false);
    expect(skipped.results.has("wine")).toBe(false);
    graph.nodes.find(n => n.id === "wine")!.data.value = "builtin";
    expect(plan(graph).results.get("each")).toBe('echo "0 · crossover"');
  });

  it("returns an empty field for Wine without a manifest and preserves the metadata port across grouping", () => {
    const graph = logicGraph();
    const isolated = plan(graph, {}, undefined, "families");
    expect(isolated.errors).toEqual([]);
    expect(isolated.results.get("families")).toBe("");
    const group = collapse(graph, new Set(["wine", "families"]), "provider", "Wine 정보");
    expect(group.edges.every(e => compatible(group, e))).toBe(true);
    expect(plan(group).results.get("choose")).toBe("custom, portable");
  });

  it("iterates directory matches, empty lists and bounded JSON arrays without evaluating scripts", () => {
    const graph = logicGraph();
    expect(plan(graph, { fallback: "[]" }).results.get("each")).toBe("");
    expect(plan(graph, { fallback: "[bad" }).errors.join()).toContain("JSON");
    expect(plan(graph, { fallback: Array(101).fill("x").join(",") }).errors.join()).toContain("100");
    graph.nodes.push(makeNode("directory", "dir", { x: 0, y: 0 }));
    graph.edges = graph.edges.filter(e => e.target !== "each");
    graph.edges.push(connect("dir", "each", "items", "matches"));
    expect(plan(graph).results.get("each")).toBe('echo "0 · ~/Scripts/metal.sh"\necho "1 · ~/Scripts/steam.sh"');
  });

  it("preserves both outputs of a group and its upstream input through nesting and expansion", () => {
    const group = collapse(example, new Set(["prefix", "exe"]), "inputs", "Launch inputs");
    const nested = collapse(group, new Set(["inputs", "script"]), "setup", "Setup");
    const setup = nested.nodes.find(n => n.id === "setup")!;
    expect(ports(setup.data).outputs.map(p => p.type).sort()).toEqual(["prefix", "script", "text"]);
    expect(plan(nested, { id: "my-bottle" }).steps.at(-1)?.detail).toEqual("Prefix = my-bottle\nsteam.exe");
    expect(plan(expand(nested, setup)).errors).toEqual([]);
    const saved = JSON.parse(serialize(nested, "Steam"));
    expect(saved.edges).toContainEqual({ source: "setup", output: "inputs:exe:out", target: "run", input: "executable" });
  });

  it("keeps separate input values for two instances of the same custom node", () => {
    const graph = collapse(example, new Set(example.nodes.map(n => n.id)), "first", "Steam");
    const first = graph.nodes[0];
    graph.nodes.push({ ...first, id: "second" });
    const result = plan(graph, { first_id: "one", second_id: "two" });
    expect(result.steps.filter(s => s.node.data.kind === "launch").map(s => s.detail)).toEqual([
      "Prefix = one\nsteam.exe", "Prefix = two\nsteam.exe",
    ]);
  });

  it("skips file and API steps for unmatched app IDs and previews mock file contents on match", () => {
    const skipped = plan(advanced, {}, "steam:123");
    expect(skipped.skipped).toBe(1);
    expect(skipped.steps.map(s => s.node.data.kind)).toEqual(["appStart", "appInfo", "compare", "launch"]);
    const match = plan(advanced);
    expect(match.errors).toEqual([]);
    expect(match.steps.find(s => s.node.data.kind === "shell")?.detail).toContain("INPUT = fifo\n");
    expect(match.steps.find(s => s.node.data.kind === "shell")?.detail).toContain("export MTL_HUD_ENABLED=1");
    expect(lookup("groups.0.options.0.default")).toBe("false");
    expect(lookup("constructor")).toBeUndefined();
  });

  it("rejects cycles between script inputs and rejects incompatible links", () => {
    const graph = flatten(advanced);
    graph.nodes.push(makeNode("shell", "extra", { x: 0, y: 0 }));
    graph.edges.push(connect("prepare_shell", "extra", "file"));
    expect(compatible(graph, connect("extra", "prepare_shell", "file"))).toBe(false);
    expect(compatible(graph, connect("extra", "run", "prefix"))).toBe(false);
  });
});
