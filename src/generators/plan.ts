/**
 * Turns the raw canvas graph into a resolved "API plan": what models exist,
 * which service/controller handles each model, and what every endpoint does.
 * Generators and the OpenAPI spec both read this plan, so the docs always
 * describe what the generated code actually does.
 *
 * Canvas semantics (edges are undirected):
 *   model — service — controller — route
 *   auth — route        (route requires a valid JWT)
 *   middleware — route  (middleware runs before the route's handlers;
 *                        an unconnected middleware runs on every request)
 */
import { camelCase, getConnectedNodes, kebabCase, normalizePath, pascalCase, plural } from "./utils.js";

export type FieldType = "String" | "Number" | "Boolean" | "Date" | "ObjectId";
export type CrudOp = "list" | "get" | "create" | "update" | "remove";

export interface PlanField { name: string; type: FieldType; required: boolean }
export interface PlanModel {
  id: string; name: string; fileName: string; pluralName: string; resourcePath: string;
  fields: PlanField[];
  /** Set when this model doubles as the auth user (has email + password). */
  isAuthUser: boolean;
}
export interface PlanRule { handler: string; name: string; description: string }
export interface PlanService { id: string; name: string; fileName: string; models: PlanModel[]; rules: PlanRule[] }
export interface PlanControllerRule extends PlanRule {
  /** Service (and its rule method) this handler delegates to, if any. */
  service?: PlanService;
  serviceRule?: PlanRule;
}
export interface PlanController {
  id: string; name: string; fileName: string;
  /** Each model this controller serves, with the service that owns it. */
  models: { model: PlanModel; service: PlanService }[];
  rules: PlanControllerRule[];
}
export type EndpointAction =
  | { kind: "crud"; op: CrudOp; controller: PlanController; model: PlanModel }
  | { kind: "rule"; controller: PlanController; rule: PlanControllerRule }
  | { kind: "stub"; code: StubCode; reason: string };
export type StubCode = "no-controller" | "no-model" | "ambiguous-model" | "no-crud-op";
export interface PlanEndpoint {
  name: string; method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; path: string; action: EndpointAction;
  /** Index in the Route block's endpoint list; undefined for auto-generated REST endpoints. */
  sourceIndex?: number;
}
export interface PlanMiddleware { id: string; name: string; fileName: string; description: string; global: boolean }
export interface PlanRoute {
  id: string; name: string; fileName: string; protected: boolean;
  middlewares: PlanMiddleware[]; controllers: PlanController[]; endpoints: PlanEndpoint[];
}
export interface ApiPlan {
  models: PlanModel[]; services: PlanService[]; controllers: PlanController[];
  routes: PlanRoute[]; middlewares: PlanMiddleware[];
  auth: { enabled: boolean; userModel: PlanModel | null };
}

const FIELD_TYPES: FieldType[] = ["String", "Number", "Boolean", "Date", "ObjectId"];
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

/** Makes names unique within one namespace by appending 2, 3, ... */
function uniqueNamer() {
  const used = new Set<string>();
  return (name: string) => {
    let candidate = name;
    for (let i = 2; used.has(candidate.toLowerCase()); i++) candidate = `${name}${i}`;
    used.add(candidate.toLowerCase());
    return candidate;
  };
}

/** "handleRegister", "Register", "register user" -> "register" / "registeruser" for matching. */
function ruleKey(name: string) {
  return camelCase(name).toLowerCase().replace(/^handle/, "");
}

export function buildPlan(graph: any): ApiPlan {
  const nodes: any[] = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const edges: any[] = Array.isArray(graph?.edges) ? graph.edges : [];
  const connected = (id: string, type: string) => getConnectedNodes(id, edges, nodes, type);
  const label = (n: any) => n?.data?.label ?? "";

  // ---- models
  const modelName = uniqueNamer();
  modelName("AuthUser"); modelName("HttpError");
  const models = new Map<string, PlanModel>();
  for (const n of nodes.filter(n => n.type === "model")) {
    const name = modelName(pascalCase(label(n), "Model"));
    const fieldName = uniqueNamer();
    fieldName("id"); fieldName("_id"); fieldName("createdAt"); fieldName("updatedAt");
    const fields: PlanField[] = (n.data?.fields || [])
      .filter((f: any) => f && String(f.name || "").trim())
      .map((f: any) => ({
        name: fieldName(camelCase(f.name, "field")),
        type: FIELD_TYPES.includes(f.type) ? f.type : "String",
        required: !!f.required,
      }));
    const pluralName = plural(name);
    models.set(n.id, {
      id: n.id, name, fileName: kebabCase(name), pluralName,
      resourcePath: `/${kebabCase(pluralName)}`, fields, isAuthUser: false,
    });
  }

  // ---- services
  const serviceName = uniqueNamer();
  const services = new Map<string, PlanService>();
  for (const n of nodes.filter(n => n.type === "service")) {
    const name = serviceName(pascalCase(label(n), "App").replace(/Service$/, "") || "App");
    const ruleName = uniqueNamer();
    const rules = (n.data?.rules || [])
      .filter((r: any) => r && String(r.name || "").trim())
      .map((r: any) => ({ handler: ruleName(camelCase(r.name, "rule")), name: r.name, description: r.description || "" }));
    services.set(n.id, {
      id: n.id, name, fileName: kebabCase(name),
      models: connected(n.id, "model").map(m => models.get(m.id)!).filter(Boolean),
      rules,
    });
  }

  // ---- controllers
  const controllerName = uniqueNamer();
  controllerName("JwtAuth");
  const controllers = new Map<string, PlanController>();
  for (const n of nodes.filter(n => n.type === "controller")) {
    const name = controllerName(pascalCase(label(n), "App").replace(/Controller$/, "") || "App");
    const ctrlServices = connected(n.id, "service").map(s => services.get(s.id)!).filter(Boolean);

    const ctrlModels: PlanController["models"] = [];
    for (const service of ctrlServices) {
      for (const model of service.models) {
        if (!ctrlModels.some(m => m.model.id === model.id)) ctrlModels.push({ model, service });
      }
    }

    // Handler names must not collide with the generated CRUD handler names.
    const handlerName = uniqueNamer();
    for (const { model } of ctrlModels) {
      for (const h of Object.values(crudHandlerNames(model))) handlerName(h);
    }
    const rules: PlanControllerRule[] = [];
    const seen = new Set<string>();
    // Own rules first; one that matches a service rule ("handleRegister" ~ "Register") delegates to it.
    for (const r of n.data?.rules || []) {
      if (!r || !String(r.name || "").trim()) continue;
      const key = ruleKey(r.name);
      if (seen.has(key)) continue;
      seen.add(key);
      let delegate: { service: PlanService; rule: PlanRule } | undefined;
      for (const s of ctrlServices) {
        const match = s.rules.find(sr => ruleKey(sr.name) === key);
        if (match) { delegate = { service: s, rule: match }; break; }
      }
      rules.push({
        handler: handlerName(camelCase(r.name, "rule")), name: r.name,
        description: r.description || delegate?.rule.description || "",
        service: delegate?.service, serviceRule: delegate?.rule,
      });
    }
    // Every service rule not already covered gets a handler too.
    for (const s of ctrlServices) {
      for (const sr of s.rules) {
        const key = ruleKey(sr.name);
        if (seen.has(key)) continue;
        seen.add(key);
        rules.push({ handler: handlerName(sr.handler), name: sr.name, description: sr.description, service: s, serviceRule: sr });
      }
    }
    controllers.set(n.id, { id: n.id, name, fileName: kebabCase(name), models: ctrlModels, rules });
  }

  // ---- middlewares
  const mwName = uniqueNamer();
  for (const reserved of ["auth", "errorHandler", "validate", "asyncHandler", "app", "env", "cors", "helmet",
    "express", "mongoose", "swaggerUi", "openApiSpec", "router", "requireAuth", "notImplemented", "HttpError"]) mwName(reserved);
  const middlewares = new Map<string, PlanMiddleware>();
  for (const n of nodes.filter(n => n.type === "middleware")) {
    const name = mwName(camelCase(label(n), "middleware"));
    middlewares.set(n.id, {
      id: n.id, name, fileName: kebabCase(name), description: n.data?.description || "",
      global: connected(n.id, "route").length === 0,
    });
  }

  // ---- auth
  const authEnabled = nodes.some(n => n.type === "auth");
  let userModel: PlanModel | null = null;
  if (authEnabled) {
    const candidates = [...models.values()].filter(m =>
      m.fields.some(f => f.name === "email") && m.fields.some(f => f.name === "password"));
    userModel = candidates.find(m => m.name === "User") || candidates[0] || null;
    if (userModel) userModel.isAuthUser = true;
  }

  // ---- routes
  const routeName = uniqueNamer();
  routeName("JwtAuth");
  const routes: PlanRoute[] = [];
  for (const n of nodes.filter(n => n.type === "route")) {
    const name = routeName(pascalCase(label(n), "Api").replace(/Routes?$/, "") || "Api");
    const routeControllers = connected(n.id, "controller").map(c => controllers.get(c.id)!).filter(Boolean);
    const route: PlanRoute = {
      id: n.id, name, fileName: kebabCase(name),
      protected: connected(n.id, "auth").length > 0,
      middlewares: connected(n.id, "middleware").map(m => middlewares.get(m.id)!).filter(Boolean),
      controllers: routeControllers,
      endpoints: [],
    };

    const allEndpoints: any[] = Array.isArray(n.data?.endpoints) ? n.data.endpoints : [];
    const isUsable = (e: any) => e && String(e.path || "").trim();
    const rawEndpoints = allEndpoints.filter(isUsable);
    const seenEndpoint = new Set<string>();
    for (const [sourceIndex, ep] of allEndpoints.entries()) {
      if (!isUsable(ep)) continue;
      const method = METHODS.includes(String(ep.method).toUpperCase() as any)
        ? String(ep.method).toUpperCase() as PlanEndpoint["method"] : "GET";
      const path = normalizePath(ep.path);
      const key = `${method} ${path}`;
      if (seenEndpoint.has(key)) continue;
      seenEndpoint.add(key);
      route.endpoints.push({ name: ep.name || key, method, path, sourceIndex, action: resolveAction(ep.name, method, path, routeControllers) });
    }

    // A route with controllers but no endpoints exposes standard REST for every model.
    if (rawEndpoints.length === 0) {
      for (const controller of routeControllers) {
        for (const { model } of controller.models) {
          route.endpoints.push(...restEndpoints(model, controller));
        }
      }
    }
    routes.push(route);
  }

  return {
    models: [...models.values()], services: [...services.values()], controllers: [...controllers.values()],
    routes, middlewares: [...middlewares.values()],
    auth: { enabled: authEnabled, userModel },
  };
}

export function crudHandlerNames(model: PlanModel): Record<CrudOp, string> {
  return {
    list: `list${model.pluralName}`,
    get: `get${model.name}`,
    create: `create${model.name}`,
    update: `update${model.name}`,
    remove: `delete${model.name}`,
  };
}

function restEndpoints(model: PlanModel, controller: PlanController): PlanEndpoint[] {
  const base = model.resourcePath;
  const e = (method: PlanEndpoint["method"], path: string, op: CrudOp, name: string): PlanEndpoint =>
    ({ name, method, path, action: { kind: "crud", op, controller, model } });
  return [
    e("GET", base, "list", `List ${model.pluralName}`),
    e("GET", `${base}/:id`, "get", `Get ${model.name}`),
    e("POST", base, "create", `Create ${model.name}`),
    e("PUT", `${base}/:id`, "update", `Update ${model.name}`),
    e("DELETE", `${base}/:id`, "remove", `Delete ${model.name}`),
  ];
}

function resolveAction(name: string, method: PlanEndpoint["method"], path: string, ctrls: PlanController[]): EndpointAction {
  if (ctrls.length === 0) return { kind: "stub", code: "no-controller", reason: "Route is not connected to a controller" };

  // 1. Endpoint named after a rule ("Login" -> controller rule "login" / "handleLogin").
  const key = ruleKey(name || "");
  if (key) {
    for (const controller of ctrls) {
      const rule = controller.rules.find(r => ruleKey(r.name) === key || ruleKey(r.handler) === key);
      if (rule) return { kind: "rule", controller, rule };
    }
  }

  // 2. CRUD on the model the path refers to ("/products/:id" -> Product).
  const all = ctrls.flatMap(c => c.models.map(m => ({ controller: c, model: m.model })));
  if (all.length === 0) return { kind: "stub", code: "no-model", reason: "Controller has no service/model connected" };
  const segments = path.split("/").filter(s => s && !s.startsWith(":")).map(s => s.toLowerCase());
  const matches = (m: PlanModel) => {
    const names = [m.name, m.pluralName].flatMap(n => [n.toLowerCase(), kebabCase(n)]);
    return segments.some(s => names.includes(s));
  };
  const target = all.find(x => matches(x.model)) || (all.length === 1 && segments.length <= 1 ? all[0] : undefined);
  if (!target) return { kind: "stub", code: "ambiguous-model", reason: `Could not tell which model "${path}" refers to` };

  const hasParam = /\/:[A-Za-z0-9_]+/.test(path);
  const op: CrudOp | undefined =
    method === "GET" ? (hasParam ? "get" : "list")
    : method === "POST" ? (hasParam ? undefined : "create")
    : method === "PUT" || method === "PATCH" ? (hasParam ? "update" : undefined)
    : hasParam ? "remove" : undefined;
  if (!op) return { kind: "stub", code: "no-crud-op", reason: `${method} ${path} has no matching CRUD operation` };
  return { kind: "crud", op, controller: target.controller, model: target.model };
}
