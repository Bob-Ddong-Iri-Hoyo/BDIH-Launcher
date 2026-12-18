import { parseScript, sampleSource } from "./script";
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

export const recipeIds: Record<LaunchExample, string> = {
  steam: "steam.client", eternalReturn: "steam.game", hoyoplay: "hoyo.launcher",
  genshin: "hoyo.genshin", hsr: "hoyo.starrail", zzz: "hoyo.zenless",
};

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

function comparison(id: string, x: number, y: number, label: string, operand: string) {
  const n = node("compare", id, x, y, label);
  n.data.operand = operand;
  return n;
}

export function launchGraph(key: LaunchExample, readMetadata = true): Graph {
  const { label, app, preset, route, gameId }: Fixture = launches[key];
  const folder = presets[preset].prefix;
  const routeName = {
    steam: gameId ? "Steam 게임 실행" : "Steam 클라이언트",
    hoyoplay: "HoYoPlay 명령", stub: "Steam stub", jadeite: "Stub + Jadeite",
  }[route];
  const graph: Graph = {
    recipeType: "app",
    nodes: [
      node("appStart", "event", 315, 0, "앱 시작", recipeIds[key]),
      node("bottle", "bottle", 0, 192, "Bottle 정보"),
      node("prefix", "prefix", 315, 192, "Prefix", folder),
      node("wine", "wine", 315, 388, "Wine"),
      node("graphics", "graphics", 315, 649, "Graphics"),
      node("runtime", "bind", 645, 342, presets[preset].label, wineSettings(preset)),
      node("appInfo", "exe", 0, 430, "앱 정보", "path"),
      commandTemplate(route, routeName, gameId),
      node("launch", "run", 640, 100, label + " 실행"),
    ],
    edges: [
      connect("event", "run", "exec"),
      connect("bottle", "prefix", "bottle"), connect("prefix", "bind", "prefix"),
      connect("bottle", "wine", "bottle"), connect("bottle", "graphics", "bottle"),
      connect("wine", "bind", "wine"), connect("graphics", "bind", "graphics"),
      connect("bind", "run", "prefix"),
      connect("exe", "route", "exe"), connect("route", "run", "executable"),
    ],
  };
  graph.previewApp = app;
  if (gameId && readMetadata) {
    graph.nodes.push(node("appInfo", "meta", -310, 665, "앱 정보", "metadata"),
      node("getField", "appId", 0, 665, "Steam AppID", "steamAppId"));
    graph.edges.push(connect("meta", "appId", "data"), connect("appId", "route", "appId"));
  }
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

function steamFields() {
  const script = parseScript(sampleSource);
  const reader = node("typescript", "reader", 0, 525, script.name);
  reader.data.script = script;
  return reader;
}

export function scriptGraph(): Graph {
  const graph = launchGraph("eternalReturn", false);
  const positions: Record<string, [number, number]> = {
    bottle: [0, 80], environment: [315, 80], event: [630, 5],
    exe: [315, 300], route: [630, 350], run: [950, 110],
  };
  for (const n of graph.nodes) {
    const [x, y] = positions[n.id];
    n.position = { x, y };
  }
  const reader = steamFields();
  const field = node("getField", "filePath", -315, 300, "매니페스트 경로", "manifest");
  field.data.inputType = "path";
  graph.nodes.push(node("appInfo", "meta", -315, 80, "앱 정보", "metadata"), field,
    node("file", "manifest", -315, 525, "설치 정보"), reader,
    node("stringOp", "normalize", 315, 525, "AppID 정리"));
  graph.edges.push(connect("meta", "filePath", "data"), connect("filePath", "manifest", "path"),
    connect("manifest", "reader", "content", "content"), connect("reader", "normalize", "text", "appId"),
    connect("normalize", "route", "appId"));
  return graph;
}

export function customWineGraph(): Graph {
  const graph = launchGraph("genshin");
  const open = expand(graph, graph.nodes.find(n => n.id === "environment")!);
  const positions: Record<string, [number, number]> = {
    event: [620, 0], bottle: [0, 210], run: [930, 150], exe: [310, 678], route: [620, 678],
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
  const start = node("appStart", "event", 600, -163, "앱 시작");
  return {
    previewApp: "steam",
    recipeType: "app",
    nodes: [
      start,
      node("branch", "branch", 900, -105, "Branch"),
      node("appInfo", "info", -310, 25, "앱 정보", "recipe"),
      comparison("steam", 0, -110, "Steam 클라이언트", recipeIds.steam),
      comparison("er", 0, 110, "Steam 게임", recipeIds.eternalReturn),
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
      connect("info", "steam", "left"), connect("info", "er", "left"),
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
  const owner = node("bottle", "owner", 0, 1120, "등록할 Bottle");
  owner.data.bottleId = "hoyo-main";
  graph.nodes.push(owner);
  const path = node("variable", "found", -310, 734, "설치된 게임 경로", launches.genshin.exe);
  path.data.inputType = "path";
  const candidate = node("register", "candidate", 640, 700, "원신 등록", recipeIds.genshin);
  graph.nodes.push(node("installStart", "installedEvent", 0, 675, "탐색 요청"), candidate, path,
    node("stringOp", "filename", 0, 910, "파일 이름", "filename"),
    comparison("matches", 315, 920, "실행 파일 확인", "GenshinImpact.exe"),
    node("branch", "branch", 315, 675, "일치할 때 등록"),
    node("constant", "gameName", 315, 1140, "게임 이름", "원신"));
  graph.edges.push(connect("installedEvent", "branch", "exec"), connect("found", "filename", "text"),
    connect("filename", "matches", "left"), connect("matches", "branch", "when"),
    connect("branch", "candidate", "exec"), connect("owner", "candidate", "bottle"),
    connect("found", "candidate", "path"), connect("gameName", "candidate", "name"));
  return graph;
}

export function registrationGraph(): Graph {
  const path = node("variable", "path", 310, 225, "실행 파일", launches.genshin.exe);
  path.data.inputType = "path";
  const graph: Graph = {
    recipeType: "app",
    nodes: [
      node("installStart", "scan", 310, 25, "탐색 요청"),
      node("bottle", "bottle", 0, 30, "등록할 Bottle"),
      path,
      node("variable", "key", 0, 245, "고유 키", "local-01"),
      node("variable", "name", 0, 435, "앱 이름", "내 게임"),
      node("variable", "fields", 0, 630, "앱 메타데이터", '{"channel":"stable"}'),
      node("parseJson", "parse", 310, 585, "JSON 파싱"),
      node("register", "register", 625, 175, "앱 등록", "local.run"),
      node("appStart", "start", 625, 825, "앱 시작", "local.run"),
      node("appInfo", "info", 0, 865, "앱 정보", "metadata"),
      node("getField", "field", 310, 865, "채널 읽기", "channel"),
      comparison("match", 625, 1000, "안정 버전 확인", "stable"),
      node("appInfo", "target", 0, 1100, "앱 정보", "bottle"),
      node("prefix", "prefix", 310, 1100, "Prefix"),
      node("appInfo", "exe", 625, 1220, "앱 정보", "path"),
      node("launch", "run", 940, 990, "등록 앱 실행"),
    ],
    edges: [
      connect("scan", "register", "exec"), connect("bottle", "register", "bottle"),
      ...["path", "key", "name"].map(id => connect(id, "register", id)),
      connect("fields", "parse", "text"), connect("parse", "register", "metadata"),
      connect("start", "run", "exec"), connect("info", "field", "data"), connect("field", "match", "left"),
      connect("match", "run", "when"), connect("target", "prefix", "bottle"),
      connect("prefix", "run", "prefix"), connect("exe", "run", "executable"),
    ],
  };
  graph.nodes.forEach((n, i) => {
    if (i >= 8) n.position.y += 75;
    n.data.block = i < 8 ? { id: "discover", title: "1 · 탐색과 등록", color: "#64d2af" }
      : { id: "launch", title: "2 · 등록 정보로 실행", color: "#75b9ff" };
  });
  return graph;
}

const gameKeys = ["hsr", "genshin", "zzz"] as const;

export function hoyoGraph(): Graph {
  const source = launchGraph("hoyoplay");
  const start = source.nodes.find(n => n.id === "event")!;
  start.position = { x: 0, y: 0 };
  const run = source.nodes.find(n => n.id === "run")!;
  run.position = { x: 310, y: 0 };
  run.data.resultOptions = gameKeys.map(k => launches[k].app).join("\n");
  source.nodes.find(n => n.id === "bottle")!.data.sharedBottle = true;
  const graph = collapse(source, new Set(["bottle", "environment", "exe", "route"]), "setup", "hoyo-prefix");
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
  const reader = steamFields();
  add(reader, "steam-fields", reader.data.name, "TypeScript · 예제 ACF → AppID", "steam acf typescript sdk");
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
