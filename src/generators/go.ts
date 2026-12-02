import type JSZip from "jszip";
import { generateOpenApiSpec } from "./openapi.js";

// Go project generator (Gin)
export function generateGoProject(folder: JSZip, graph: any) {
  const { nodes } = graph;
  const openApiSpec = generateOpenApiSpec(graph);
  folder.file("openapi.json", JSON.stringify(openApiSpec, null, 2));
  
  folder.file("go.mod", `module arachnet-api\n\ngo 1.21\n\nrequire github.com/gin-gonic/gin v1.9.1`);
  folder.file("main.go", `package main\n\nimport "github.com/gin-gonic/gin"\n\nfunc main() {\n\tr := gin.Default()\n\tr.GET("/", func(c *gin.Context) {\n\t\tc.JSON(200, gin.H{"message": "Arachnet API Running"})\n\t})\n\tr.Run(":3000")\n}`);
  
  const modelsFolder = folder.folder("models");
  nodes.filter((n: any) => n.type === 'model').forEach((node: any) => {
    const name = node.data.label;
    const fields = node.data.fields || [];
    let content = `package models\n\ntype ${name} struct {\n\tID uint \`json:"id"\`\n`;
    fields.forEach((f: any) => {
      const goType = f.type === 'String' ? 'string' : f.type === 'Number' ? 'float64' : 'interface{}';
      content += `\t${f.name.charAt(0).toUpperCase() + f.name.slice(1)} ${goType} \`json:"${f.name}"\`\n`;
    });
    content += `}`;
    modelsFolder?.file(`${name.toLowerCase()}.go`, content);
  });
}
