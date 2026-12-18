import { collapse, compatible, connect, flatten, makeNode, serialize } from "../../../src/Renderer/Stories/Recipe/graph";
import { bottleGraph, customWineGraph, discoveryGraph, launchGraph, logicGraph, hoyoGraph } from "../../../src/Renderer/Stories/Recipe/launchExamples";
import { bottleInfo, bottleRoot, customWine } from "../../../src/Renderer/Stories/Recipe/bottles";
import { validatePath } from "../../../src/Renderer/Stories/Recipe/inputs";
import { suggestions } from "../../../src/Renderer/Stories/Recipe/nodeMenu";
import { plan } from "../../../src/Renderer/Stories/Recipe/preview";

describe("Recipe events in Storybook", () => {
  it("builds a draft from authored form fields without initializing Wine", () => {
    const graph = bottleGraph();
    expect(graph.edges.every(e => compatible(graph, e))).toBe(true);
    expect(JSON.parse(serialize(graph, "test")).recipeType).toBe("bottle");
    const result = plan(graph, { name: "Games", graphics: "D3DMetal", wine: customWine });
    expect(result.errors).toEqual([]);
    expect(result.drafts).toEqual([{ name: "Games", path: bottleRoot + "my-games", wine: customWine, graphics: "D3DMetal" }]);
    expect(result.processes).toEqual([]);
    expect(plan(graph, { path: bottleRoot + "steam-main" }).drafts).toEqual([]);
    expect(plan(graph, { graphics: "unknown" }).drafts).toEqual([]);
    expect(plan(graph, { path: "/missing/new" }).errors.join()).toContain("부모");
    expect(validatePath("~/Scripts/metal.sh", "file")).toBeUndefined();
    expect(validatePath("~/Scripts", "file")).toBeDefined();
    expect(validatePath("~/Scripts", "directory")).toBeUndefined();
    expect(validatePath("~/Scripts/metal.sh", "directory")).toBeDefined();
  });

  it("rejects creation in an app recipe even when nested and preserves the Bottle defaults", () => {
    const graph = customWineGraph();
    const before = bottleInfo("custom-wine");
    graph.nodes.find(n => n.data.kind === "graphics")!.data.value = "DXMT";
    expect(plan(graph).processes[0].graphics.backend).toBe("DXMT");
    expect(bottleInfo("custom-wine")).toEqual(before);
    graph.nodes.push(makeNode("create", "create", { x: 0, y: 0 }));
    const invalid = collapse(graph, new Set(["create"]), "hidden", "Nested");
    expect(plan(invalid).errors.join()).toContain("허용되지");
    expect(plan(invalid).processes).toEqual([]);
  });

  it("only follows connected execution wires and the selected branch", () => {
    const graph = logicGraph();
    expect(plan(graph).results.has("run")).toBe(true);
    expect(plan(graph, { enabled: "false" }).results.has("run")).toBe(false);
    graph.edges = graph.edges.filter(e => e.target !== "run" || e.targetHandle !== "exec");
    graph.edges.push(connect("branch", "run", "exec", "false"));
    expect(plan(graph, { enabled: "false" }).results.has("run")).toBe(true);
    expect(plan(graph).results.has("run")).toBe(false);
    graph.edges = graph.edges.filter(e => e.source !== "event");
    expect(plan(graph).errors.join()).toContain("실행 선");
    expect(plan(graph).results.has("run")).toBe(false);
  });

  it("separates discovery and app launch while sharing one executable path", () => {
    const graph = discoveryGraph();
    expect(graph.edges.every(e => compatible(graph, e))).toBe(true);
    const install = plan(graph, {}, undefined, undefined, { event: "installStart" });
    expect(install.errors).toEqual([]);
    expect(install.candidates).toMatchObject([{ bottle: "hoyo-main", name: "원신", recipe: "hoyo.genshin", path: expect.stringMatching(/GenshinImpact.exe$/) }]);
    expect(install.processes).toEqual([]);
    const other = plan(graph, { found: "/Users/demo/Games/Star Rail/Games/StarRail.exe" }, undefined, undefined, { event: "installStart" });
    expect(other.errors).toEqual([]);
    expect(other.candidates).toEqual([]);
    expect(plan(graph, { found: "/missing.exe" }, undefined, undefined, { event: "installStart" }).candidates).toEqual([]);
    expect(plan(graph).processes).toHaveLength(1);
    expect(plan(graph).candidates).toEqual([]);
  });

  it.each(["hsr", "genshin", "zzz"] as const)("routes %s through HoYoPlay or directly", game => {
    const graph = hoyoGraph();
    expect(graph.edges.every(e => compatible(graph, e))).toBe(true);
    const flat = flatten(graph);
    expect(flat.edges.every(e => compatible(flat, e))).toBe(true);
    const via = plan(graph, { run: "hoyo:" + game });
    expect(via.errors).toEqual([]);
    expect(via.processes).toHaveLength(2);
    expect(via.processes[0].env.WINEPREFIX).toBe(bottleRoot + "hoyo-main/hoyo-prefix");
    expect(via.processes[1]).toEqual(plan(launchGraph(game)).processes[0]);
    expect(via.processes[1].env.WINEPREFIX).toBe(bottleRoot + "hoyo-main/" + game + "-prefix");
    expect(plan(graph, { run: "" }).processes).toHaveLength(1);
    expect(plan(graph, { run: "unmatched" }).processes).toHaveLength(1);
    expect(plan(graph, {}, "other").processes).toHaveLength(0);
  });

  it("dispatches by user-defined event name and guards against recursive dispatch", () => {
    const graph = hoyoGraph();
    const receiver = graph.nodes.find(n => n.id === "receive")!;
    receiver.data.value = "any.other.name";
    expect(plan(graph).processes).toHaveLength(1);
    graph.nodes.find(n => n.id === "send")!.data.value = receiver.data.value;
    const result = plan(graph, { run: "hoyo:zzz" }, undefined, undefined, { bottleId: "custom-wine" });
    expect(result.processes.map(p => p.command)).toEqual([customWine, customWine]);
    expect(result.steps.find(s => s.node.id === "receive")!.outputs.payload).toBe("hoyo:zzz");
    const again = makeNode("emit", "again", { x: 0, y: 0 });
    again.data.value = receiver.data.value;
    graph.nodes.push(again);
    graph.edges.push(connect(receiver.id, again.id, "exec"));
    expect(plan(graph).errors.join()).toContain("반복 전달");
  });

  it("reads new fields from arbitrary metadata, falls back on missing keys, and handles missing manifests", () => {
    const graph = logicGraph();
    const wine = graph.nodes.find(n => n.id === "wine")!;
    const query = graph.nodes.find(n => n.id === "families")!;
    wine.data.metadata = JSON.stringify({ schemaVersion: 17, features: [{ channels: ["socket", "pipe"] }] });
    query.data.value = "features.0.channels";
    expect(plan(graph).results.get("choose")).toBe('["socket","pipe"]');
    query.data.value = "removed";
    query.data.fallback = "legacy";
    expect(plan(graph).results.get("choose")).toBe("legacy");
    wine.data.metadata = "";
    expect(plan(graph).results.get("choose")).toBe("custom, portable");
    wine.data.metadata = "{";
    expect(plan(graph).errors.join()).toContain("JSON");
  });

  it("filters insertion candidates by event, data type, and recipe type", () => {
    const app = launchGraph("steam");
    const list = suggestions(app, { id: "event", handle: "out", direction: "source" }).map(s => s.kind);
    expect(list).toContain("branch");
    expect(list).toContain("launch");
    expect(list).not.toContain("register");
    expect(list).not.toContain("create");
    const bottle = bottleGraph();
    const producers = suggestions(bottle, { id: "create", handle: "path", direction: "target" });
    expect(producers.find(s => s.kind === "variable")?.data?.inputType).toBe("path");
    expect(producers.map(s => s.kind)).not.toContain("constant");
    expect(suggestions(bottle).map(s => s.kind)).not.toContain("launch");
  });
});
