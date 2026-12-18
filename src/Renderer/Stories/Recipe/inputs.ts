import { bottleNames, bottleRoot, customWine } from "./bottles";
import type { RecipeNode, pathRules } from "./graph";
import { launches } from "./launchExamples";

export const files: Record<string, string> = {
  "~/Steam/steamapps/appmanifest_12345.acf": '"AppState"\n{\n  "appid" "12345"\n  "name" "Steam Game B"\n}',
  "~/Steam/steamapps/appmanifest_1049590.acf": '"AppState"\n{\n  "appid" "1049590"\n  "name" "Eternal Return"\n}',
  "~/Scripts/metal.sh": 'echo "Wine transport: $INPUT"\nexport MTL_HUD_ENABLED=1',
  "~/Scripts/steam.sh": "export SteamAppId=1049590",
  "~/Hooks/debug.sh": "export WINEDEBUG=+timestamp",
};

const executables = [customWine, launches.genshin.exe, launches.hsr.exe, launches.zzz.exe];
export const sampleFiles = [...Object.keys(files), ...executables];
const parent = (path: string) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
export const directories = new Set(Object.keys(bottleNames).map(id => bottleRoot + id));
for (const path of [...sampleFiles, ...directories]) {
  for (let dir = parent(path); dir && dir.includes("/"); dir = parent(dir)) directories.add(dir);
}
directories.add("~");

export function validatePath(path: string, rule: keyof typeof pathRules) {
  if (!path || path.split("/").some(s => s === "." || s === "..") || path.includes("//") || path.endsWith("/")) return "올바른 경로를 입력하세요.";
  const folder = directories.has(path);
  const file = sampleFiles.includes(path);
  if (rule === "file") return file ? undefined : "예제 파일이 존재하지 않습니다.";
  if (rule === "directory") return folder ? undefined : "예제 폴더가 존재하지 않습니다.";
  if (file || folder) return "이미 사용 중인 경로입니다.";
  if (!directories.has(parent(path))) return "부모 폴더가 존재하지 않습니다.";
}

export function options(data: RecipeNode["data"]) {
  return [...new Set((data.enumeration?.values ?? data.options ?? "").split("\n").map(s => s.trim()).filter(Boolean))];
}

export function validateInput(data: RecipeNode["data"], value: string) {
  if (data.inputType === "path") return validatePath(value, data.pathRule ?? "file");
  if (data.inputType === "select" && !options(data).includes(value)) return "목록에서 값을 선택하세요.";
  if (!value.trim()) return "값을 입력하세요.";
}
