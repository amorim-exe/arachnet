import type JSZip from "jszip";
import { generateOpenApiSpec } from "./openapi.js";

// Python project generator (FastAPI)
export function generatePythonProject(folder: JSZip, graph: any) {
  const { nodes, edges } = graph;
  const openApiSpec = generateOpenApiSpec(graph);
  folder.file("openapi.json", JSON.stringify(openApiSpec, null, 2));
  
  folder.file("requirements.txt", "fastapi\nuvicorn\nsqlalchemy\npydantic\npython-dotenv");
  folder.file("main.py", `from fastapi import FastAPI\nfrom dotenv import load_dotenv\nimport os\n\nload_dotenv()\napp = FastAPI(title="Arachnet API")\n\n@app.get("/")\nasync def root():\n    return {"message": "Arachnet API Running"}`);
  
  const modelsFolder = folder.folder("models");
  const schemasFolder = folder.folder("schemas");

  nodes.filter((n: any) => n.type === 'model').forEach((node: any) => {
    const name = node.data.label;
    const fileName = name.toLowerCase();
    const fields = node.data.fields || [];

    // Pydantic Schema
    let schemaContent = `from pydantic import BaseModel\nfrom typing import Optional\n\nclass ${name}Base(BaseModel):\n`;
    if (fields.length === 0) {
      schemaContent += `    pass\n`;
    } else {
      fields.forEach((f: any) => {
        const pyType = f.type === 'String' ? 'str' : f.type === 'Number' ? 'float' : 'any';
        schemaContent += `    ${f.name}: ${f.required ? pyType : `Optional[${pyType}]`}\n`;
      });
    }
    schemaContent += `\nclass ${name}Create(${name}Base):\n    pass\n\nclass ${name}(${name}Base):\n    id: int\n\n    class Config:\n        orm_mode = True`;
    schemasFolder?.file(`${fileName}.py`, schemaContent);

    // SQLAlchemy Model
    let modelContent = `from sqlalchemy import Column, Integer, String, Float, Boolean\nfrom database import Base\n\nclass ${name}DB(Base):\n    __tablename__ = "${fileName}s"\n\n    id = Column(Integer, primary_key=True, index=True)\n`;
    fields.forEach((f: any) => {
      const saType = f.type === 'String' ? 'String' : f.type === 'Number' ? 'Float' : 'String';
      modelContent += `    ${f.name} = Column(${saType})\n`;
    });
    modelsFolder?.file(`${fileName}.py`, modelContent);
  });

  folder.file("database.py", `from sqlalchemy import create_engine\nfrom sqlalchemy.ext.declarative import declarative_base\nfrom sqlalchemy.orm import sessionmaker\n\nSQLALCHEMY_DATABASE_URL = "sqlite:///./arachnet.db"\nengine = create_engine(SQLALCHEMY_DATABASE_URL)\nSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)\nBase = declarative_base()`);
}
