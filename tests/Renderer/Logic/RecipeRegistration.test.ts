import { pack, unpack } from "../../../src/Renderer/Stories/Recipe/bundle";
import { compatible, connect, makeNode } from "../../../src/Renderer/Stories/Recipe/graph";
import { registrationGraph, launchGraph, scriptGraph } from "../../../src/Renderer/Stories/Recipe/launchExamples";
import { defaultApp, plan } from "../../../src/Renderer/Stories/Recipe/preview";

describe("Storybook app registration", () => {
  it("passes registration data to an independent launch request through a portable recipe", () => {
    const { graph } = unpack(JSON.stringify(pack(registrationGraph(), "local")));
    expect(defaultApp(graph)).toBe("");
    expect(graph.edges.every(edge => compatible(graph, edge))).toBe(true);
    const scan = plan(graph, { key: "example", name: "Test" }, undefined, undefined, { event: "installStart" });
    expect(scan.errors).toEqual([]);
    const [app] = scan.candidates;
    expect(app).toMatchObject({ key: "example", name: "Test", recipe: "local.run", metadata: { channel: "stable" } });
    expect(scan.results.has("run")).toBe(false);
    expect(plan(graph, {}, app.id).skipped).toBe(1);
    const launch = plan(graph, {}, app.id, undefined, { apps: [app] });
    expect(launch.errors).toEqual([]);
    expect(launch.steps.at(-1)?.inputs.executable).toBe(app.path);
    expect(launch.results.get("match")).toBe("true");
    expect(launch.results.has("register")).toBe(false);
    expect(launch.candidates).toEqual([]);
  });

  it("updates by Bottle and unique key and checks changed metadata", () => {
    const graph = registrationGraph();
    const [first] = plan(graph, {}, "", undefined, { event: "installStart" }).candidates;
    const scenario = { event: "installStart" as const, apps: [first] };
    const [update] = plan(graph, { fields: '{"channel":"beta"}', name: "Renamed" }, "", undefined, scenario).candidates;
    expect(update.id).toBe(first.id);
    expect(update.name).toBe("Renamed");
    const result = plan(graph, {}, update.id, undefined, { apps: [update] });
    expect(result.skipped).toBe(1);
    expect(result.results.has("exe")).toBe(false);
    const [other] = plan(graph, { bottle: "hoyo-main" }, "", undefined, scenario).candidates;
    expect(other.id).not.toBe(first.id);
    expect(plan(graph, { key: " " }, "", undefined, scenario).errors.join()).toContain("고유 키");
    expect(plan(graph, { fields: "[]" }, "", undefined, scenario).candidates).toEqual([]);
  });

  it("routes by recipe reference and rejects missing or ambiguous bindings", () => {
    const graph = registrationGraph();
    const second = makeNode("appStart", "second", { x: 0, y: 0 });
    second.data.value = "another";
    graph.nodes.push(second, makeNode("emit", "signal", { x: 0, y: 0 }));
    graph.edges.push(connect("second", "signal", "exec"));
    const scan = () => plan(graph, {}, "", undefined, { event: "installStart" });
    const [record] = scan().candidates;
    const other = { ...record, recipe: "another" };
    const result = plan(graph, {}, other.id, undefined, { apps: [other] });
    expect(result.steps.map(s => s.node.id)).toEqual(["second", "signal"]);
    second.data.value = record.recipe;
    expect(scan().errors.join()).toContain("고유한 실행 레시피");
    graph.nodes.find(n => n.id === "register")!.data.value = "missing";
    expect(scan().candidates).toEqual([]);
  });

  it.each([launchGraph("eternalReturn"), scriptGraph()])("resolves Steam arguments from the caller in the same graph", graph => {
    expect(plan(graph).processes[0].args.at(-1)).toBe("1049590");
    expect(plan(graph, {}, "example-2").processes[0].args.at(-1)).toBe("12345");
    expect(plan(graph, {}, "steam:12345").processes).toEqual([]);
    expect(plan(graph, {}, "hoyo:hsr").processes).toEqual([]);
  });
});
