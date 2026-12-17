// Fictional Bottle records shared by the inspector and the Storybook evaluator.
export const builtinWine = "bdih-wine-v26-1-0";
export const customWine = "/Users/demo/Wine/Custom/bin/wine";
export const defaultDXMT = "bdih-dxmt-v0-80";
export const bottleRoot = "/Users/demo/Library/Application Support/BDIH Launcher/Bottles/";
export const bottleFields = {
  id: "Bottle ID", name: "이름", path: "Bottle 경로", prefixPath: "기본 Prefix 경로",
  wineVersionId: "Wine ID", wineRuntimePath: "Wine 실행 경로", graphics: "그래픽 백엔드",
  dxmtVersionId: "DXMT 버전", jadeiteVersionId: "Jadeite 버전", status: "상태",
};
export const bottleNames = { "steam-main": "Steam", "hoyo-main": "HoYoPlay", "custom-wine": "Custom Wine" };

export function bottleInfo(id: string): Record<keyof typeof bottleFields, string> {
  const custom = id === "custom-wine";
  const path = bottleRoot + id;
  return {
    id, path, name: Object.hasOwn(bottleNames, id) ? bottleNames[id as keyof typeof bottleNames] : id,
    prefixPath: path + "/prefix", status: "ready",
    wineVersionId: custom ? "custom" : builtinWine,
    wineRuntimePath: custom ? customWine : "/Users/demo/Wine/BDIH/bin/wine",
    graphics: custom ? "D3DMetal" : "DXMT", dxmtVersionId: custom ? "" : defaultDXMT,
    jadeiteVersionId: id === "hoyo-main" ? "v5.0.1" : "",
  };
}

export const wineOptions = { bottle: "Bottle 설정", builtin: "BDIH Wine 26.1.0", custom: "커스텀 Wine" };
export const graphicsOptions = { bottle: "Bottle 설정", DXMT: "DXMT", D3DMetal: "D3DMetal", DXVK: "DXVK", custom: "사용자 정의" };
export type VulkanProvider = { name: string; version?: string; package?: string };
export type Graphics = { backend: string; version?: string; package?: string; target?: "Metal" | "Vulkan"; vulkan?: VulkanProvider };
export const downloadPath = "~/Downloads/package.zip";

export function resolveWine(mode: string, bottleId = "steam-main", path = customWine) {
  if (mode === "custom") return path.trim();
  if (mode === "builtin") return builtinWine;
  const bottle = bottleInfo(bottleId);
  return bottle.wineVersionId === builtinWine ? builtinWine : bottle.wineRuntimePath;
}

export function resolveGraphics(mode: string, bottleId = "steam-main", version = defaultDXMT): Graphics {
  const bottle = bottleInfo(bottleId);
  const backend = mode === "bottle" ? bottle.graphics : mode;
  if (backend !== "DXMT") return { backend };
  return { backend: "DXMT", version: mode === "bottle" ? bottle.dxmtVersionId : version.trim() };
}
