import express from "express";
import Database from "better-sqlite3";
import { buildProjectZip, buildProjectFiles, generateOpenApiSpec, isGeneratorLanguage } from "../src/generators/index.js";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    graph_data TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`;

function openDatabase(dbPath: string) {
  try {
    const db = new Database(dbPath);
    db.exec(SCHEMA);
    return db;
  } catch (e) {
    console.error(`Could not open ${dbPath}, falling back to in-memory database`, e);
    const db = new Database(":memory:");
    db.exec(SCHEMA);
    return db;
  }
}

function safeFileName(name: unknown) {
  const cleaned = String(name || "").replace(/[^a-zA-Z0-9._-]/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || "arachnet-project";
}

export function createApp(dbPath: string) {
  const db = openDatabase(dbPath);
  const app = express();
  app.use(express.json({ limit: "50mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", environment: process.env.NODE_ENV });
  });

  app.post("/api/projects", (req, res) => {
    try {
      const { id, name, graphData } = req.body;
      db.prepare("INSERT OR REPLACE INTO projects (id, name, graph_data) VALUES (?, ?, ?)")
        .run(id, name, JSON.stringify(graphData));
      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Failed to save project" });
    }
  });

  app.get("/api/projects/:id", (req, res) => {
    try {
      const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(req.params.id) as any;
      if (!project) return res.status(404).json({ error: "Project not found" });
      res.json({ ...project, graph_data: JSON.parse(project.graph_data) });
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
