import JSZip from "jszip";
import { generateNodeProject } from "./node.js";
import { generatePythonProject } from "./python.js";
import { generateGoProject } from "./go.js";
import { generateJavaProject } from "./java.js";
import { generateCSharpProject } from "./csharp.js";

export { generateOpenApiSpec } from "./openapi.js";

export const generators = {
  node: generateNodeProject,
  python: generatePythonProject,
  go: generateGoProject,
  java: generateJavaProject,
  csharp: generateCSharpProject,
} as const;

export type GeneratorLanguage = keyof typeof generators;

export function isGeneratorLanguage(value: unknown): value is GeneratorLanguage {
  return typeof value === "string" && value in generators;
}

/** Builds the generated project as a zip, with every file inside `rootName/`. */
export function buildProjectZip(graph: any, language: GeneratorLanguage, rootName: string) {
  const zip = new JSZip();
  const folder = zip.folder(rootName)!;
  generators[language](folder, graph);
  return { zip, folder };
}

/** Returns every generated file as { relativePath: content }. */
export async function buildProjectFiles(graph: any, language: GeneratorLanguage) {
  const { folder } = buildProjectZip(graph, language, "preview");
  const files: Record<string, string> = {};
  const pending: Promise<void>[] = [];
  folder.forEach((relativePath, file) => {
    if (!file.dir) pending.push(file.async("string").then((c) => { files[relativePath] = c; }));
  });
  await Promise.all(pending);
  return files;
}
