import { customGraph, collapse, connect, expand, makeNode, type Graph, type Kind, type RecipeNode } from "./graph";
import { bottleRoot, builtinWine, customWine } from "./bottles";

// Fictional installation paths. These fixtures have no dependency on Main, IPC or the host filesystem.
const steamExe = "C:\\Program Files (x86)\\Steam\\steam.exe";
const games = "/Users/demo/Games/";
export const presets = {
  steam: { prefix: "steam-prefix", label: "Steam" },
  hoyoplay: { prefix: "hoyo-prefix", label: "HoYoPlay" },
  genshin: { prefix: "genshin-prefix", label: "원신" },
  hsr: { prefix: "hsr-prefix", label: "붕괴: 스타레일" },
  zzz: { prefix: "zzz-prefix", label: "젠레스 존 제로" },
};
export type Preset = keyof typeof presets;
export type Route = "steam" | "hoyoplay" | "stub" | "jadeite";
type Fixture = { label: string; app: string; preset: Preset; route: Route; exe: string; gameId?: string };

export const launches = {
  steam: { label: "Steam", app: "steam", preset: "steam", route: "steam", exe: steamExe },
  eternalReturn: {
    label: "이터널 리턴", app: "steam:1049590", preset: "steam", route: "steam",
    exe: steamExe, gameId: "1049590",
  },
  hoyoplay: {
    label: "HoYoPlay", app: "hoyoplay", preset: "hoyoplay", route: "hoyoplay",
    exe: "C:\\Program Files\\HoYoPlay\\launcher.exe",
  },
  genshin: {
    label: "원신", app: "hoyo:genshin", preset: "genshin", route: "stub",
    exe: games + "Genshin Impact Game/GenshinImpact.exe",
  },
  hsr: {
    label: "붕괴: 스타레일", app: "hoyo:hsr", preset: "hsr", route: "jadeite",
    exe: games + "Star Rail/Games/StarRail.exe",
  },
  zzz: {
    label: "젠레스 존 제로", app: "hoyo:zzz", preset: "zzz", route: "stub",
    exe: games + "ZenlessZoneZero Game/ZenlessZoneZero.exe",
  },
} satisfies Record<string, Fixture>;
export type LaunchExample = keyof typeof launches;

function node(kind: Kind, id: string, x: number, y: number, name: string, value?: string) {
  const n = makeNode(kind, id, { x, y }, name);
  if (value !== undefined) n.data.value = value;
  return n;
}

function commandTemplate(route: Route, name: string, gameId?: string) {
  const group = node("custom", "route", 315, 486, name);
  const stub = route === "stub" || route === "jadeite";
  const graph = customGraph("app", stub ? 315 : 0);
  group.data.graph = graph;
  const [input, output] = graph.nodes;
  input.data.pins = [{ id: "exe", type: "text", label: "실행 파일", accepts: "path" }];
  output.data.pins = [{ id: "out", type: "command", label: "명령" }];
  const command = node("command", "build", stub ? 315 : 0, 0, "명령 구성");
  graph.nodes.push(command);
  graph.edges.push(connect("build", "@out", "out"));
  if (stub) {
    graph.nodes.push(node("constant", "stub", 0, -190, "Steam stub", "C:\\windows\\system32\\steam.exe"),
      node("windows", "game", 0, 210, "게임 경로"));
    graph.edges.push(connect("stub", "build", "exe"), connect("@in", "game", "exe", "exe"));
    if (route === "jadeite") {
      input.data.pins.push({ id: "loader", type: "text", label: "Jadeite", accepts: "path" });
      graph.nodes.push(node("windows", "loader", 0, 0, "Jadeite 경로"));
      graph.edges.push(connect("@in", "loader", "exe", "loader"), connect("loader", "build", "first"),
        connect("loader", "build", "working"), connect("game", "build", "second"));
      command.data.value = "{{A}}\n{{B}}\n--\n-disable-gpu-skinning";
    } else {
      graph.edges.push(connect("game", "build", "first"), connect("game", "build", "working"));
      command.data.value = "{{A}}";
    }
  } else {
    graph.edges.push(connect("@in", "build", "exe", "exe"));
    if (gameId) {
      input.data.pins.push({ id: "appId", type: "text", label: "Steam AppID", digitsOnly: true, defaultValue: gameId, description: "실행할 게임의 숫자 ID" });
      graph.edges.push(connect("@in", "build", "first", "appId"));
      command.data.value = "-applaunch\n{{A}}";
    } else if (route === "hoyoplay") command.data.value = "--in-process-gpu";
  }
  return group;
}

function wineSettings(preset: Preset) {
  const game = preset !== "steam" && preset !== "hoyoplay";
  const settings = {
    cache: preset === "steam" ? "prefix" : "parent",
    metadata: preset === "steam" ? { WINE_STEAMWEBHELPER_ARGS: " --no-sandbox --in-process-gpu --disable-gpu" } : {},
    groups: preset === "steam" ? {} : {
      "hoyo-network": {
        WINE_ENABLE_TIMEOUT_FIX: preset === "genshin" ? "0" : "1",
        ...(game && { WINE_ENABLE_DISCONNECT: preset === "hsr" ? "1" : "0" }),
        ...(preset === "hsr" && { WINE_HOYO_DISCONNECT_SECONDS: "15" }),
      },
      "hoyo-routing": {
        ...(preset === "genshin" && { WINEESYNC: "1", WINE_HOYO_GENSHIN_ARGS_DISABLE: "1" }),
        ...(preset === "zzz" && { WINE_HOYO_GAME: "zzz", WINE_HOYO_STEAM_APPID_ZZZ: "4162040" }),
      },
    },
    graphics: game ? { DXMT: { DXMT_CONFIG: "d3d11.preferredMaxFrameRate=60;" } } : {},
  };
  return JSON.stringify(settings, null, 2);
}

export function launchGraph(key: LaunchExample): Graph {
  const { label, app, preset, route, exe, gameId }: Fixture = launches[key];
  const folder = presets[preset].prefix;
  const routeName = {
    steam: gameId ? "Steam 게임 실행" : "Steam 클라이언트",
    hoyoplay: "HoYoPlay 명령", stub: "Steam stub", jadeite: "Stub + Jadeite",
  }[route];
  const graph: Graph = {
    recipeType: "app",
    nodes: [
      node("appStart", "event", 315, -185, "앱 시작"),
      node("condition", "when", 315, 0, "대상 앱", app),
      node("bottle", "bottle", 0, 192, "Bottle 정보"),
      node("prefix", "prefix", 315, 192, "Prefix", folder),
      node("wine", "wine", 315, 388, "Wine"),
      node("graphics", "graphics", 315, 649, "Graphics"),
      node("runtime", "bind", 645, 342, presets[preset].label, wineSettings(preset)),
      node("constant", "exe", 0, 486, exe.split(/[\\/]/).at(-1)!, exe),
      commandTemplate(route, routeName, gameId),
      node("launch", "run", 640, 100, label + " 실행"),
    ],
    edges: [
      connect("event", "run", "exec"),
      connect("bottle", "prefix", "bottle"), connect("prefix", "bind", "prefix"),
      connect("bottle", "wine", "bottle"), connect("bottle", "graphics", "bottle"),
      connect("wine", "bind", "wine"), connect("graphics", "bind", "graphics"),
      connect("when", "run", "when"), connect("bind", "run", "prefix"),
      connect("exe", "route", "exe"), connect("route", "run", "executable"),
    ],
  };
  graph.nodes.find(n => n.id === "bottle")!.data.bottleId = preset === "steam" ? "steam-main" : "hoyo-main";
  if (route === "jadeite") {
    graph.nodes.push(node("constant", "loader", 0, 677, "Jadeite v5.0.1",
      "/Users/demo/Library/Application Support/BDIH Launcher/dependencies/jadeite/v5.0.1/jadeite.exe"));
    graph.edges.push(connect("loader", "route", "loader"));
  }
  const grouped = collapse(graph, new Set(["prefix", "wine", "graphics", "bind"]), "environment", folder);
  // Keep the environment first among reusable nodes.
  grouped.nodes.unshift(grouped.nodes.pop()!);
  return grouped;
}

export function customWineGraph(): Graph {
  const graph = launchGraph("genshin");
  const open = expand(graph, graph.nodes.find(n => n.id === "environment")!);
  const positions: Record<string, [number, number]> = {
    event: [620, -190], bottle: [0, 210], when: [620, 0], run: [930, 150], exe: [310, 678], route: [620, 678],
    environment_prefix: [310, 0], environment_wine: [310, 193], environment_graphics: [310, 475],
    environment_bind: [620, 253],
  };
  for (const n of open.nodes) {
    const [x, y] = positions[n.id];
    n.position = { x, y };
    if (n.data.kind === "bottle") n.data.bottleId = "custom-wine";
  }
  return open;
}

export function logicGraph(): Graph {
  return {
    recipeType: "app",
    nodes: [
      node("appStart", "event", 600, -163, "앱 시작"),
      node("branch", "branch", 900, -105, "Branch"),
      node("condition", "steam", 0, -75, "Steam", "steam"),
      node("condition", "er", 0, 110, "이터널 리턴", "steam:1049590"),
      node("or", "supported", 300, -75, "Or"),
      node("variable", "enabled", 300, 144, "레시피 사용", "true"),
      node("and", "enabledApp", 600, 48, "And"),
      node("bottle", "bottle", 600, 307, "Bottle 정보"),
      node("prefix", "prefix", 900, 215, "Steam Prefix", "steam-prefix"),
      node("constant", "exe", 900, 403, "실행 파일", steamExe),
      node("wine", "wine", 0, 316, "Wine", "custom"),
      node("manifest", "families", 300, 672, "Wine 계열", "wineFamilies"),
      node("variable", "fallback", 300, 862, "사용자 목록", "custom, portable"),
      node("if", "choose", 600, 521, "If"),
      node("for", "each", 900, 618, "For", 'echo "{{index}} · {{item}}"'),
      node("launch", "run", 1200, 308, "Steam 실행"),
    ],
    edges: [
      connect("steam", "supported", "a"), connect("er", "supported", "b"),
      connect("supported", "enabledApp", "a"), connect("enabled", "enabledApp", "b"),
      connect("event", "branch", "exec"), connect("enabledApp", "branch", "when"),
      connect("branch", "run", "exec"), connect("bottle", "prefix", "bottle"),
      connect("prefix", "run", "prefix"), connect("exe", "run", "executable"),
      connect("wine", "families", "wine"), connect("wine", "choose", "when", "metadata"),
      connect("families", "choose", "then"), connect("fallback", "choose", "else"),
      connect("choose", "each", "items"), connect("each", "run", "before", "script"),
    ],
  };
}

export function bottleGraph(): Graph {
  const name = node("variable", "name", 0, 0, "Bottle 이름", "My Games");
  const path = node("variable", "path", 0, 170, "저장 경로", bottleRoot + "my-games");
  path.data.inputType = "path";
  path.data.pathRule = "create";
  const wine = node("variable", "wine", 310, 338, "Wine", builtinWine);
  wine.data.inputType = "select";
  wine.data.options = [builtinWine, customWine].join("\n");
  const graphics = node("variable", "graphics", 310, 520, "Graphics", "DXMT");
  graphics.data.inputType = "select";
  graphics.data.options = "DXMT\nD3DMetal";
  return {
    recipeType: "bottle",
    nodes: [node("bottleStart", "event", 310, -120, "Bottle 생성 요청"), name, path, wine, graphics,
      node("create", "create", 625, 87, "Bottle 생성")],
    edges: [connect("event", "create", "exec"), ...[name, path, wine, graphics].map(n => connect(n.id, "create", n.id))],
  };
}

export function discoveryGraph(): Graph {
  const graph = launchGraph("genshin");
  const path = graph.nodes.find(n => n.id === "exe")!;
  path.data = { ...path.data, kind: "variable", name: "설치된 게임 경로", inputType: "path", pathRule: "file" };
  const candidate = node("detect", "candidate", 315, 714, "원신 등록 후보");
  candidate.data.executableName = "GenshinImpact.exe";
  graph.nodes.push(node("installStart", "installedEvent", 0, 714, "설치 감지"), candidate);
  graph.edges.push(connect("installedEvent", "candidate", "exec"), connect("bottle", "candidate", "bottle"),
    connect("exe", "candidate", "path"));
  return graph;
}

const gameKeys = ["hsr", "genshin", "zzz"] as const;

export function hoyoGraph(): Graph {
  const source = launchGraph("hoyoplay");
  const start = source.nodes.find(n => n.id === "event")!;
  start.position = { x: 0, y: 0 };
  start.data.value = launches.hoyoplay.app;
  const run = source.nodes.find(n => n.id === "run")!;
  run.position = { x: 310, y: 0 };
  run.data.resultOptions = gameKeys.map(k => launches[k].app).join("\n");
  source.nodes.find(n => n.id === "bottle")!.data.sharedBottle = true;
  const graph = collapse(source, new Set(["bottle", "when", "environment", "exe", "route"]), "setup", "hoyo-prefix");
  const setup = graph.nodes.find(n => n.id === "setup")!;
  setup.position = { x: 0, y: 185 };
  const topic = "launcher.result";
  graph.nodes.push(node("emit", "send", 620, 60, "이벤트 보내기", topic));
  const receive = node("receive", "receive", 0, 550, "이벤트 받기", topic);
  receive.data.asApp = true;
  const route = node("switch", "route", 310, 550, "실행 결과 분기", run.data.resultOptions);
  graph.nodes.push(receive, route);
  for (const n of [run, receive, route, graph.nodes.find(n => n.id === "send")!]) {
    n.data.enumeration = { name: "HoYoGame", values: run.data.resultOptions };
  }
  graph.edges.push(connect("run", "send", "exec"), connect("run", "send", "payload", "result"),
    connect("receive", "route", "exec"), connect("receive", "route", "key", "payload"));
  gameKeys.forEach((key, i) => {
    const game = launchGraph(key);
    game.nodes.find(n => n.id === "bottle")!.data.sharedBottle = true;
    const members = new Set(game.nodes.filter(n => n.id !== "event").map(n => n.id));
    const grouped = collapse(game, members, key, launches[key].label);
    const group = grouped.nodes.find(n => n.id === key)!;
    group.position = { x: 620, y: 502 + 185 * i };
    group.selected = false;
    graph.nodes.push(group);
    graph.edges.push(connect("route", key, "run:exec", "case-" + encodeURIComponent(launches[key].app)));
  });
  for (const n of graph.nodes) {
    n.data.block = n.id === "receive" || n.id === "route"
      ? { id: "dispatch", title: "이벤트 처리", color: "#f3ac78" }
      : gameKeys.some(key => key === n.id)
      ? { id: "games", title: "게임별 실행", color: "#c49bff" }
      : { id: "launcher", title: "런처 준비 및 실행", color: "#75b9ff" };
  }
  return graph;
}

function graphicsTemplate(recipeType: Graph["recipeType"]) {
  const template = node("custom", "package", 310, 474, "DXVK + MoltenVK");
  const graph = customGraph(recipeType, 320);
  template.data.graph = graph;
  const [input, output] = graph.nodes;
  const urls = ["stable", "preview"].map(v => "https://example.invalid/" + v + "/dxvk.zip");
  input.data.pins = [{
    id: "release", label: "DXVK URL", type: "text", enumeration: { name: "DXVKRelease", values: urls.join("\n") },
    defaultValue: urls[0], description: "다운로드를 시뮬레이션할 예제 URL",
  }];
  output.data.pins = [{ id: "graphics", label: "Graphics", type: "graphics" }];
  const download = node("curl", "download", 0, 0, "DXVK 다운로드");
  download.data.destination = "~/Downloads/dxvk.zip";
  graph.nodes.push(download, node("vulkan", "provider", 0, 205, "Vulkan 구현", "MoltenVK"),
    node("graphics", "backend", 320, 35, "Graphics", "DXVK"));
  graph.edges.push(connect("@in", "download", "url", "release"), connect("download", "backend", "package"),
    connect("provider", "backend", "vulkan"), connect("backend", "@out", "graphics"));
  return template;
}

export function graphicsGraph() {
  const graph = customWineGraph();
  graph.nodes = graph.nodes.filter(n => n.id !== "environment_graphics");
  graph.edges = graph.edges.filter(e => e.target !== "environment_graphics" && e.source !== "environment_graphics");
  graph.nodes.push(graphicsTemplate("app"));
  graph.edges.push(connect("package", "environment_bind", "graphics", "graphics"));
  return graph;
}

export function builtinTemplates(type: Graph["recipeType"]) {
  const templates: RecipeNode[] = [];
  function add(n: RecipeNode, id: string, name: string, description: string, tags: string) {
    templates.push({ ...n, id: "builtin/" + id, selected: false,
      data: { ...n.data, block: undefined, name, description, tags, origin: name } });
  }
  add(graphicsTemplate(type), "graphics", "DXVK + MoltenVK", "다운로드와 그래픽 구성", "graphics vulkan metal curl 다운로드");
  if (type === "bottle") return templates;
  for (const key of ["steam", "eternalReturn", "hoyoplay", "genshin", "hsr"] as const) {
    const command = launchGraph(key).nodes.find(n => n.id === "route")!;
    add(command, "command/" + key, command.data.name, "실행 파일 → 명령", key + " " + launches[key].label +
      (key === "eternalReturn" ? " 이리 steam appid" : key === "genshin" ? " zzz 젠레스" : ""));
  }
  for (const group of hoyoGraph().nodes.filter(n => gameKeys.some(k => k === n.id))) {
    add(group, group.id, group.data.name, "게임별 Prefix와 실행", "hoyo hoyoplay " + group.id);
  }
  return templates;
}
