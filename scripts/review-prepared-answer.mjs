import { runInNewContext } from "node:vm";
import ts from "typescript";

const preparedFixtures = {
  deduplication: {
    exportName: "uniqueInOrder",
    signature: "(ids: string[]) => string[]",
    cases: [
      ["empty", [], []],
      ["first-seen order", ["b", "a", "b", "c", "a"], ["b", "a", "c"]],
      ["case-sensitive IDs", ["A", "a", "A"], ["A", "a"]],
    ],
  },
  "interval-coverage": {
    exportName: "totalCoveredMinutes",
    signature: "(intervals: ReadonlyArray<readonly [number, number]>) => number",
    cases: [
      ["empty", [], 0],
      ["unsorted and disjoint", [[8, 10], [1, 4]], 5],
      ["overlapping", [[4, 8], [1, 5]], 7],
      ["nested and duplicated", [[3, 4], [1, 8], [1, 8]], 7],
      ["touching", [[3, 5], [1, 3]], 4],
      ["zero-length", [[2, 2], [5, 5]], 0],
      ["negative endpoints", [[-5, -1], [-3, 2], [4, 5]], 8],
    ],
  },
};

const compilerOptions = {
  strict: true,
  noEmitOnError: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.CommonJS,
  lib: ["lib.es2022.d.ts"],
  types: [],
};

export function reviewAnswer(promptId, answer) {
  const { exportName, signature, cases } = preparedFixtures[promptId];
  const checks = { sourceOnly: false, dependencyFree: null, compiles: null, requiredExport: null };
  const fixtures = cases.map(([name]) => ({ name, expectedValue: null, inputPreserved: null }));
  const result = { verdict: "fail", checks, fixtures, diagnostics: [] };
  if (!answer?.trim() || /^\s*(?:```|~~~)/m.test(answer)) {
    result.diagnostics.push("Expected plain TypeScript source.");
    return result;
  }

  const host = ts.createCompilerHost(compilerOptions);
  const sourcePath = ts.sys.resolvePath("answer.ts").replaceAll("\\", "/");
  const contractPath = ts.sys.resolvePath("signature.ts").replaceAll("\\", "/");
  const source = ts.createSourceFile(sourcePath, answer, compilerOptions.target, true);
  const contract = ts.createSourceFile(contractPath, `export declare const expected: ${signature};`, compilerOptions.target, true);
  checks.dependencyFree = !hasDependency(source);
  if (!checks.dependencyFree) {
    checks.sourceOnly = true;
    result.diagnostics.push("The source contains a dependency or external reference.");
    return result;
  }

  const readSource = host.getSourceFile;
  host.getSourceFile = (path, ...options) => {
    const normalized = path.replaceAll("\\", "/");
    if (normalized === sourcePath) return source;
    if (normalized === contractPath) return contract;
    return readSource(path, ...options);
  };
  const program = ts.createProgram([sourcePath, contractPath], compilerOptions, host);
  const syntax = program.getSyntacticDiagnostics(source);
  checks.sourceOnly = syntax.length === 0;
  const diagnostics = [...syntax, ...program.getOptionsDiagnostics(), ...program.getSemanticDiagnostics()];
  checks.compiles = diagnostics.length === 0;
  for (const diagnostic of diagnostics) {
    result.diagnostics.push(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
  }
  if (!checks.compiles) return result;

  const checker = program.getTypeChecker();
  const moduleSymbol = checker.getSymbolAtLocation(source);
  const namedExport = moduleSymbol && checker.getExportsOfModule(moduleSymbol).find(({ name }) => name === exportName);
  const exportedValue = namedExport && (namedExport.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(namedExport) : namedExport);
  const expectedType = checker.getTypeAtLocation(contract.statements[0].declarationList.declarations[0]);
  checks.requiredExport = Boolean(exportedValue?.flags & ts.SymbolFlags.Value &&
    checker.isTypeAssignableTo(checker.getTypeOfSymbolAtLocation(exportedValue, source), expectedType));
  if (!checks.requiredExport) {
    result.diagnostics.push(`Expected callable export ${exportName} with type ${signature}.`);
    return result;
  }

  let emitted;
  program.emit(source, (_path, text) => { emitted = text; });
  for (const [index, [, input, expected]] of cases.entries()) {
    try {
      Object.assign(fixtures[index], runInNewContext(`
        (() => {
          const stringify = JSON.stringify;
          const input = ${JSON.stringify(input)};
          const before = stringify(input);
          const originalEntries = Array.from(input);
          const exports = {};
          ((exports) => { ${emitted}\n })(exports);
          const value = exports[${JSON.stringify(exportName)}](input);
          return {
            expectedValue: ${Array.isArray(expected) ? "Array.isArray(value) &&" : 'typeof value === "number" &&'}
              stringify(value) === ${JSON.stringify(JSON.stringify(expected))},
            inputPreserved: stringify(input) === before && originalEntries.every((entry, index) => entry === input[index]),
          };
        })()
      `, {}, { timeout: 500, microtaskMode: "afterEvaluate", contextCodeGeneration: { strings: false, wasm: false } }));
    } catch (error) {
      fixtures[index].error = String(error);
    }
  }
  if (fixtures.every(({ expectedValue, inputPreserved }) => expectedValue && inputPreserved)) result.verdict = "pass";
  return result;
}

function hasDependency(source) {
  function isExternal(node) {
    return ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node) ||
      (ts.isExportDeclaration(node) && Boolean(node.moduleSpecifier)) || ts.isImportTypeNode(node) ||
      (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) ||
      (ts.isIdentifier(node) && node.text === "require") || ts.forEachChild(node, isExternal);
  }

  return Boolean(source.referencedFiles.length || source.typeReferenceDirectives.length ||
    source.libReferenceDirectives.length || ts.forEachChild(source, isExternal));
}
