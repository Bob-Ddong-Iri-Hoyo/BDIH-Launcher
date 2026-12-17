import { bottleGraph, launchGraph, logicGraph, hoyoGraph } from "../../../src/Renderer/Stories/Recipe/launchExamples";
import { framesFor, moveTrace, traceRows } from "../../../src/Renderer/Stories/Recipe/stepping";
import { plan } from "../../../src/Renderer/Stories/Recipe/preview";

describe("Storybook recipe trace", () => {
  it("keeps the event order, execution source and process output for both prefixes", () => {
    const { steps, processes } = plan(hoyoGraph());
    const starts = steps.filter(s => s.node.data.kind === "launch");
    expect(starts.map(s => s.app)).toEqual(["hoyoplay", "hoyo:hsr"]);
    expect(starts.map(s => s.outputs.process)).toEqual(processes);
    expect(starts[0].outputs.out).toEqual(["이벤트 보내기"]);
    expect(starts[0].outputs.result).toBe("hoyo:hsr");
    expect(starts[1].sources.exec).toBe("route");
    expect(starts[1].inputs.prefix).toMatch(/hsr-prefix$/);
    expect(starts[1].inputs.executable).toContain("StarRail.exe");
    for (const [index, step] of steps.entries()) {
      expect(step.status).toBe("ok");
      for (const source of Object.values(step.sources)) {
        expect(steps.slice(0, index).some(s => s.node.id === source)).toBe(true);
      }
    }
  });

  it("captures only evaluated inputs and each iteration of the selected branch", () => {
    const result = plan(logicGraph(), { fallback: "abc, xyz" });
    const choose = result.steps.find(s => s.node.id === "choose")!;
    expect(choose.inputs).toEqual({ when: "false", else: "abc, xyz" });
    expect(choose.sources).toEqual({ when: "wine", else: "fallback" });
    expect(result.steps.find(s => s.node.id === "wine")!.outputs.metadata).toBe(false);
    expect(result.steps.find(s => s.node.id === "each")!.iterations).toEqual([
      { item: "abc", value: 'echo "0 · abc"' }, { item: "xyz", value: 'echo "1 · xyz"' },
    ]);
  });

  it("distinguishes an invalid input from the blocked action, keeping the original input and earlier results", () => {
    const run = plan(bottleGraph(), { path: "/missing/folder" });
    const step = run.steps.find(s => s.node.id === "path")!;
    expect(step.status).toBe("failed");
    expect(step.errors).toEqual(run.errors);
    expect(step.inputs.value).toBe("/missing/folder");
    expect(step.outputs).toEqual({});
    expect(run.steps[0].status).toBe("ok");
    expect(run.steps.at(-1)?.status).toBe("blocked");
    expect(run.drafts).toEqual([]);
  });

  it("reports waiting, skipped and broken execution links separately", () => {
    const waiting = plan(hoyoGraph(), {}, undefined, "receive");
    expect(waiting.steps.at(-1)?.status).toBe("waiting");
    expect(waiting.steps.at(-1)?.outputs).toEqual({});
    const graph = launchGraph("steam");
    expect(plan(graph, {}, "other").steps.at(-1)?.status).toBe("skipped");
    graph.edges = graph.edges.filter(e => e.source !== "event");
    const disconnected = plan(graph);
    expect(disconnected.steps[0].status).toBe("failed");
    expect(disconnected.steps[0].errors).toEqual(disconnected.errors);
  });

  it("stays in the current frame until explicitly stepping in and respects inner breakpoints", () => {
    const graph = hoyoGraph();
    const { steps } = plan(graph);
    const paths = steps.map(s => framesFor(graph, s.node.id, "root"));
    const group = moveTrace(steps, paths, { index: 0, level: 0 }, "over", new Set());
    expect(group).toEqual({ index: 1, level: 0 });
    const rows = traceRows(paths, group, false);
    expect(rows.map(r => r.name)).toEqual(["앱 시작", "hoyo-prefix", "HoYoPlay 실행", "이벤트 보내기", "이벤트 받기", "실행 결과 분기", "붕괴: 스타레일"]);
    expect(traceRows(paths, group, true)).toHaveLength(steps.length);
    const inside = moveTrace(steps, paths, group, "into", new Set());
    expect(inside).toEqual({ index: 1, level: 1 });
    expect(traceRows(paths, inside, false).length).toBeGreaterThan(rows.length);
    const after = moveTrace(steps, paths, group, "over", new Set());
    expect(steps[after.index].node.id).toBe("run");
    expect(moveTrace(steps, paths, inside, "out", new Set())).toEqual(after);
    const stop = moveTrace(steps, paths, group, "over", new Set(["setup_environment_wine"]));
    expect(steps[stop.index].node.id).toBe("setup_environment_wine");
    expect(stop.level).toBe(2);
    steps[stop.index].status = "failed";
    expect(moveTrace(steps, paths, group, "over", new Set())).toEqual(stop);
  });
});
