import { flatten, type Graph } from "./graph";
import { launches, recipeIds, type LaunchExample } from "./launchExamples";

export type AppRecord = {
  id: string;
  key: string;
  bottle: string;
  name: string;
  path: string;
  recipe: string;
  args: string[];
  metadata: Record<string, unknown>;
};

export function launchEntries(graph: Graph) {
  return flatten(graph).nodes.filter(n => n.data.kind === "appStart" && n.data.value.trim());
}

export function appRecord(fields: Omit<AppRecord, "id">, apps: AppRecord[]) {
  const { bottle, key } = fields;
  const same = apps.find(app => app.bottle === bottle && app.key === key);
  return { ...fields, id: same?.id ?? "app/" + encodeURIComponent(bottle) + "/" + encodeURIComponent(key) };
}

export function mergeApps(current: AppRecord[], incoming: AppRecord[]) {
  const map = new Map(current.map(app => [app.id, app]));
  for (const app of incoming) map.set(app.id, app);
  return [...map.values()];
}

// These records model the caller's library, independently of graph conditions.
export const exampleApps: AppRecord[] = (Object.keys(launches) as LaunchExample[]).map(key => {
  const item = launches[key];
  const steam = item.preset === "steam";
  const gameId = "gameId" in item ? item.gameId : undefined;
  return {
    id: item.app, key: item.app, bottle: steam ? "steam-main" : "hoyo-main",
    path: item.exe, name: item.label, recipe: recipeIds[key], args: gameId ? ["-applaunch", gameId] : [],
    metadata: gameId ? { steamAppId: gameId, manifest: "~/Steam/steamapps/appmanifest_" + gameId + ".acf" } : { preset: item.preset },
  };
});
exampleApps.push({
  id: "example-2", key: "second-game", name: "Steam 게임 B · 예제", bottle: "steam-main",
  path: launches.steam.exe, recipe: recipeIds.eternalReturn, args: ["-applaunch", "12345"], metadata: { steamAppId: "12345", manifest: "~/Steam/steamapps/appmanifest_12345.acf" },
});
