import type JSZip from "jszip";
import { generateOpenApiSpec } from "./openapi.js";

// Java project generator (Spring Boot)
export function generateJavaProject(folder: JSZip, graph: any) {
  const { nodes } = graph;
  const basePkg = "com.arachnet.api";
  const pkgPath = "src/main/java/com/arachnet/api";
  
  const openApiSpec = generateOpenApiSpec(graph);
  folder.file("openapi.json", JSON.stringify(openApiSpec, null, 2));
  
  folder.file("pom.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<project xmlns="http://maven.apache.org/POM/4.0.0">...</project>`);
  folder.file(`${pkgPath}/ApiApplication.java`, `package ${basePkg};\n\nimport org.springframework.boot.SpringApplication;\nimport org.springframework.boot.autoconfigure.SpringBootApplication;\n\n@SpringBootApplication\npublic class ApiApplication {\n\tpublic static void main(String[] args) {\n\t\tSpringApplication.run(ApiApplication.class, args);\n\t}\n}`);

  const modelPkg = folder.folder(`${pkgPath}/models`);
  nodes.filter((n: any) => n.type === 'model').forEach((node: any) => {
    const name = node.data.label;
    const fields = node.data.fields || [];
    let content = `package ${basePkg}.models;\n\nimport jakarta.persistence.*;\nimport lombok.Data;\n\n@Entity\n@Data\npublic class ${name} {\n\t@Id\n\t@GeneratedValue(strategy = GenerationType.IDENTITY)\n\tprivate Long id;\n`;
    fields.forEach((f: any) => {
      const javaType = f.type === 'String' ? 'String' : f.type === 'Number' ? 'Double' : 'Object';
      content += `\tprivate ${javaType} ${f.name};\n`;
    });
    content += `}`;
    modelPkg?.file(`${name}.java`, content);
  });
}
