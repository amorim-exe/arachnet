import express from "express";
import { createStore } from "./store.js";
import { buildProjectZip, buildProjectFiles, generateOpenApiSpec, isGeneratorLanguage } from "../src/generators/index.js";

function safeFileName(name: unknown) {
  const cleaned = String(name || "").replace(/[^a-zA-Z0-9._-]/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || "arachnet-project";
}

export function createApp(dbPath: string) {
  const storeReady = createStore(dbPath);
  storeReady.then(s => console.log(`Project storage: ${s.kind}`), e => console.error("Project storage failed to start", e));
  const app = express();
  app.use(express.json({ limit: "50mb" }));

  app.get("/api/health", async (_req, res) => {
    const store = await storeReady.catch(() => null);
    res.json({ status: "ok", environment: process.env.NODE_ENV, storage: store?.kind ?? "unavailable" });
  });

  app.post("/api/projects", async (req, res) => {
    const { id, name, graphData } = req.body || {};
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) return res.status(400).json({ error: "Invalid project id" });
    if (typeof name !== "string" || !name.trim() || name.length > 200) return res.status(400).json({ error: "Invalid project name" });
    if (!graphData || typeof graphData !== "object" || !Array.isArray(graphData.nodes) || !Array.isArray(graphData.edges)) {
      return res.status(400).json({ error: "graphData must have nodes and edges arrays" });
    }
    try {
      await (await storeReady).save({ id, name: name.trim(), graphData });
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Failed to save project" });
    }
  });

  app.get("/api/projects/:id", async (req, res) => {
    try {
      const project = await (await storeReady).get(req.params.id);
      if (!project) return res.status(404).json({ error: "Project not found" });
      res.json(project);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Failed to load project" });
    }
  });

  app.post("/api/generate", async (req, res) => {
    const { graph, language, projectName } = req.body;
    if (!isGeneratorLanguage(language)) return res.status(400).json({ error: `Unsupported language: ${language}` });
    try {
      const fileName = safeFileName(projectName);
      const { zip } = buildProjectZip(graph, language, fileName);
      const content = await zip.generateAsync({ type: "nodebuffer" });
      res.set("Content-Type", "application/zip");
      res.set("Content-Disposition", `attachment; filename=${fileName}.zip`);
      res.send(content);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to generate code" });
    }
  });

  app.post("/api/preview", async (req, res) => {
    const { graph, language } = req.body;
    if (!isGeneratorLanguage(language)) return res.status(400).json({ error: `Unsupported language: ${language}` });
    try {
      res.json({ files: await buildProjectFiles(graph, language) });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to generate preview" });
    }
  });

  app.post("/api/openapi", (req, res) => {
    try {
      res.json(generateOpenApiSpec(req.body.graph));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Failed to generate OpenAPI spec" });
    }
  });

  return app;
}
