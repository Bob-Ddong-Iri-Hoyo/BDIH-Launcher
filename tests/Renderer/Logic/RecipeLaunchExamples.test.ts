import { compatible, connect, makeNode } from "../../../src/Renderer/Stories/Recipe/graph";
import { customWineGraph, launches, launchGraph, type LaunchExample } from "../../../src/Renderer/Stories/Recipe/launchExamples";
import { customWine, defaultDXMT } from "../../../src/Renderer/Stories/Recipe/bottles";
import { plan } from "../../../src/Renderer/Stories/Recipe/preview";

function preview(key: LaunchExample) {
  const graph = launchGraph(key);
  expect(graph.edges.every(edge => compatible(graph, edge))).toBe(true);
  const result = plan(graph, {}, launches[key].app);
  expect(result.errors).toEqual([]);
  expect(result.processes).toHaveLength(1);
  expect(result.unused).toBe(0);
  expect(plan(graph, {}, "another-app").processes).toHaveLength(0);
  return result.processes[0];
}

describe("launch recipe examples", () => {
  it("inherits the Bottle's Wine and backend, keeping the custom path independent of BDIH metadata", () => {
    const graph = customWineGraph();
    expect(graph.edges.every(e => compatible(graph, e))).toBe(true);
    const result = plan(graph);
    expect(result.errors).toEqual([]);
    const [process] = result.processes;
    expect(process.command).toBe(customWine);
    expect(process.graphics).toEqual({ backend: "D3DMetal" });
    expect(process.env.WINEPREFIX).toContain("/custom-wine/genshin-prefix");
    expect(process.env).not.toHaveProperty("DXMT_CONFIG");
    expect(process.env).not.toHaveProperty("WINE_HOYO_GENSHIN_ARGS_DISABLE");
    const [builtin] = plan(graph, { bottle: "hoyo-main" }).processes;
    expect(builtin.graphics).toEqual({ backend: "DXMT", version: defaultDXMT });
    expect(builtin.command).toContain(defaultDXMT);
    expect(builtin.env.DXMT_CONFIG).toContain("preferredMaxFrameRate");
  });

  it("overrides Wine and Graphics independently, including inside grouped recipes", () => {
    const graph = launchGraph("genshin");
    const inner = graph.nodes.find(n => n.data.graph)!.data.graph!;
    inner.nodes.find(n => n.data.kind === "graphics")!.data.value = "D3DMetal";
    const [builtin] = plan(graph).processes;
    expect(builtin.command).not.toContain("dxmt");
    expect(builtin.env).not.toHaveProperty("DXMT_CONFIG");
    const wine = inner.nodes.find(n => n.data.kind === "wine")!;
    wine.data.value = "custom";
    wine.data.winePath = "/My Wine/bin/wine64";
    expect(plan(graph).processes[0].command).toBe(wine.data.winePath);
    wine.data.winePath = "";
    expect(plan(graph).processes).toHaveLength(0);
  });

  it("can branch between typed graphics outputs based on the Wine metadata flag", () => {
    const graph = customWineGraph();
    const branch = makeNode("if", "backend", { x: 0, y: 0 });
    branch.data.value = "graphics";
    const fallback = makeNode("graphics", "fallback", { x: 0, y: 0 });
    fallback.data.value = "D3DMetal";
    graph.nodes.push(branch, fallback);
    graph.edges = graph.edges.filter(e => e.targetHandle !== "graphics");
    graph.edges.push(connect("environment_wine", "backend", "when", "metadata"),
      connect("environment_graphics", "backend", "then"), connect("fallback", "backend", "else"),
      connect("backend", "environment_bind", "graphics"));
    expect(graph.edges.every(e => compatible(graph, e))).toBe(true);
    expect(plan(graph).processes[0].graphics.backend).toBe("D3DMetal");
    expect(plan(graph, { bottle: "steam-main" }).processes[0].graphics.backend).toBe("DXMT");
    expect(compatible(graph, connect("exe", "backend", "then"))).toBe(false);
  });

  it("uses the same Steam client and prefix for Eternal Return, adding only the game arguments", () => {
    const steam = preview("steam");
    const game = preview("eternalReturn");
    expect(steam.args).toEqual(["C:\\Program Files (x86)\\Steam\\steam.exe"]);
    expect(steam.env.WINEPREFIX).toMatch(/\/steam-prefix$/);
    expect(game).toEqual({ ...steam, args: [...steam.args, "-applaunch", "1049590"] });
    expect(game.command).toContain(game.env.WINEPREFIX + "/.cache/builtin-wine/");
  });

  it("starts HoYoPlay in the launcher prefix without a game stub", () => {
    const launcher = preview("hoyoplay");
    expect(launcher.env.WINEPREFIX).toMatch(/\/hoyo-prefix$/);
    expect(launcher.args).toEqual(["C:\\Program Files\\HoYoPlay\\launcher.exe", "--in-process-gpu"]);
  });

  it("separates Genshin and ZZZ prefixes and timeout settings while using a common stub", () => {
    const genshin = preview("genshin");
    const zzz = preview("zzz");
    expect(genshin.args).toEqual(["C:\\windows\\system32\\steam.exe", expect.stringMatching(/GenshinImpact\.exe$/)]);
    expect(zzz.args).toEqual([genshin.args[0], expect.stringMatching(/ZenlessZoneZero\.exe$/)]);
    expect(genshin.env).toMatchObject({ WINEPREFIX: expect.stringMatching(/\/genshin-prefix$/), WINE_ENABLE_TIMEOUT_FIX: "0" });
    expect(zzz.env).toMatchObject({ WINEPREFIX: expect.stringMatching(/\/zzz-prefix$/), WINE_ENABLE_TIMEOUT_FIX: "1" });
    expect(genshin.cwd).toBe("/Users/demo/Games/Genshin Impact Game");
  });

  it("requires the Jadeite input and keeps the game argument separator for Star Rail", () => {
    const hsr = preview("hsr");
    expect(hsr.args).toEqual([
      "C:\\windows\\system32\\steam.exe", expect.stringMatching(/jadeite\.exe$/),
      expect.stringMatching(/StarRail\.exe$/), "--", "-disable-gpu-skinning",
    ]);
    expect(hsr.env.WINEPREFIX).toMatch(/\/hsr-prefix$/);
    expect(hsr.cwd).toMatch(/\/jadeite\/v5\.0\.1$/);
    const graph = launchGraph("hsr");
    graph.edges = graph.edges.filter(e => e.targetHandle !== "loader");
    expect(plan(graph).errors.join()).toContain("Jadeite");
    expect(plan(graph).processes).toHaveLength(0);
  });

  it("builds the plan from edits to both the inner graph and its outer inputs", () => {
    const graph = launchGraph("eternalReturn");
    const inner = graph.nodes.find(n => n.id === "environment")!.data.graph!;
    const graphics = inner.nodes.find(n => n.id === "graphics")!;
    graphics.data.value = "DXMT";
    graphics.data.dxmtVersion = "alternate-dxmt";
    graph.nodes.find(n => n.id === "route")!.data.args = { appId: "12345" };
    expect(plan(graph).processes[0].args.at(-1)).toBe("1049590");
    graph.edges = graph.edges.filter(e => e.targetHandle !== "appId");
    const [process] = plan(graph, { bottle: "second" }).processes;
    expect(process.command).toContain("/second/steam-prefix/");
    expect(process.command).toContain("alternate-dxmt");
    expect(process.args.at(-1)).toBe("12345");
  });
});
