import {
  collapse, compatible, connect, example, expand, flatten, makeNode, ports, serialize, syncEnums,
} from "../../../src/Renderer/Stories/Recipe/graph";
import {
  bottleGraph, builtinTemplates, graphicsGraph, hoyoGraph, launchGraph,
} from "../../../src/Renderer/Stories/Recipe/launchExamples";
import { matchesNode, suggestions, templateCopy } from "../../../src/Renderer/Stories/Recipe/nodeMenu";
import { plan } from "../../../src/Renderer/Stories/Recipe/preview";
import { framesFor, traceRows } from "../../../src/Renderer/Stories/Recipe/stepping";

describe("Storybook custom interfaces and template copies", () => {
  it("only exposes crossing links, shares repeated inputs and keeps IDs stable across renames", () => {
    const graph = launchGraph("steam");
    const group = graph.nodes.find(n => n.id === "environment")!;
    const { inputs, outputs } = ports(group.data);
    expect(inputs.map(p => p.label)).toEqual(["Bottle ID"]);
    expect(outputs.map(p => p.type)).toEqual(["runtime"]);
    inputs[0].label = "대상";
    outputs[0].label = "결과";
    expect(graph.edges.every(e => compatible(graph, e))).toBe(true);
    expect(plan(expand(graph, group)).processes).toEqual(plan(graph).processes);
    expect(flatten(graph).edges.filter(e => e.source === "bottle")).toHaveLength(3);
    expect(suggestions(graph).some(item => ["customInput", "customOutput"].includes(item.kind))).toBe(false);
  });

  it("preserves a direct input-to-output link and resolves wire, instance, then default", () => {
    const graph = collapse(example, new Set(["exe"]), "group", "Executable");
    const group = graph.nodes.find(n => n.id === "group")!;
    const inner = group.data.graph!;
    const input = inner.nodes.find(n => n.id === "@in")!;
    input.data.pins = [{ id: "key", label: "파일", type: "text", defaultValue: "a.exe",
      enumeration: { name: "Game", values: "a.exe\nb.exe\nc.exe" } }];
    inner.edges = [connect("@in", "@out", "exe:out", "key")];
    expect(plan(graph).steps.at(-1)?.inputs.executable).toBe("a.exe");
    group.data.args = { key: "b.exe" };
    expect(plan(graph).steps.at(-1)?.inputs.executable).toBe("b.exe");
    const wire = makeNode("constant", "wire", { x: 0, y: 0 });
    wire.data.value = "c.exe";
    graph.nodes.push(wire);
    graph.edges.push(connect("wire", "group", "key"));
    expect(plan(graph).steps.at(-1)?.inputs.executable).toBe("c.exe");
    wire.data.value = "bad.exe";
    expect(plan(graph).errors.join()).toContain("목록");
    graph.edges.pop();
    group.data.args.key = "";
    expect(plan(graph).errors.join()).toContain("파일 입력");
  });

  it("shows a literal on its own input frame and traces it through the command", () => {
    const graph = launchGraph("eternalReturn");
    const { steps } = plan(graph);
    const frames = steps.map(step => framesFor(graph, step.node.id, "root"));
    expect(traceRows(frames, { index: 0, level: 0 }, true).map(r => r.name)).toContain("Steam AppID");
    expect(flatten(graph).edges.find(e => e.target === "route_build" && e.targetHandle === "exe")?.data?.trace)
      .toEqual(expect.arrayContaining(["route_build-exe", "route-exe"]));
  });

  it("keeps template copies independent and searches names, tags and typed ports together", () => {
    const templates = builtinTemplates("app");
    const original = templates.find(n => matchesNode("#steam 이리 in:text out:command", n.data))!;
    const variant = templateCopy(original, "variant", "My game");
    const pin = ports(variant.data).inputs.find(p => p.id === "appId")!;
    pin.defaultValue = "123";
    expect(ports(original.data).inputs.find(p => p.id === "appId")?.defaultValue).toBe("1049590");
    expect(matchesNode("game out:graphics", variant.data)).toBe(false);
    expect(builtinTemplates("bottle").map(n => n.data.name)).toEqual(["DXVK + MoltenVK"]);
    const graph = launchGraph("steam");
    const menu = suggestions(graph, { id: "run", handle: "executable", direction: "target" }, templates);
    expect(menu.some(s => s.template === original)).toBe(true);
    expect(menu.some(s => s.template?.id === "builtin/graphics")).toBe(false);
  });

  it("synchronizes named options in the current graph without mutating history", () => {
    const graph = hoyoGraph();
    const next = { ...graph, nodes: graph.nodes.map(n => n.id === "route" ? {
      ...n, data: { ...n.data, enumeration: { name: "HoYoGame", values: "hoyo:zzz" } },
    } : n) };
    syncEnums(graph, next, "route");
    expect(plan(next).processes[1].args.join()).toContain("Zenless");
    expect(plan(graph).processes[1].args.join()).toContain("StarRail");
  });
});

describe("Graphics packages in the offline preview", () => {
  it("routes a simulated download to a graphics package without changing the bottle", () => {
    const graph = graphicsGraph();
    const result = plan(graph);
    expect(result.errors).toEqual([]);
    expect(result.processes[0].graphics).toMatchObject({
      backend: "DXVK", package: "~/Downloads/dxvk.zip", target: "Vulkan", vulkan: { name: "MoltenVK" },
    });
    expect(result.processes[0].env).not.toHaveProperty("DXMT_CONFIG");
    expect(result.steps.find(s => s.node.data.kind === "curl")?.detail).toContain("stable/dxvk.zip");
    expect(serialize(graph, "Demo")).toContain("DXVKRelease");
    const group = graph.nodes.find(n => n.id === "package")!;
    const inner = group.data.graph!;
    inner.edges = inner.edges.filter(e => e.targetHandle !== "vulkan");
    expect(plan(graph).errors.join()).toContain("Vulkan 구현");
    const backend = inner.nodes.find(n => n.id === "backend")!;
    backend.data.value = "custom";
    backend.data.layerName = "My Metal";
    backend.data.layerVersion = "2";
    expect(plan(graph).processes[0].graphics).toMatchObject({ backend: "My Metal", target: "Metal", version: "2" });
    inner.edges = inner.edges.filter(e => e.targetHandle !== "url");
    inner.nodes.find(n => n.id === "download")!.data.value = "file:///tmp/local";
    expect(plan(graph).errors.join()).toContain("HTTPS");
    expect(plan(graph).processes).toHaveLength(0);
  });

  it("supports a custom graphics stack in a new bottle draft", () => {
    const graph = bottleGraph();
    const template = builtinTemplates("bottle")[0];
    graph.nodes.push(template);
    graph.edges = graph.edges.filter(e => e.targetHandle !== "graphics");
    graph.edges.push(connect(template.id, "create", "graphics", "graphics"));
    expect(plan(graph).drafts[0].configuration?.vulkan?.name).toBe("MoltenVK");
  });
});
