import { builtinWine, type Graphics } from "./bottles";

const directory = (path: string) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
export const windows = (path: string) => path.startsWith("/") ? "Z:" + path.replaceAll("/", "\\") : path;
const flags = (text: string) => text.trim() ? text.trim().split(/\s+/) : [];

type Variables = Record<string, string>;
type Settings = { cache?: "prefix" | "parent"; metadata?: Variables; groups?: Record<string, Variables>; graphics?: Record<string, Variables> };
export type Environment = { prefix: string; wine: string; graphics: Graphics; settings: Settings; metadata?: Record<string, unknown> };
export type Invocation = { args: string[]; workingPath: string };
export type ProcessPreview = {
  graphics: Graphics;
  command: string;
  args: string[];
  cwd: string;
  env: Variables;
  notes: string[];
};

export function parseSettings(raw: string): Settings {
  const value = JSON.parse(raw);
  const object = (v: unknown) => v && typeof v === "object" && !Array.isArray(v);
  const vars = (v: Variables) => object(v) && Object.values(v).every(item => typeof item === "string");
  if (!object(value) || (value.cache !== undefined && !["prefix", "parent"].includes(value.cache)) ||
    (value.metadata !== undefined && !vars(value.metadata)) ||
    [value.groups, value.graphics].some(v => v !== undefined && (!object(v) || !Object.values<Variables>(v).every(vars)))) {
    throw new Error("Invalid Wine settings");
  }
  return value;
}

export function describeProcess(runtime: Environment, call: Invocation, extra: string): ProcessPreview {
  const { settings, metadata, prefix, wine, graphics } = runtime;
  const cache = settings.cache === "parent" ? directory(prefix) : prefix;
  const builtin = wine === builtinWine;
  const wineFolder = "wine-crossover-26.1.0" + (graphics.backend === "DXMT" && graphics.version ? "-" + graphics.version : "");
  const command = builtin ? cache + "/.cache/builtin-wine/" + wineFolder + "/bin/wine" : wine;
  const notes: string[] = [];
  const cwd = directory(call.workingPath.replace(/^C:/i, prefix + "/drive_c").replace(/^Z:/i, "").replaceAll("\\", "/"));
  const groups = Array.isArray(metadata?.groups) ? metadata.groups.map(group => group?.id) : [];
  if (!builtin) notes.push("커스텀 Wine 경로를 사용합니다.");
  if (!metadata) notes.push("지원 정보가 없어 BDIH 전용 옵션을 생략합니다.");
  const env: Variables = { WINEMSYNC: "0", ...(metadata && settings.metadata), ...settings.graphics?.[graphics.backend] };
  for (const [id, vars] of Object.entries(settings.groups ?? {})) {
    if (groups.includes(id)) Object.assign(env, vars);
  }
  env.WINEPREFIX = prefix;
  return { graphics, command, args: [...call.args, ...flags(extra)], env, notes, cwd };
}
