import * as ts from "typescript";
import type { Input } from "./graph";

export const sampleSource = String.raw`import { defineNode, Input, Output } from "@bdih/sdk";

export default defineNode({
  id: "community.steam.fields",
  name: "Steam 필드 추출",
  category: "Steam",
  tags: ["manifest", "acf", "이리"],
  permissions: [],
  inputs: { content: Input.string({ label: "파일 내용" }) },
  outputs: {
    appId: Output.string({ label: "AppID" }),
    title: Output.string({ label: "게임 이름" }),
  },
  execute(ctx, input) {
    const text: string = input.content;
    return {
      appId: ctx.text.between(text, '"appid" "', '"'),
      title: ctx.text.between(text, '"name" "', '"'),
    };
  },
});`;

export const sdk = `declare module "@bdih/sdk" {
  type Options = { label?: string; description?: string };
  type Pin<T> = { readonly value: T };
  type Constructors = {
    string(options?: Options): Pin<string>;
    boolean(options?: Options): Pin<boolean>;
    path(options?: Options): Pin<string>;
  };
  export const Input: Constructors & {
    enum(options: Options & { options: string[]; default: string }): Pin<string>;
  };
  export const Output: Constructors;
  type Values<P> = { [K in keyof P]: P[K] extends Pin<infer T> ? T : never };
  interface Context {
    text: {
      between(value: string, start: string, end: string): string;
      trim(value: string): string;
      lower(value: string): string;
      upper(value: string): string;
      contains(value: string, part: string): boolean;
      replace(value: string, from: string, to: string): string;
    };
    json: { get(source: string, key: string): string };
    fs: { readText(path: string): string };
  }
  export function defineNode<I extends Record<string, Pin<unknown>>, O extends Record<string, Pin<unknown>>>(node: {
    id: string; name: string; category?: string; tags?: string[]; permissions?: "fs.read"[];
    inputs: I; outputs: O;
    execute(ctx: Context, input: Values<I>): Values<O>;
  }): unknown;
}`;

type Expr = { literal: string | boolean } | { input: string } | { local: string } | { call: string; args: Expr[] };
export type Script = {
  source: string; id: string; name: string; category: string; tags: string[]; permissions: string[];
  inputs: Input[]; outputs: Input[]; locals: [string, Expr][]; returns: [string, Expr][];
};

export function between(text: string, start: string, end: string) {
  const first = text.indexOf(start);
  if (first < 0) return "";
  const from = first + start.length;
  const to = text.indexOf(end, from);
  return to === -1 ? "" : text.slice(from, to);
}

export function field(source: string, key: string) {
  let value = JSON.parse(source);
  for (const part of key.split(".")) {
    if (!value || typeof value !== "object" || !Object.hasOwn(value, part)) return "";
    value = value[part];
  }
  return typeof value === "string" ? value : JSON.stringify(value);
}

const methods: Record<string, number> = {
  "text.between": 3, "text.trim": 1, "text.lower": 1, "text.upper": 1, "text.contains": 2,
  "text.replace": 3, "json.get": 2, "fs.readText": 1,
};
const validKey = (s: string) => /^[a-zA-Z_]\w*$/.test(s) && !Object.hasOwn(Object.prototype, s);

// Read a small declarative subset of TypeScript. Never import a file, transpile or evaluate its JS.
export function parseScript(source: string): Script {
  if (source.length > 32000) throw Error("TS 원문은 32,000자까지 지원합니다.");
  const file = ts.createSourceFile("node.ts", source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  const errors = (file as ts.SourceFile & { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics;
  if (errors.length) throw Error(ts.flattenDiagnosticMessageText(errors[0].messageText, "\n"));
  function fail(message: string, n?: ts.Node): never {
    throw Error(n ? (file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1) + "행 · " + message : message);
  }
  const str = (n?: ts.Node) => n && ts.isStringLiteralLike(n) ? n.text : fail("문자열이 필요합니다.", n);
  const strings = (n?: ts.Node) => !n ? [] : ts.isArrayLiteralExpression(n) ? n.elements.map(str) : fail("문자열 배열이 필요합니다.", n);
  function entries(n?: ts.Node) {
    if (!n || !ts.isObjectLiteralExpression(n)) return fail("객체 리터럴이 필요합니다.", n);
    const props = new Map<string, ts.Node>();
    for (const p of n.properties) {
      if (!ts.isPropertyAssignment(p) && !ts.isMethodDeclaration(p)) return fail("명시적인 필드만 지원합니다.", p);
      const key = ts.isIdentifier(p.name) ? p.name.text : str(p.name);
      if (!validKey(key) || props.has(key)) fail("중복 또는 잘못된 필드 이름입니다.", p);
      props.set(key, ts.isMethodDeclaration(p) ? p : p.initializer);
    }
    return props;
  }
  const [imports, exp] = file.statements;
  if (file.statements.length !== 2 || !ts.isImportDeclaration(imports) || str(imports.moduleSpecifier) !== "@bdih/sdk" ||
    !ts.isExportAssignment(exp) || exp.isExportEquals || !ts.isCallExpression(exp.expression) ||
    exp.expression.expression.getText(file) !== "defineNode" || exp.expression.arguments.length !== 1) {
    return fail("@bdih/sdk import와 export default defineNode({...})가 필요합니다.");
  }
  const meta = entries(exp.expression.arguments[0]);
  for (const key of meta.keys()) {
    if (!["id", "name", "category", "tags", "permissions", "inputs", "outputs", "execute"].includes(key)) {
      fail("지원하지 않는 노드 설정입니다. " + key, meta.get(key));
    }
  }
  const id = str(meta.get("id")), name = str(meta.get("name"));
  if (!/^[a-zA-Z][\w.-]{0,95}$/.test(id) || !name.trim()) fail("노드 ID와 이름을 확인하세요.");
  const permissions = strings(meta.get("permissions"));
  if (permissions.some(p => p !== "fs.read")) fail("예제 파일 읽기(fs.read)만 지원합니다.");
  function pins(side: "Input" | "Output"): Input[] {
    return [...entries(meta.get(side === "Input" ? "inputs" : "outputs"))].map(([id, n]) => {
      if (!ts.isCallExpression(n) || n.arguments.length > 1) return fail(side + " 선언을 확인하세요.", n);
      const method = n.expression.getText(file);
      const selector = side === "Input" && method === "Input.enum";
      const type = selector || method === side + ".string" ? "text" : method === side + ".path" ? "path" :
        method === side + ".boolean" ? "condition" : fail(side + ".string, .boolean, .path를 사용하세요.", n);
      const options = n.arguments.length ? entries(n.arguments[0]) : new Map<string, ts.Node>();
      for (const key of options.keys()) {
        if (["label", "description"].includes(key) || (selector && ["options", "default"].includes(key))) continue;
        fail("알 수 없는 포트 옵션입니다.", n);
      }
      const choices = selector ? strings(options.get("options")) : [];
      const defaultValue = selector ? str(options.get("default")) : undefined;
      if (selector && (!choices.includes(defaultValue!) || choices.some(v => !v.trim() || v.includes("\n") || v.trim() !== v) ||
        new Set(choices).size !== choices.length)) fail("선택 항목과 기본값을 확인하세요.", n);
      return { id, type, ...(selector && { defaultValue, enumeration: { name: id, values: choices.join("\n") } }), label: options.has("label") ? str(options.get("label")) : id,
        description: options.has("description") ? str(options.get("description")) : undefined };
    });
  }
  const inputs = pins("Input"), outputs = pins("Output");
  if (inputs.length + outputs.length > 64) fail("포트는 64개까지 지원합니다.");
  if (!outputs.length) fail("출력이 하나 이상 필요합니다.");
  const run = meta.get("execute");
  if (!run || !ts.isMethodDeclaration(run) || !run.body || run.parameters.length !== 2 ||
    run.parameters.map(p => p.name.getText(file)).join(",") !== "ctx,input") return fail("execute(ctx, input) 메서드를 정의하세요.", run);
  const locals: Script["locals"] = [];
  function expr(n: ts.Node, depth = 0): Expr {
    if (depth > 20) return fail("표현식이 너무 깊습니다.", n);
    if (ts.isStringLiteralLike(n)) return { literal: n.text };
    if (n.kind === ts.SyntaxKind.TrueKeyword || n.kind === ts.SyntaxKind.FalseKeyword) return { literal: n.kind === ts.SyntaxKind.TrueKeyword };
    if (ts.isIdentifier(n) && locals.some(([id]) => id === n.text)) return { local: n.text };
    if (ts.isPropertyAccessExpression(n) && n.expression.getText(file) === "input" && inputs.some(p => p.id === n.name.text)) return { input: n.name.text };
    if (ts.isCallExpression(n)) {
      const key = n.expression.getText(file);
      const call = key.slice(4);
      if (key.startsWith("ctx.") && Object.hasOwn(methods, call) && methods[call] === n.arguments.length) {
        if (call === "fs.readText" && !permissions.includes("fs.read")) fail("fs.read 권한 선언이 필요합니다.", n);
        return { call, args: n.arguments.map(arg => expr(arg, depth + 1)) };
      }
    }
    return fail("미리보기에서는 입력, 상수, SDK 함수만 사용할 수 있습니다.", n);
  }
  const statements = [...run.body.statements];
  if (statements.length > 100) fail("미리보기는 최대 100개 구문을 지원합니다.", run);
  const last = statements.pop();
  for (const s of statements) {
    if (!ts.isVariableStatement(s) || !(s.declarationList.flags & ts.NodeFlags.Const)) return fail("const 선언과 return만 지원합니다.", s);
    for (const d of s.declarationList.declarations) {
      const key = d.name.getText(file);
      if (!validKey(key) || !d.initializer || locals.some(([id]) => id === key)) return fail("상수 선언을 확인하세요.", d);
      locals.push([key, expr(d.initializer)]);
    }
  }
  if (!last || !ts.isReturnStatement(last)) return fail("마지막에 출력 객체를 반환하세요.", run);
  const returned = entries(last.expression);
  if (returned.size !== outputs.length || outputs.some(p => !returned.has(p.id))) fail("출력 선언과 반환 필드가 다릅니다.", last);
  return { source, id, name, category: meta.has("category") ? str(meta.get("category")) : "Script",
    permissions, tags: strings(meta.get("tags")), inputs, outputs, locals,
    returns: [...returned].map(([key, n]) => [key, expr(n)]) };
}

export function simulate(script: Script, input: Record<string, string>, files: Record<string, string>) {
  const locals = new Map<string, string | boolean>();
  const result: Record<string, string | boolean> = {};
  let budget = 250000;
  function read(e: Expr): string | boolean {
    if ("literal" in e) return e.literal;
    if ("local" in e) return locals.get(e.local)!;
    if ("input" in e) return script.inputs.find(p => p.id === e.input)?.type === "condition" ? input[e.input] === "true" : input[e.input];
    const args = e.args.map(read);
    if (args.some(v => typeof v !== "string")) throw Error("SDK 인자는 문자열이어야 합니다.");
    const [s, a, b] = args as string[];
    budget -= s.length;
    if (budget < 0) throw Error("미리보기 처리 한도를 초과했습니다.");
    switch (e.call) {
      case "text.trim": return s.trim();
      case "text.lower": return s.toLowerCase();
      case "text.upper": return s.toUpperCase();
      case "text.contains": return s.includes(a);
      case "text.between": return between(s, a, b);
      case "text.replace":
        if (!a || s.length * Math.max(1, b.length / a.length) > 100000) throw Error("치환 범위를 확인하세요.");
        return s.replaceAll(a, () => b);
      case "json.get": return field(s, a);
      case "fs.readText":
        if (script.permissions.includes("fs.read") && Object.hasOwn(files, s)) return files[s];
        throw Error("읽을 수 없는 예제 파일입니다.");
      default: throw Error("지원하지 않는 SDK 함수입니다.");
    }
  }
  for (const [key, e] of script.locals) locals.set(key, read(e));
  for (const [key, e] of script.returns) {
    const value = read(e);
    const pin = script.outputs.find(p => p.id === key)!;
    if (typeof value !== (pin.type === "condition" ? "boolean" : "string")) throw Error(pin.label + "의 출력 유형을 확인하세요.");
    result[key] = value;
  }
  return result;
}
