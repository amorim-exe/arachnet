/**
 * Node.js generator: Express + Mongoose, runnable out of the box.
 *
 * Output layout:
 *   src/server.js            connects to MongoDB, then starts listening
 *   src/app.js               Express app (exported for tests)
 *   src/config/              env + database
 *   src/models/              Mongoose models
 *   src/validators/          request body validation per model
 *   src/services/            data access + business rules
 *   src/controllers/         HTTP handlers
 *   src/routes/              routers (one per Route block)
 *   src/middlewares/         error handling, validation, auth, custom blocks
 *   tests/                   node:test + supertest smoke tests (no DB needed)
 */
import type JSZip from "jszip";
import { buildPlan, crudHandlerNames, type ApiPlan, type PlanController, type PlanEndpoint, type PlanModel, type PlanRoute, type PlanService } from "./plan.js";
import { generateOpenApiSpecFromPlan } from "./openapi.js";
import { camelCase, jsString } from "./utils.js";

const MONGOOSE_TYPE: Record<string, string> = {
  String: "String", Number: "Number", Boolean: "Boolean", Date: "Date", ObjectId: "mongoose.Schema.Types.ObjectId",
};

const lines = (...parts: (string | false | null | undefined)[]) => parts.filter(p => p !== false && p != null).join("\n");

export function generateNodeProject(folder: JSZip, graph: any) {
  const plan = buildPlan(graph);
  const authModel = plan.auth.enabled ? (plan.auth.userModel ? plan.auth.userModel.name : "AuthUser") : null;
  const authModelFile = plan.auth.enabled ? (plan.auth.userModel ? plan.auth.userModel.fileName : "auth-user") : null;

  folder.file("openapi.json", JSON.stringify(generateOpenApiSpecFromPlan(plan), null, 2));
  folder.file("package.json", packageJson(plan));
  folder.file(".env.example", envExample(plan));
  folder.file(".gitignore", "node_modules/\n.env\ncoverage/\n");
  folder.file(".dockerignore", "node_modules\n.env\n.git\ncoverage\ntests\n");
  folder.file("Dockerfile", dockerfile());
  folder.file("docker-compose.yml", dockerCompose(plan));
  folder.file("README.md", readme(plan));

  folder.file("src/server.js", serverJs());
  folder.file("src/app.js", appJs(plan));
  folder.file("src/config/env.js", envJs(plan));
  folder.file("src/config/database.js", databaseJs());
  folder.file("src/utils/http-error.js", httpErrorJs());
  folder.file("src/middlewares/async-handler.js", asyncHandlerJs());
  folder.file("src/middlewares/error-handler.js", errorHandlerJs());
  folder.file("src/middlewares/validate.js", validateJs());

  for (const model of plan.models) {
    folder.file(`src/models/${model.fileName}.model.js`, modelJs(model, plan));
    folder.file(`src/validators/${model.fileName}.validator.js`, validatorJs(model));
  }
  for (const service of plan.services) folder.file(`src/services/${service.fileName}.service.js`, serviceJs(service));
  for (const controller of plan.controllers) folder.file(`src/controllers/${controller.fileName}.controller.js`, controllerJs(controller));
  for (const route of plan.routes) folder.file(`src/routes/${route.fileName}.routes.js`, routeJs(route));
  for (const mw of plan.middlewares) folder.file(`src/middlewares/${mw.fileName}.js`, customMiddlewareJs(mw.name, mw.description));

  if (authModel && authModelFile) {
    if (!plan.auth.userModel) folder.file("src/models/auth-user.model.js", authUserModelJs());
    folder.file("src/middlewares/auth.js", authMiddlewareJs());
    folder.file("src/controllers/jwt-auth.controller.js", authControllerJs(authModel, authModelFile, plan.auth.userModel));
    folder.file("src/routes/jwt-auth.routes.js", authRoutesJs(plan.auth.userModel));
  }

  folder.file("tests/app.test.js", testsJs(plan));
}

// ---------------------------------------------------------------- project files

function packageJson(plan: ApiPlan) {
  const dependencies: Record<string, string> = {
    cors: "^2.8.5",
    dotenv: "^16.4.5",
    express: "^4.21.2",
    helmet: "^8.0.0",
    mongoose: "^8.9.0",
    "swagger-ui-express": "^5.0.1",
  };
  if (plan.auth.enabled) {
    dependencies.bcryptjs = "^2.4.3";
    dependencies.jsonwebtoken = "^9.0.2";
  }
  return JSON.stringify({
    name: "arachnet-api",
    version: "1.0.0",
    private: true,
    main: "src/server.js",
    engines: { node: ">=20" },
    scripts: {
      start: "node src/server.js",
      dev: "node --watch src/server.js",
      test: "node --test tests/",
    },
    dependencies,
    devDependencies: { supertest: "^7.0.0" },
  }, null, 2) + "\n";
}

function envExample(plan: ApiPlan) {
  return lines(
    "PORT=3000",
    "MONGO_URI=mongodb://localhost:27017/arachnet",
    "# Comma-separated list of allowed origins, or * for any",
    "CORS_ORIGIN=*",
    plan.auth.enabled && "# Required in production. Generate one with: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"",
    plan.auth.enabled && "JWT_SECRET=change-me",
    plan.auth.enabled && "JWT_EXPIRES_IN=1d",
  ) + "\n";
}

function dockerfile() {
  return `FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY . .
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
`;
}

function dockerCompose(plan: ApiPlan) {
  return lines(
    "services:",
    "  api:",
    "    build: .",
    "    ports:",
    "      - \"3000:3000\"",
    "    environment:",
    "      PORT: 3000",
    "      MONGO_URI: mongodb://mongo:27017/arachnet",
    plan.auth.enabled && "      JWT_SECRET: ${JWT_SECRET:-change-me-in-production}",
    "    depends_on:",
    "      mongo:",
    "        condition: service_healthy",
    "  mongo:",
    "    image: mongo:7",
    "    ports:",
    "      - \"27017:27017\"",
    "    volumes:",
    "      - mongo-data:/data/db",
    "    healthcheck:",
    "      test: [\"CMD\", \"mongosh\", \"--quiet\", \"--eval\", \"db.adminCommand('ping')\"]",
    "      interval: 5s",
    "      timeout: 5s",
    "      retries: 10",
    "volumes:",
    "  mongo-data:",
  ) + "\n";
}

function readme(plan: ApiPlan) {
  const rows: string[] = ["| Method | Path | Description |", "| --- | --- | --- |", "| GET | /health | Health check |"];
  if (plan.auth.enabled) {
    rows.push("| POST | /auth/register | Create an account, returns a JWT |");
    rows.push("| POST | /auth/login | Returns a JWT |");
    rows.push("| GET | /auth/me | Current user (auth) |");
  }
  for (const route of plan.routes) {
    for (const ep of route.endpoints) {
      const desc = ep.action.kind === "stub" ? `${ep.name} (**not implemented**: ${ep.action.reason})`
        : ep.action.kind === "rule" ? `${ep.name} (business rule, see \`${ep.action.controller.fileName}.controller.js\`)`
        : ep.name;
      rows.push(`| ${ep.method} | ${ep.path} | ${desc}${route.protected ? " (auth)" : ""} |`);
    }
  }
  const todos = plan.routes.flatMap(r => r.endpoints).filter(e => e.action.kind !== "crud").length;
  return `# Arachnet Generated API

Express + MongoDB API generated by [Arachnet](https://github.com/).

## Run with Docker

\`\`\`bash
docker compose up --build
\`\`\`

The API is at http://localhost:3000 and the docs at http://localhost:3000/api-docs.

## Run locally

Requires Node.js 20+ and a MongoDB instance.

\`\`\`bash
cp .env.example .env
npm install
npm run dev
\`\`\`

## Test

\`\`\`bash
npm test
\`\`\`

The tests do not need a database.

## Endpoints

${rows.join("\n")}
${plan.auth.enabled ? "\nEndpoints marked (auth) need an `Authorization: Bearer <token>` header.\n" : ""}${todos ? `\n## Next steps\n\n${todos} endpoint(s) answer \`501 Not Implemented\` until you write their business logic. Search the code for \`TODO\`.\n` : ""}
## Structure

\`\`\`
src/
  app.js          Express app
  server.js       Entry point
  config/         Environment and database
  models/         Mongoose models
  validators/     Request validation
  services/       Data access and business rules
  controllers/    HTTP handlers
  routes/         Routers
  middlewares/    Errors, validation${plan.auth.enabled ? ", auth" : ""}
tests/            Smoke tests
\`\`\`
`;
}

// ---------------------------------------------------------------- core runtime

function serverJs() {
  return `const app = require('./app');
const env = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/database');

async function start() {
  await connectDatabase();
  const server = app.listen(env.port, () => {
    console.log('API running on http://localhost:' + env.port + ' (docs at /api-docs)');
  });

  const shutdown = (signal) => {
    console.log(signal + ' received, shutting down...');
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
`;
}

function appJs(plan: ApiPlan) {
  const globalMws = plan.middlewares.filter(m => m.global);
  return lines(
    "const express = require('express');",
    "const cors = require('cors');",
    "const helmet = require('helmet');",
    "const mongoose = require('mongoose');",
    "const swaggerUi = require('swagger-ui-express');",
    "const env = require('./config/env');",
    "const openApiSpec = require('../openapi.json');",
    "const HttpError = require('./utils/http-error');",
    "const errorHandler = require('./middlewares/error-handler');",
    ...globalMws.map(m => `const ${m.name} = require('./middlewares/${m.fileName}');`),
    plan.auth.enabled && "const jwtAuthRoutes = require('./routes/jwt-auth.routes');",
    ...plan.routes.map(r => `const ${camelCase(r.name)}Routes = require('./routes/${r.fileName}.routes');`),
    "",
    "const app = express();",
    "",
    "app.use(helmet({ contentSecurityPolicy: false })); // CSP off so Swagger UI can load",
    "app.use(cors({ origin: env.corsOrigin }));",
    "app.use(express.json({ limit: '1mb' }));",
    ...globalMws.map(m => `app.use(${m.name});`),
    "",
    "app.get('/', (req, res) => res.json({ name: 'Arachnet API', docs: '/api-docs' }));",
    "app.get('/health', (req, res) => {",
    "  const db = mongoose.connection.readyState === 1 ? 'up' : 'down';",
    "  res.status(db === 'up' ? 200 : 503).json({ status: db === 'up' ? 'ok' : 'degraded', db });",
    "});",
    "app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));",
    "",
    plan.auth.enabled && "app.use('/auth', jwtAuthRoutes);",
    ...plan.routes.map(r => `app.use(${camelCase(r.name)}Routes);`),
    "",
    "app.use((req, res, next) => next(new HttpError(404, 'Route not found: ' + req.method + ' ' + req.path)));",
    "app.use(errorHandler);",
    "",
    "module.exports = app;",
  ) + "\n";
}

function envJs(plan: ApiPlan) {
  return lines(
    "require('dotenv').config();",
    "",
    "const isProduction = process.env.NODE_ENV === 'production';",
    "",
    plan.auth.enabled && "if (isProduction && (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'change-me')) {",
    plan.auth.enabled && "  throw new Error('JWT_SECRET must be set in production');",
    plan.auth.enabled && "}",
    plan.auth.enabled && "",
    "const corsOrigin = process.env.CORS_ORIGIN && process.env.CORS_ORIGIN !== '*'",
    "  ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())",
    "  : '*';",
    "",
    "module.exports = {",
    "  isProduction,",
    "  port: Number(process.env.PORT) || 3000,",
    "  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/arachnet',",
    "  corsOrigin,",
    plan.auth.enabled && "  jwtSecret: process.env.JWT_SECRET || 'dev-only-insecure-secret',",
    plan.auth.enabled && "  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',",
    "};",
  ) + "\n";
}

function databaseJs() {
  return `const mongoose = require('mongoose');
const env = require('./env');

// Fail fast instead of queueing queries while the database is unreachable.
mongoose.set('bufferCommands', false);

async function connectDatabase() {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
  console.log('MongoDB connected');
}

async function disconnectDatabase() {
  await mongoose.disconnect();
}

module.exports = { connectDatabase, disconnectDatabase };
`;
}

function httpErrorJs() {
  return `class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

module.exports = HttpError;
`;
}

function asyncHandlerJs() {
  return `// Forwards errors from async handlers to the error middleware.
module.exports = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
`;
}

function errorHandlerJs() {
  return `const mongoose = require('mongoose');
const env = require('../config/env');

// eslint-disable-next-line no-unused-vars
module.exports = (err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message || 'Internal server error';
  let details = err.details;

  if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    message = 'Validation failed';
    details = Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k, v.message]));
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    message = 'Invalid ' + err.path + ': ' + JSON.stringify(err.value);
  } else if (err.code === 11000) {
    status = 409;
    message = 'Duplicate value for ' + Object.keys(err.keyValue || {}).join(', ');
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON body';
  } else if (err instanceof mongoose.Error && /initial connection|buffering|ECONNREFUSED/.test(err.message)) {
    status = 503;
    message = 'Database unavailable';
  }

  if (status >= 500) console.error(err);
  const body = { error: status >= 500 && env.isProduction ? 'Internal server error' : message };
  if (details !== undefined) body.details = details;
  res.status(status).json(body);
};
`;
}

function validateJs() {
  return `const HttpError = require('../utils/http-error');

const checks = {
  String: (v) => typeof v === 'string',
  Number: (v) => typeof v === 'number' && Number.isFinite(v),
  Boolean: (v) => typeof v === 'boolean',
  Date: (v) => (typeof v === 'string' || typeof v === 'number') && !Number.isNaN(new Date(v).getTime()),
  ObjectId: (v) => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v),
};

/**
 * Validates req.body against { field: { type, required } } and keeps only known
 * fields, so clients cannot set fields that are not in the model.
 * With { partial: true } (updates) required fields may be omitted.
 */
module.exports = (schema, { partial = false } = {}) => (req, res, next) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
  if (!body) return next(new HttpError(400, 'Request body must be a JSON object'));

  const errors = {};
  const clean = {};
  for (const [field, rule] of Object.entries(schema)) {
    const value = body[field];
    if (value === undefined || value === null || value === '') {
      if (rule.required && !partial) errors[field] = 'is required';
      continue;
    }
    if (!checks[rule.type](value)) {
      errors[field] = 'must be a valid ' + rule.type;
      continue;
    }
    clean[field] = value;
  }

  if (Object.keys(errors).length) return next(new HttpError(400, 'Validation failed', errors));
  req.body = clean;
  next();
};
`;
}

// ---------------------------------------------------------------- per block

function refFor(fieldName: string, plan: ApiPlan): string | null {
  const base = fieldName.replace(/Id$/, "").toLowerCase();
  const m = plan.models.find(x => x.name.toLowerCase() === base);
  return m ? m.name : null;
}

function modelJs(model: PlanModel, plan: ApiPlan) {
  const fieldLines = model.fields.map(f => {
    const opts = [`type: ${MONGOOSE_TYPE[f.type]}`];
    if (f.required) opts.push("required: true");
    if (f.type === "String") opts.push("trim: true");
    if (f.type === "ObjectId") { const r = refFor(f.name, plan); if (r) opts.push(`ref: '${r}'`); }
    if (model.isAuthUser && f.name === "email") opts.push("lowercase: true", "unique: true");
    if (model.isAuthUser && f.name === "password") opts.push("select: false");
    return `    ${f.name}: { ${opts.join(", ")} },`;
  });
  return lines(
    "const mongoose = require('mongoose');",
    model.isAuthUser && "const bcrypt = require('bcryptjs');",
    "",
    `const ${model.name.charAt(0).toLowerCase() + model.name.slice(1)}Schema = new mongoose.Schema(`,
    "  {",
    ...fieldLines,
    "  },",
    "  {",
    "    timestamps: true,",
    "    toJSON: {",
    "      virtuals: true,",
    "      versionKey: false,",
    "      transform: (doc, ret) => {",
    "        delete ret._id;",
    model.isAuthUser && "        delete ret.password;",
    "        return ret;",
    "      },",
    "    },",
    "  },",
    ");",
    ...(model.isAuthUser ? [
      "",
      `${schemaVar(model)}.pre('save', async function hashPassword() {`,
      "  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 10);",
      "});",
      "",
      `${schemaVar(model)}.methods.comparePassword = function comparePassword(candidate) {`,
      "  return bcrypt.compare(candidate, this.password);",
      "};",
    ] : []),
    "",
    `module.exports = mongoose.model('${model.name}', ${schemaVar(model)});`,
  ) + "\n";
}

const schemaVar = (m: PlanModel) => `${m.name.charAt(0).toLowerCase() + m.name.slice(1)}Schema`;

function validatorJs(model: PlanModel) {
  const fields = model.fields.map(f => `  ${f.name}: { type: '${f.type}', required: ${f.required} },`);
  return lines(
    "const validate = require('../middlewares/validate');",
    "",
    "const schema = {",
    ...fields,
    "};",
    "",
    "module.exports = {",
    "  schema,",
    "  create: validate(schema),",
    "  update: validate(schema, { partial: true }),",
    "};",
  ) + "\n";
}

function serviceJs(service: PlanService) {
  const crud = service.models.flatMap(m => {
    const h = crudHandlerNames(m);
    return [
      `  async ${h.list}({ page = 1, limit = 20 } = {}) {`,
      "    const [data, total] = await Promise.all([",
      `      ${m.name}.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),`,
      `      ${m.name}.countDocuments(),`,
      "    ]);",
      "    return { data, page, limit, total };",
      "  },",
      "",
      `  async ${h.get}(id) {`,
      `    const doc = await ${m.name}.findById(id);`,
      `    if (!doc) throw new HttpError(404, '${m.name} not found');`,
      "    return doc;",
      "  },",
      "",
      `  async ${h.create}(data) {`,
      `    return ${m.name}.create(data);`,
      "  },",
      "",
      `  async ${h.update}(id, data) {`,
      `    const doc = await this.${h.get}(id);`,
      "    doc.set(data);",
      "    return doc.save(); // save() runs validators and hooks",
      "  },",
      "",
      `  async ${h.remove}(id) {`,
      `    const doc = await ${m.name}.findByIdAndDelete(id);`,
      `    if (!doc) throw new HttpError(404, '${m.name} not found');`,
      "  },",
      "",
    ];
  });
  const rules = service.rules.flatMap(r => [
    `  /**`,
    `   * Business rule: ${r.name}`,
    r.description ? `   * ${r.description.replace(/\*\//g, "* /")}` : null,
    `   * @param {{ body: object, params: object, query: object, user?: object }} input`,
    `   */`,
    `  // eslint-disable-next-line no-unused-vars`,
    `  async ${r.handler}(input) {`,
    `    // TODO: implement ${jsString(r.name)}`,
    `    throw new HttpError(501, 'Not implemented: ${jsString(r.name)}');`,
    "  },",
    "",
  ].filter((l): l is string => l !== null));
  return lines(
    "const HttpError = require('../utils/http-error');",
    ...service.models.map(m => `const ${m.name} = require('../models/${m.fileName}.model');`),
    "",
    `const ${camelCase(service.name)}Service = {`,
    ...crud,
    ...rules,
    "};",
    "",
    `module.exports = ${camelCase(service.name)}Service;`,
  ).replace(/\n\n};/, "\n};") + "\n";
}

function controllerJs(controller: PlanController) {
  const services = new Map<string, PlanService>();
  controller.models.forEach(m => services.set(m.service.id, m.service));
  controller.rules.forEach(r => r.service && services.set(r.service.id, r.service));
  const svc = (s: PlanService) => `${camelCase(s.name)}Service`;

  const crud = controller.models.flatMap(({ model, service }) => {
    const h = crudHandlerNames(model);
    return [
      `  ${h.list}: asyncHandler(async (req, res) => {`,
      "    const page = Math.max(1, parseInt(req.query.page, 10) || 1);",
      "    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));",
      `    res.json(await ${svc(service)}.${h.list}({ page, limit }));`,
      "  }),",
      "",
      `  ${h.get}: asyncHandler(async (req, res) => {`,
      `    res.json(await ${svc(service)}.${h.get}(idParam(req)));`,
      "  }),",
      "",
      `  ${h.create}: asyncHandler(async (req, res) => {`,
      `    res.status(201).json(await ${svc(service)}.${h.create}(req.body));`,
      "  }),",
      "",
      `  ${h.update}: asyncHandler(async (req, res) => {`,
      `    res.json(await ${svc(service)}.${h.update}(idParam(req), req.body));`,
      "  }),",
      "",
      `  ${h.remove}: asyncHandler(async (req, res) => {`,
      `    await ${svc(service)}.${h.remove}(idParam(req));`,
      "    res.status(204).end();",
      "  }),",
      "",
    ];
  });

  const rules = controller.rules.flatMap(r => {
    const serviceRule = r.serviceRule;
    const body = r.service && serviceRule
      ? [
        `    const result = await ${svc(r.service)}.${serviceRule.handler}({ body: req.body, params: req.params, query: req.query, user: req.user });`,
        "    res.json(result);",
      ]
      : [
        `    // TODO: implement ${jsString(r.name)}${r.description ? ` (${jsString(r.description)})` : ""}`,
        `    throw new HttpError(501, 'Not implemented: ${jsString(r.name)}');`,
      ];
    return [
      `  // Rule: ${r.name}${r.description ? ` - ${r.description.replace(/\r?\n/g, " ")}` : ""}`,
      `  ${r.handler}: asyncHandler(async (req, res) => {`,
      ...body,
      "  }),",
      "",
    ];
  });

  const usesHttpError = rules.some(l => l.includes("HttpError"));
  return lines(
    "const asyncHandler = require('../middlewares/async-handler');",
    usesHttpError && "const HttpError = require('../utils/http-error');",
    ...[...services.values()].map(s => `const ${svc(s)} = require('../services/${s.fileName}.service');`),
    "",
    controller.models.length > 0 && "// Uses :id, or the first path param when the route names it differently (e.g. :userId).",
    controller.models.length > 0 && "const idParam = (req) => req.params.id ?? Object.values(req.params)[0];",
    controller.models.length > 0 && "",
    `const ${camelCase(controller.name)}Controller = {`,
    ...crud,
    ...rules,
    "};",
    "",
    `module.exports = ${camelCase(controller.name)}Controller;`,
  ).replace(/\n\n};/, "\n};") + "\n";
}

function routeJs(route: PlanRoute) {
  const ctrl = (c: PlanController) => `${camelCase(c.name)}Controller`;
  const usedControllers = new Map<string, PlanController>();
  const usedValidators = new Map<string, PlanModel>();
  let needsHttpError = false;

  const endpointLines = route.endpoints.map((ep: PlanEndpoint) => {
    const chain: string[] = [];
    if (route.protected) chain.push("requireAuth");
    route.middlewares.forEach(m => chain.push(m.name));
    const a = ep.action;
    if (a.kind === "crud") {
      usedControllers.set(a.controller.id, a.controller);
      if (a.op === "create" || a.op === "update") {
        usedValidators.set(a.model.id, a.model);
        chain.push(`${camelCase(a.model.name)}Validator.${a.op}`);
      }
      chain.push(`${ctrl(a.controller)}.${crudHandlerNames(a.model)[a.op]}`);
    } else if (a.kind === "rule") {
      usedControllers.set(a.controller.id, a.controller);
      chain.push(`${ctrl(a.controller)}.${a.rule.handler}`);
    } else {
      needsHttpError = true;
      chain.push(`notImplemented('${jsString(a.reason)}')`);
    }
    return `router.${ep.method.toLowerCase()}('${jsString(ep.path)}', ${chain.join(", ")}); // ${ep.name.replace(/\r?\n/g, " ")}`;
  });

  return lines(
    "const express = require('express');",
    route.protected && "const { requireAuth } = require('../middlewares/auth');",
    ...route.middlewares.map(m => `const ${m.name} = require('../middlewares/${m.fileName}');`),
    needsHttpError && "const HttpError = require('../utils/http-error');",
    ...[...usedControllers.values()].map(c => `const ${ctrl(c)} = require('../controllers/${c.fileName}.controller');`),
    ...[...usedValidators.values()].map(m => `const ${camelCase(m.name)}Validator = require('../validators/${m.fileName}.validator');`),
    "",
    "const router = express.Router();",
    needsHttpError && "",
    needsHttpError && "// TODO: connect this route to a controller in Arachnet, or implement the handler here.",
    needsHttpError && "const notImplemented = (reason) => (req, res, next) => next(new HttpError(501, 'Not implemented: ' + reason));",
    "",
    ...endpointLines,
    "",
    "module.exports = router;",
  ) + "\n";
}

function customMiddlewareJs(name: string, description: string) {
  return lines(
    `// Middleware: ${name}`,
    description && `// ${description.replace(/\r?\n/g, " ")}`,
    `module.exports = function ${name}(req, res, next) {`,
    "  // TODO: add your logic here (call next() to continue, or next(err) to fail).",
    "  next();",
    "};",
  ) + "\n";
}

// ---------------------------------------------------------------- auth

function authUserModelJs() {
  return `const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const authUserSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform: (doc, ret) => {
        delete ret._id;
        delete ret.password;
        return ret;
      },
    },
  },
);

authUserSchema.pre('save', async function hashPassword() {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 10);
});

authUserSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model('AuthUser', authUserSchema);
`;
}

function authMiddlewareJs() {
  return `const jwt = require('jsonwebtoken');
const env = require('../config/env');
const HttpError = require('../utils/http-error');

function signToken(user) {
  return jwt.sign({ sub: String(user._id || user.id), email: user.email }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

// Requires "Authorization: Bearer <token>" and sets req.user = { id, email }.
function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) return next(new HttpError(401, 'Missing bearer token'));
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    req.user = { id: payload.sub, email: payload.email };
    next();
  } catch {
    next(new HttpError(401, 'Invalid or expired token'));
  }
}

module.exports = { requireAuth, signToken };
`;
}

function authControllerJs(modelName: string, modelFile: string, userModel: PlanModel | null) {
  return `const asyncHandler = require('../middlewares/async-handler');
const HttpError = require('../utils/http-error');
const { signToken } = require('../middlewares/auth');
const User = require('../models/${modelFile}.model'); // ${modelName}

const MIN_PASSWORD = 8;

const jwtAuthController = {
  register: asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    if (typeof email !== 'string' || !/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email)) {
      throw new HttpError(400, 'Validation failed', { email: 'must be a valid email' });
    }
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
      throw new HttpError(400, 'Validation failed', { password: 'must have at least ' + MIN_PASSWORD + ' characters' });
    }
    if (await User.exists({ email: email.toLowerCase() })) throw new HttpError(409, 'Email already registered');

    const user = await User.create(${userModel ? "req.body" : "{ email, password }"});
    res.status(201).json({ token: signToken(user), user });
  }),

  login: asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new HttpError(400, 'Email and password are required');
    }
    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
    if (!user || !(await user.comparePassword(password))) throw new HttpError(401, 'Invalid credentials');
    res.json({ token: signToken(user), user });
  }),

  me: asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id);
    if (!user) throw new HttpError(401, 'User no longer exists');
    res.json(user);
  }),
};

module.exports = jwtAuthController;
`;
}

function authRoutesJs(userModel: PlanModel | null) {
  return lines(
    "const express = require('express');",
    "const { requireAuth } = require('../middlewares/auth');",
    "const jwtAuthController = require('../controllers/jwt-auth.controller');",
    userModel && `const ${camelCase(userModel.name)}Validator = require('../validators/${userModel.fileName}.validator');`,
    "",
    "const router = express.Router();",
    "",
    `router.post('/register', ${userModel ? `${camelCase(userModel.name)}Validator.create, ` : ""}jwtAuthController.register);`,
    "router.post('/login', jwtAuthController.login);",
    "router.get('/me', requireAuth, jwtAuthController.me);",
    "",
    "module.exports = router;",
  ) + "\n";
}

// ---------------------------------------------------------------- tests

function testsJs(plan: ApiPlan) {
  const tests: string[] = [];

  tests.push(`test('GET /health answers', async () => {
  const res = await request(app).get('/health');
  // 503 is expected here: the tests run without a database.
  assert.ok([200, 503].includes(res.status));
  assert.ok(res.body.status);
});`);

  tests.push(`test('unknown routes return 404 JSON', async () => {
  const res = await request(app).get('/__does-not-exist__');
  assert.equal(res.status, 404);
  assert.ok(res.body.error);
});`);

  tests.push(`test('docs are served', async () => {
  const res = await request(app).get('/api-docs/');
  assert.equal(res.status, 200);
});`);

  // Validation runs before the database is touched, so it is testable without Mongo.
  for (const route of plan.routes) {
    if (route.protected) continue;
    const ep = route.endpoints.find(e => e.action.kind === "crud" && e.action.op === "create" && e.action.model.fields.some(f => f.required));
    if (!ep || ep.action.kind !== "crud") continue;
    const field = ep.action.model.fields.find(f => f.required)!;
    tests.push(`test('${ep.method} ${jsString(ep.path)} rejects a body without required fields', async () => {
  const res = await request(app).${ep.method.toLowerCase()}('${jsString(ep.path)}').send({});
  assert.equal(res.status, 400);
  assert.ok(res.body.details.${field.name});
});`);
  }

  if (plan.auth.enabled) {
    const protectedEp = plan.routes.filter(r => r.protected).flatMap(r => r.endpoints)[0];
    tests.push(`test('GET /auth/me requires a token', async () => {
  const res = await request(app).get('/auth/me');
  assert.equal(res.status, 401);
});`);
    if (protectedEp) {
      tests.push(`test('${protectedEp.method} ${jsString(protectedEp.path)} requires a token', async () => {
  const res = await request(app).${protectedEp.method.toLowerCase()}('${jsString(protectedEp.path.replace(/:[A-Za-z0-9_]+/g, "000000000000000000000000"))}');
  assert.equal(res.status, 401);
});`);
    }
  }

  return `const { test } = require('node:test');
const assert = require('node:assert');
const request = require('supertest');
const app = require('../src/app');

${tests.join("\n\n")}
`;
}
