import type JSZip from "jszip";
import { generateOpenApiSpec } from "./openapi.js";

// C# project generator (.NET Entity Framework)
export function generateCSharpProject(folder: JSZip, graph: any) {
  const { nodes } = graph;
  const projectName = "ArachnetApi";
  
  const openApiSpec = generateOpenApiSpec(graph);
  folder.file("openapi.json", JSON.stringify(openApiSpec, null, 2));
  
  folder.file(`${projectName}.csproj`, `<Project Sdk="Microsoft.NET.Sdk.Web">\n  <PropertyGroup>\n    <TargetFramework>net8.0</TargetFramework>\n    <Nullable>enable</Nullable>\n    <ImplicitUsings>enable</ImplicitUsings>\n  </PropertyGroup>\n  <ItemGroup>\n    <PackageReference Include="Microsoft.EntityFrameworkCore" Version="8.0.0" />\n    <PackageReference Include="Microsoft.EntityFrameworkCore.SqlServer" Version="8.0.0" />\n    <PackageReference Include="Microsoft.EntityFrameworkCore.Tools" Version="8.0.0" />\n    <PackageReference Include="Swashbuckle.AspNetCore" Version="6.5.0" />\n  </ItemGroup>\n</project>`);
  
  folder.file("Program.cs", `var builder = WebApplication.CreateBuilder(args);\nbuilder.Services.AddControllers();\nbuilder.Services.AddEndpointsApiExplorer();\nbuilder.Services.AddSwaggerGen();\n\nvar app = builder.Build();\nif (app.Environment.IsDevelopment()) {\n    app.UseSwagger();\n    app.UseSwaggerUI();\n}\napp.UseAuthorization();\napp.MapControllers();\napp.Run();`);

  const modelsFolder = folder.folder("Models");
  const controllersFolder = folder.folder("Controllers");

  nodes.forEach((node: any) => {
    const name = node.data.label;
    if (node.type === 'model') {
      const fields = node.data.fields || [];
      let content = `namespace ${projectName}.Models;\n\npublic class ${name}\n{\n    public int Id { get; set; }\n`;
      fields.forEach((f: any) => {
        const csType = f.type === 'String' ? 'string' : f.type === 'Number' ? 'double' : 'object';
        content += `    public ${csType} ${f.name} { get; set; } = default!;\n`;
      });
      content += `}`;
      modelsFolder?.file(`${name}.cs`, content);
    }

    if (node.type === 'controller') {
      const rules = node.data.rules || [];
      let content = `using Microsoft.AspNetCore.Mvc;\nusing ${projectName}.Models;\n\nnamespace ${projectName}.Controllers;\n\n[ApiController]\n[Route("[controller]")]\npublic class ${name}Controller : ControllerBase\n{\n`;
      rules.forEach((rule: any) => {
        content += `    [HttpGet("${rule.name.replace(/\s+/g, '')}")]\n    public IActionResult ${rule.name.replace(/\s+/g, '')}()\n    {\n        // ${rule.description}\n        return Ok(new { message = "Rule ${rule.name} executed" });\n    }\n`;
      });
      content += `}`;
      controllersFolder?.file(`${name}Controller.cs`, content);
    }

    if (node.type === 'route') {
      const endpoints = node.data.endpoints || [];
      let content = `using Microsoft.AspNetCore.Mvc;\n\nnamespace ${projectName}.Controllers;\n\n[ApiController]\n[Route("${name.toLowerCase()}")]\npublic class ${name}Controller : ControllerBase\n{\n`;
      endpoints.forEach((ep: any) => {
        const methodAttr = ep.method === 'GET' ? 'HttpGet' : ep.method === 'POST' ? 'HttpPost' : ep.method === 'PUT' ? 'HttpPut' : 'HttpDelete';
        content += `    [${methodAttr}("${ep.path.replace(/^\//, '')}")]\n    public IActionResult ${ep.name}()\n    {\n        return Ok(new { message = "${ep.name} endpoint" });\n    }\n`;
      });
      content += `}`;
      controllersFolder?.file(`${name}RoutesController.cs`, content);
    }
  });
}
