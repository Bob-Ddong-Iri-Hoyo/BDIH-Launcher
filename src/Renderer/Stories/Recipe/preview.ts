import { allowed, catalog, events, flatten, ports, resultChoices, type Graph, type Input, type RecipeNode } from "./graph";
import { bottleInfo, bottleFields, bottleNames, bottleRoot, builtinWine, resolveGraphics, resolveWine, downloadPath, type Graphics, type VulkanProvider } from "./bottles";
import { files, sampleFiles, validateInput, validatePath } from "./inputs";
export { files } from "./inputs";
import { describeProcess, windows, parseSettings, type Environment, type Invocation, type ProcessPreview } from "./launchPreview";

export const manifest = {
  schemaVersion: 1, id: builtinWine, name: "BDIH Wine 26.1.0", wineFamilies: ["crossover"],
  capabilities: { bdihProcessTelemetry: {
    protocol: 1, transport: "fifo", activationEnvironment: "WINE_BDIH_PROCESS_TELEMETRY", pipeEnvironment: "WINE_BDIH_PROCESS_PIPE",
  } },
  groups: [{ id: "graphics", title: "Graphics", options: [{ name: "retinaMode", type: "boolean", default: false }] },
    { id: "hoyo-routing", title: "HoYo routing", options: [] },
    { id: "hoyo-network", title: "HoYo network", options: [] },
  ],
};

export function lookup(path: string, document: unknown = manifest) {
  let current: unknown = document;
  for (const key of path.trim().split(".")) {
    if (!current || typeof current !== "object" || !Object.hasOwn(current, key)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === "string" ? current : JSON.stringify(current);
}

export function searchFiles(pattern: string) {
  const query = pattern.trim().replace(/\/$/, "") + (pattern.includes("*") || sampleFiles.includes(pattern) ? "" : "/*");
  return sampleFiles.filter(file => {
    const parts = query.split("*");
    if (parts.length === 1) return query === file;
    if (parts.length !== 2 || !file.startsWith(parts[0]) || !file.endsWith(parts[1])) return false;
    return !file.slice(parts[0].length, file.length - parts[1].length).includes("/");
  }).sort();
}

export function defaultApp(recipe: Graph) {
  const { nodes } = flatten(recipe);
  return nodes.find(n => n.data.kind === "appStart")?.data.value || nodes.find(n => n.data.kind === "condition")?.data.value || "";
}

export function readMetadata(raw: string | undefined, wine: string): Record<string, unknown> | undefined {
  if (raw === undefined) return wine === builtinWine ? manifest : undefined;
  if (!raw.trim()) return undefined;
  const value = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("JSON object required");
  return value;
}

export type Scenario = { event?: keyof typeof events; bottleId?: string };

export type TraceStep = {
  node: RecipeNode;
  detail: string;
  status: "ok" | "failed" | "blocked" | "skipped" | "waiting";
  errors: string[];
  app: string;
  inputs: Record<string, string>;
  sources: Record<string, string>;
  outputs: Record<string, unknown>;
  iterations?: { item: string; value: string }[];
};

function truth(value: string | undefined) {
  return !["", "false", "0", "null"].includes(value?.trim().toLowerCase() ?? "");
}

function listItems(text: string): string[] {
  if (!text.trim().startsWith("[")) return text.split(/[,\n]/).map(s => s.trim()).filter(Boolean);
  const items: unknown[] = JSON.parse(text);
  return items.map(item => typeof item === "string" ? item : JSON.stringify(item));
}

export function plan(recipe: Graph, overrides: Record<string, string> = {}, app = defaultApp(recipe), inspectId?: string, scenario: Scenario = {}) {
  const graph = flatten(recipe);
  const steps: TraceStep[] = [];
  const recorded = new Map<string, TraceStep>();
  const errors: string[] = [];
  const results = new Map<string, string>();
  const matchesByDirectory = new Map<string, string[]>();
  const environments = new Map<string, Environment>();
  const graphics = new Map<string, Graphics>();
  const providers = new Map<string, VulkanProvider>();
  const downloads = new Set<string>();
  function validatePin(pin: Input, value: string) {
    if (!value.trim()) return pin.optional ? undefined : pin.label + " 입력이 필요합니다.";
    if (pin.digitsOnly && !/^\d+$/.test(value)) return pin.label + " · 숫자만 입력하세요.";
    if (pin.enumeration && !pin.enumeration.values.split("\n").some(v => v.trim() === value)) return pin.label + " 목록에서 값을 선택하세요.";
    if (pin.type === "path" && !(downloads.has(value) && (pin.pathRule ?? "file") === "file")) {
      const issue = validatePath(value, pin.pathRule ?? "file");
      if (issue) return pin.label + " · " + issue;
    }
  }
  const calls = new Map<string, Invocation>();
  const processes: ProcessPreview[] = [];
  const documents = new Map<string, Record<string, unknown> | undefined>();
  const drafts: { name: string; path: string; wine: string; graphics: string; configuration?: Graphics }[] = [];
  const candidates: { bottle: string; app: string; path: string }[] = [];
  const stopped = new Set<string>();
  const messages = new Map<string, { sender: string; payload: string }>();
  const used = new Set<string>();
  let skipped = 0;
  function read(node: RecipeNode): string {
    if (results.has(node.id)) return results.get(node.id)!;
    if (used.has(node.id)) {
      errors.push("순환 연결을 해제하세요.");
      return "";
    }
    used.add(node.id);
    const { kind, name, value } = node.data;
    const def = catalog[kind];
    const inputs: Record<string, string> = {};
    const sources: Record<string, string> = {};
    const issues: string[] = [];
    const outputs: Record<string, unknown> = {};
    const initialApp = app;
    let iterations: TraceStep["iterations"];
    let blocked = false;
    function fail(message: string) {
      issues.push(message);
      errors.push(message);
    }
    function record(status: TraceStep["status"], message: string, result = "") {
      const step: TraceStep = {
        node, detail: message, status: issues.length ? "failed" : status,
        app: initialApp, inputs, sources, outputs, errors: issues, iterations,
      };
      results.set(node.id, result);
      recorded.set(node.id, step);
      steps.push(step);
      return result;
    }
    let detail = overrides[node.id] ?? value;
    let output = detail;
    if (!name.trim()) fail(def.label + " 노드에 이름을 입력하세요.");
    for (const port of def.inputs) {
      if (port.type === "exec") continue;
      // Read the decision first so inactive branches cannot fail the launch.
      if (kind === "if" && port.id !== "when" && port.id !== (truth(inputs.when) ? "then" : "else")) continue;
      if (port.id === "b" && ((kind === "and" && !truth(inputs.a)) || (kind === "or" && truth(inputs.a)))) continue;
      const edge = graph.edges.find(e => e.target === node.id && e.targetHandle === port.id);
      const source = graph.nodes.find(n => n.id === edge?.source);
      if (source?.data.kind === "customInput") {
        // Inspecting a node inside the editor uses its declared sample defaults.
        const pin = source.data.pins?.find(p => p.id === edge?.sourceHandle);
        if (pin) {
          const sample = pin.defaultValue ?? "";
          const issue = validatePin(pin, sample);
          if (issue) fail(issue);
          if (sample) inputs[port.id] = sample;
        }
      } else if (source) {
        sources[port.id] = source.id;
        if ((source.data.kind === "launch" || source.data.kind === "receive") && !recorded.has(source.id)) {
          fail(source.data.name + "의 실행 결과가 아직 없습니다. 실행 연결을 확인하세요.");
          continue;
        }
        const result = read(source);
        const upstream = recorded.get(source.id);
        if (!upstream || upstream.status === "failed" || upstream.status === "blocked") blocked = true;
        if (edge?.sourceHandle === "result") inputs[port.id] = String(upstream?.outputs.result ?? "");
        else if (edge?.sourceHandle === "metadata") inputs[port.id] = String(!!documents.get(source.id));
        else if (edge?.sourceHandle === "matches") inputs[port.id] = JSON.stringify(matchesByDirectory.get(source.id) ?? []);
        else inputs[port.id] = result;
        for (const pin of (edge?.data?.constraints as Input[] ?? [])) {
          const issue = validatePin(pin, inputs[port.id]);
          if (!blocked && issue) fail(issue);
        }
        if (port.id === "bottle" && source.data.kind === "bottle" && source.data.value !== "id" && (kind === "prefix" || kind === "detect" || value === "bottle")) {
          fail(name + "에는 Bottle 정보의 Bottle ID 필드를 연결하세요.");
        }
        if (kind === "launch" && port.id === "when" && !blocked && !truth(inputs.when)) {
          stopped.add(node.id);
          skipped++;
          return record("skipped", "조건 불일치 · 실행 건너뜀");
        }
      } else if (!port.optional) fail(name + "의 " + port.label + " 입력을 연결하세요.");
    }
    if (blocked) return record("blocked", "입력 노드 오류로 실행되지 않았습니다.");
    if (issues.length) return record("failed", issues.join("\n"));
    switch (kind) {
      case "constant": {
        const issue = node.data.literal ? validatePin(node.data.literal, output) : !output.trim() && name + "의 값을 입력하세요.";
        if (issue) fail(issue);
        break;
      }
      case "variable": {
        inputs.value = output;
        if (node.data.inputType === "path") output = output.trim().replace(/\/$/, "");
        const error = validateInput(node.data, output);
        if (error) fail(name + " · " + error);
        break;
      }
      case "appStart":
      case "bottleStart":
      case "installStart":
        detail = kind === "appStart" ? app || "앱 실행 요청" : events[kind];
        outputs.event = { kind, app: kind === "appStart" ? app : undefined };
        break;
      case "branch":
        output = String(truth(inputs.when));
        detail = output === "true" ? "참 경로" : "거짓 경로";
        break;
      case "create": {
        const folderError = validatePath(inputs.path ?? "", "create");
        if (!errors.length && folderError) fail(folderError);
        if (Object.values(bottleNames).includes(inputs.name?.trim())) fail("같은 이름의 Bottle이 있습니다.");
        if (inputs.wine !== builtinWine && validatePath(inputs.wine ?? "", "file")) fail("설치된 Wine을 선택하세요.");
        const configuration = graphics.get(sources.graphics);
        if (!configuration && !["DXMT", "D3DMetal"].includes(inputs.graphics)) fail("그래픽 백엔드를 확인하세요.");
        if (!errors.length) {
          drafts.push({ name: inputs.name.trim(), path: inputs.path, wine: inputs.wine, graphics: inputs.graphics, ...(configuration && { configuration }) });
          outputs.bottle = drafts.at(-1);
        }
        detail = "설정만 생성 · Prefix는 앱 실행 시 준비";
        break;
      }
      case "detect": {
        if (!inputs.path?.toLowerCase().endsWith(".exe") || validatePath(inputs.path, "file")) fail("설치된 .exe 파일을 지정하세요.");
        if (!value.trim()) fail("등록할 앱 ID를 입력하세요.");
        const expected = node.data.executableName?.trim().toLowerCase();
        if (expected && inputs.path?.split("/").at(-1)?.toLowerCase() !== expected) {
          detail = "파일 이름 불일치 · 등록 후보 없음";
          break;
        }
        if (!errors.length) {
          candidates.push({ bottle: inputs.bottle, app: value.trim(), path: inputs.path });
          outputs.candidate = candidates.at(-1);
        }
        detail = "등록 후보 · " + value + "\n" + inputs.path;
        break;
      }
      case "emit": {
        if (!value.trim()) fail("보낼 이벤트 이름을 입력하세요.");
        output = inputs.payload ?? "";
        if (output && node.data.enumeration && !resultChoices(node.data).includes(output)) {
          fail(name + " · " + node.data.enumeration.name + " 목록에 없는 이벤트 값입니다.");
        }
        if (sources.payload && !output) {
          detail = "결과 없음 · 이벤트를 보내지 않았습니다.";
          return record("skipped", detail);
        }
        outputs.event = { name: value.trim(), payload: output };
        detail = value.trim() + " · " + (output || "값 없음");
        break;
      }
      case "receive": {
        const message = messages.get(node.id);
        if (!message) return record("waiting", "이벤트 대기 · " + value);
        output = message.payload;
        if (output && node.data.enumeration && !resultChoices(node.data).includes(output)) {
          fail(name + " · " + node.data.enumeration.name + " 목록에 없는 이벤트 값입니다.");
        }
        sources.event = message.sender;
        inputs.event = value;
        if (node.data.asApp) app = output;
        detail = value + " → " + (output || "값 없음");
        break;
      }
      case "switch":
        output = inputs.key ?? "";
        detail = resultChoices(node.data).includes(output) ? "선택한 분기 · " + output : "기타 · " + output;
        break;
      case "bottle": {
        const bottle = bottleInfo((node.data.sharedBottle ? scenario.bottleId : overrides[node.id]) ?? node.data.bottleId ?? "steam-main");
        inputs.bottleId = bottle.id;
        const field = value as keyof typeof bottleFields;
        output = bottle[field];
        detail = bottle.name + " · " + bottleFields[field] + " → " + (output || "없음");
        break;
      }
      case "wine":
        output = resolveWine(value, inputs.bottle, node.data.winePath);
        if (output !== builtinWine && !output.startsWith("/")) fail("커스텀 Wine 실행 파일의 절대 경로를 입력하세요.");
        try { documents.set(node.id, readMetadata(node.data.metadata, output)); }
        catch { fail(name + " · 메타데이터 JSON 객체를 확인하세요."); }
        detail = output + "\nBDIH 메타데이터 " + (documents.get(node.id) ? "있음" : "없음");
        break;
      case "curl": {
        const url = (inputs.url ?? value).trim();
        output = (inputs.file ?? node.data.destination ?? downloadPath).trim();
        try {
          const parsed = new URL(url);
          if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error();
        } catch { fail("인증 정보가 없는 HTTPS URL을 입력하세요."); }
        if (!/^(~)?\/.+[^/]$/.test(output) || output.split("/").some(p => p === ".." || p === ".") || output.includes("//")) {
          fail("저장할 파일 경로를 입력하세요.");
        }
        if (!issues.length) downloads.add(output);
        detail = "다운로드 계획 · GET " + url + "\n→ " + output;
        break;
      }
      case "vulkan": {
        output = value.trim();
        if (!output) fail("Vulkan 구현 이름을 입력하세요.");
        const provider: VulkanProvider = { name: output, version: node.data.layerVersion, package: inputs.package ?? node.data.packagePath };
        providers.set(node.id, provider);
        detail = [output, provider.version, "Vulkan → Metal", provider.package].filter(Boolean).join(" · ");
        break;
      }
      case "graphics": {
        const selected = resolveGraphics(value, inputs.bottle, node.data.dxmtVersion);
        const target = value === "DXVK" ? "Vulkan" : value === "custom" ? node.data.targetApi ?? "Metal" : "Metal";
        if (value === "custom") {
          selected.backend = node.data.layerName?.trim() ?? "";
          if (!selected.backend) fail("그래픽 구현 이름을 입력하세요.");
          selected.target = target;
        }
        if (value === "DXMT" && !selected.version) fail("DXMT 버전을 입력하세요.");
        if (value !== "bottle" && value !== "DXMT" && node.data.layerVersion) selected.version = node.data.layerVersion;
        if (value !== "bottle" && (inputs.package || node.data.packagePath)) selected.package = inputs.package ?? node.data.packagePath;
        if (value === "bottle" && inputs.package) fail("패키지를 연결하려면 그래픽 백엔드를 직접 선택하세요.");
        if (target === "Vulkan") {
          selected.target = target;
          selected.vulkan = providers.get(sources.vulkan);
          if (!selected.vulkan) fail("Vulkan 구현을 연결하세요. 예를 들어 MoltenVK를 사용할 수 있습니다.");
        } else if (inputs.vulkan) fail("Metal로 직접 출력하는 백엔드의 Vulkan 연결을 해제하세요.");
        graphics.set(node.id, selected);
        output = selected.backend;
        detail = [output, selected.version, selected.vulkan?.name, "Metal", selected.package].filter(Boolean).join(" → ");
        break;
      }
      case "if": {
        const branch = truth(inputs.when) ? "then" : "else";
        const source = sources[branch];
        output = inputs[branch] ?? "";
        if (providers.has(source)) providers.set(node.id, providers.get(source)!);
        if (graphics.has(source)) graphics.set(node.id, graphics.get(source)!);
        if (environments.has(source)) environments.set(node.id, environments.get(source)!);
        if (calls.has(source)) calls.set(node.id, calls.get(source)!);
        if (documents.has(source)) documents.set(node.id, documents.get(source));
        detail = (branch === "then" ? "참" : "거짓") + " → " + output;
        break;
      }
      case "and":
      case "or":
        output = String(kind === "and" ? truth(inputs.a) && truth(inputs.b) : truth(inputs.a) || truth(inputs.b));
        detail = [truth(inputs.a), kind === "and" ? "AND" : "OR", sources.b ? truth(inputs.b) : "(생략)", "→", output].join(" ");
        break;
      case "for": {
        let items: string[] = [];
        try { items = listItems(inputs.items ?? ""); }
        catch { fail(name + "의 JSON 배열을 확인하세요."); }
        const repetitions = value.split("{{item}}").length - 1;
        const size = items.reduce((total, item) => total + value.length + repetitions * item.length + 1, 0);
        if (items.length > 100 || size > 100000) {
          fail(name + "의 미리보기는 최대 100개 항목과 10만 자까지 지원합니다.");
          items = [];
        }
        iterations = items.map((item, index) => ({ item, value: value.replace(/{{(item|index)}}/g,
          (_, key) => key === "index" ? String(index) : item) }));
        output = iterations.map(entry => entry.value).join("\n");
        detail = items.length + "회 반복\n" + output;
        break;
      }
      case "condition":
        output = String(value.trim() === app.trim());
        detail = value + " · " + (output === "true" ? "일치" : "불일치");
        if (!value.trim()) fail("대상 앱 ID를 입력하세요.");
        break;
      case "directory": {
        const pattern = inputs.pattern ?? value;
        const matches = searchFiles(pattern);
        matchesByDirectory.set(node.id, matches);
        output = matches[0] ?? "";
        detail = matches.length + "개 중 첫 경로 → " + output;
        if (!output) fail("예제 파일을 찾지 못했습니다. 검색 경로를 확인하세요. " + pattern);
        break;
      }
      case "file": {
        const path = inputs.path ?? value;
        output = Object.hasOwn(files, path) ? files[path] : "";
        detail = path + "\n" + output;
        if (!output) fail("읽을 수 없는 예제 파일입니다. " + path);
        break;
      }
      case "manifest": {
        let doc;
        try {
          doc = documents.has(sources.wine) ? documents.get(sources.wine) : readMetadata(node.data.metadata, inputs.wine ?? builtinWine);
        } catch { fail(name + " · 메타데이터 JSON 객체를 확인하세요."); }
        documents.set(node.id, doc);
        const field = doc && lookup(value, doc);
        output = field ?? node.data.fallback ?? "";
        detail = (field === undefined ? "필드 없음 · 기본값" : value) + " → " + (output || "빈 값");
        break;
      }
      case "prefix":
        output = value.trim() ? bottleRoot + inputs.bottle + "/" + value.trim() : inputs.bottle || "—";
        detail = value.trim() ? "WINEPREFIX = " + output : "Bottle ID = " + output;
        break;
      case "runtime": {
        output = inputs.prefix ?? "";
        const selected = graphics.get(sources.graphics);
        if (!selected) fail("그래픽 설정을 연결하세요.");
        if (inputs.wine !== builtinWine && !inputs.wine?.startsWith("/")) fail("Wine ID 또는 실행 파일 경로를 확인하세요.");
        if (!selected) break;
        const metadata = documents.has(sources.wine) ? documents.get(sources.wine) : readMetadata(undefined, inputs.wine);
        try {
          const settings = parseSettings(value);
          environments.set(node.id, { prefix: output, wine: inputs.wine, graphics: selected, settings, metadata });
        } catch { fail("Wine 설정 JSON을 확인하세요."); }
        detail = [inputs.wine, selected.backend, selected.vulkan?.name].filter(Boolean).join(" · ");
        break;
      }
      case "windows":
        detail = output = windows(inputs.exe);
        break;
      case "command": {
        const args = value.split("\n").map(arg => arg.trim()).filter(Boolean).map(arg =>
          arg.replace(/{{(A|B)}}/g, (_, slot) => {
            const input = slot === "A" ? inputs.first : inputs.second;
            if (!input) fail("인자 " + slot + "를 연결하세요.");
            return input ?? "";
          }));
        const call = { args: [inputs.exe, ...args], workingPath: inputs.working ?? inputs.exe };
        calls.set(node.id, call);
        detail = output = call.args.join(" ");
        break;
      }
      case "launch": {
        const runtime = environments.get(sources.prefix);
        const call = calls.get(sources.executable);
        if (runtime && call) {
          const process = describeProcess(runtime, call, value);
          if (!errors.length) {
            processes.push(process);
            outputs.process = process;
          }
          detail = "Wine → " + process.args.join(" ");
        } else {
          if (runtime || call) fail("실행 환경과 실행 명령을 함께 연결하세요.");
          detail = "Prefix = " + (inputs.prefix || "—") + "\n" + [inputs.executable, value].filter(Boolean).join(" ");
          if (!errors.length) outputs.process = { prefix: inputs.prefix, executable: inputs.executable, arguments: value };
        }
        break;
      }
      case "shell":
        output = inputs.file ?? value;
        detail = (inputs.input ? "INPUT = " + inputs.input + "\n" : "") + output;
        if (!output.trim()) fail(name + "의 스크립트를 입력하세요.");
        break;
      default:
        if (!output.trim()) fail(name + "의 값을 입력하세요.");
    }
    if (!issues.length) {
      for (const pin of ports(node.data).outputs) {
        if (pin.type === "exec") continue;
        if (pin.id === "result") outputs.result = overrides[node.id] ?? resultChoices(node.data)[0];
        else if (pin.id === "metadata") outputs[pin.id] = !!documents.get(node.id);
        else if (pin.id === "matches") outputs[pin.id] = matchesByDirectory.get(node.id);
        else outputs[pin.id] = environments.get(node.id) ?? calls.get(node.id) ?? graphics.get(node.id) ?? providers.get(node.id) ?? output;
      }
    }
    return record(stopped.has(node.id) ? "waiting" : "ok", detail, output);
  }
  const event = scenario.event ?? (recipe.recipeType === "bottle" ? "bottleStart" :
    graph.nodes.some(n => n.data.kind === "appStart") ? "appStart" : "installStart");
  const targets = graph.nodes.filter(n => inspectId ? n.id === inspectId : n.data.kind === event);
  if (graph.nodes.some(n => !allowed(n.data.kind, recipe.recipeType))) errors.push("레시피 유형에 허용되지 않는 노드가 있습니다.");
  if (!targets.length) errors.push("시작 이벤트를 추가하세요.");
  const walked = new Set<string>();
  function execute(node: RecipeNode) {
    if (walked.has(node.id)) { errors.push("중복 실행 연결을 확인하세요."); return; }
    walked.add(node.id);
    const result = read(node);
    const incoming = graph.edges.find(e => e.target === node.id && e.targetHandle === "exec");
    if (incoming) recorded.get(node.id)!.sources.exec = incoming.source;
    if (errors.length || stopped.has(node.id)) return;
    const branch = node.data.kind === "branch" || node.data.kind === "switch";
    const pin = node.data.kind === "switch"
      ? resultChoices(node.data).includes(result) ? "case-" + encodeURIComponent(result) : "default"
      : branch && result === "false" ? "false" : "out";
    const next = graph.edges.filter(e => e.source === node.id && e.sourceHandle === pin && e.targetHandle === "exec");
    const step = recorded.get(node.id)!;
    function executionError(message: string) {
      step.status = "failed";
      step.errors.push(message);
      errors.push(message);
    }
    if (node.data.kind === "emit" && step.status === "ok") {
      const listeners = graph.nodes.filter(n => n.data.kind === "receive" && n.data.value.trim() === node.data.value.trim());
      if (!listeners.length) step.detail += " · 수신 노드 없음";
      const parentApp = app;
      for (const listener of listeners) {
        if (walked.has(listener.id)) {
          executionError("이벤트가 같은 수신 노드로 반복 전달되었습니다.");
          return;
        }
        messages.set(listener.id, { sender: node.id, payload: result });
        execute(listener);
        app = parentApp;
        if (errors.length) return;
      }
    }
    if (next.length) step.outputs[pin] = next.map(e => graph.nodes.find(n => n.id === e.target)?.data.name);
    if (!next.length && branch) {
      step.detail += " · 연결된 실행 노드 없음";
      skipped++;
    }
    if (!next.length && (node.data.kind in events || node.data.kind === "receive")) executionError(node.data.name + "의 실행 선을 연결하세요.");
    for (const edge of next) {
      const target = graph.nodes.find(n => n.id === edge.target);
      if (!target) continue;
      if ((event === "installStart" && target.data.kind === "launch") || (event !== "installStart" && target.data.kind === "detect")) {
        executionError("설치 감지와 앱 실행 경로를 분리하세요.");
        return;
      }
      execute(target);
    }
  }
  if (!errors.length) targets.forEach(inspectId ? read : execute);
  // A skipped launch still owns its dependencies, even though they were not evaluated.
  const linked = new Set<string>();
  function mark(id: string) {
    if (linked.has(id)) return;
    linked.add(id);
    graph.edges.filter(e => e.target === id).forEach(e => mark(e.source));
  }
  graph.nodes.filter(n => ["create", "detect", "launch", "emit"].includes(n.data.kind)).forEach(n => mark(n.id));
  return { steps, errors, processes, unused: graph.nodes.length - linked.size, skipped, results, documents, drafts, candidates, event };
}
