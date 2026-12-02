/**
 * What the code generator will do with each block, in words the canvas can show.
 * Built from the same plan the generators use, so the UI never disagrees with
 * the generated code.
 */
import { buildPlan, crudHandlerNames, type PlanEndpoint, type StubCode } from "./plan.js";

export type Lang = "en" | "pt";
export type EndpointBadgeKind = "crud" | "rule" | "stub";
export interface EndpointBadge {
  kind: EndpointBadgeKind;
  /** Short text for the badge, e.g. "List Product". */
  label: string;
  /** Longer explanation for tooltips and the properties panel. */
  detail: string;
}
export interface NodeNote { level: "warning" | "info"; message: string }
export interface NodeInsight {
  notes: NodeNote[];
  /** Route blocks: badge per entry of data.endpoints (same index), null for ignored entries. */
  endpointBadges?: (EndpointBadge | null)[];
  /** Route blocks without endpoints: the REST endpoints that will be generated. */
  autoEndpoints?: { method: string; path: string; badge: EndpointBadge }[];
  protected?: boolean;
}

const text = {
  en: {
    list: (m: string) => `List ${m}`, get: (m: string) => `Get ${m}`, create: (m: string) => `Create ${m}`,
    update: (m: string) => `Update ${m}`, remove: (m: string) => `Delete ${m}`,
    crudDetail: (op: string, m: string) => `Generated CRUD: ${op} on ${m}, with validation and error handling.`,
    rule: (r: string) => `Rule: ${r}`,
    ruleDetail: (r: string) => `Calls business rule "${r}". It answers 501 until you write its logic in the generated code.`,
    stub: "501",
    stubs: {
      "no-controller": "Route is not connected to a controller.",
      "no-model": "The controller has no service with a model connected.",
      "ambiguous-model": "Could not tell which model this path refers to. Use the model name in the path (e.g. /products) or name the endpoint after a rule.",
      "no-crud-op": "This method/path combination has no CRUD meaning (e.g. DELETE needs /:id). Name the endpoint after a rule instead.",
    } as Record<StubCode, string>,
    emptyPath: "Empty path: this endpoint is ignored.",
    duplicate: "Duplicate method + path: this endpoint is ignored.",
    routeNoController: "Not connected to a controller: every endpoint will answer 501.",
    routeStubs: (n: number) => `${n} endpoint(s) will answer 501 Not Implemented.`,
    routeAuto: "No endpoints defined: standard REST endpoints are generated for each model.",
    routeEmpty: "No endpoints and no controller: this route generates nothing.",
    routeProtected: "Protected by Auth: requests need a JWT.",
    modelNoService: "Not connected to a service: no endpoints use this model.",
    modelAuthUser: "Used by Auth for /auth/register and /auth/login. Passwords are stored hashed and never returned.",
    modelNoFields: "No fields defined.",
    serviceEmpty: "No model and no rules connected: this service does nothing.",
    serviceNoController: "Not connected to a controller: no route can reach it.",
    controllerNoService: "Not connected to a service: it has nothing to call.",
    controllerNoRoute: "Not connected to a route: no endpoint uses it.",
    authNoRoute: "Not protecting any route. /auth/register, /auth/login and /auth/me are still generated.",
    authOk: (n: number) => `Protects ${n} route(s) with JWT. Also generates /auth/register, /auth/login and /auth/me.`,
    authNoUser: "No model with email + password fields: a built-in user model will be generated.",
    mwGlobal: "Not connected to a route: runs on every request.",
    mwRoutes: (n: number) => `Runs before the endpoints of ${n} route(s).`,
    database: "The generated Node code uses MongoDB (via Docker Compose).",
  },
  pt: {
    list: (m: string) => `Listar ${m}`, get: (m: string) => `Buscar ${m}`, create: (m: string) => `Criar ${m}`,
    update: (m: string) => `Atualizar ${m}`, remove: (m: string) => `Excluir ${m}`,
    crudDetail: (op: string, m: string) => `CRUD gerado: ${op} em ${m}, com validação e tratamento de erros.`,
    rule: (r: string) => `Regra: ${r}`,
    ruleDetail: (r: string) => `Chama a regra de negócio "${r}". Responde 501 até você escrever a lógica no código gerado.`,
    stub: "501",
    stubs: {
      "no-controller": "A rota não está ligada a um controller.",
      "no-model": "O controller não tem um service com model ligado.",
      "ambiguous-model": "Não deu para saber a qual model este caminho se refere. Use o nome do model no caminho (ex.: /products) ou dê ao endpoint o nome de uma regra.",
      "no-crud-op": "Essa combinação de método e caminho não corresponde a um CRUD (ex.: DELETE precisa de /:id). Dê ao endpoint o nome de uma regra.",
    } as Record<StubCode, string>,
    emptyPath: "Caminho vazio: este endpoint é ignorado.",
    duplicate: "Método + caminho repetidos: este endpoint é ignorado.",
    routeNoController: "Sem controller ligado: todos os endpoints vão responder 501.",
    routeStubs: (n: number) => `${n} endpoint(s) vão responder 501 Not Implemented.`,
    routeAuto: "Sem endpoints definidos: os endpoints REST padrão são gerados para cada model.",
    routeEmpty: "Sem endpoints e sem controller: esta rota não gera nada.",
    routeProtected: "Protegida por Auth: as requisições precisam de JWT.",
    modelNoService: "Sem service ligado: nenhum endpoint usa este model.",
    modelAuthUser: "Usado pelo Auth em /auth/register e /auth/login. As senhas são guardadas com hash e nunca são retornadas.",
    modelNoFields: "Nenhum campo definido.",
    serviceEmpty: "Sem model e sem regras: este service não faz nada.",
    serviceNoController: "Sem controller ligado: nenhuma rota chega até ele.",
    controllerNoService: "Sem service ligado: não tem o que chamar.",
    controllerNoRoute: "Sem rota ligada: nenhum endpoint usa este controller.",
    authNoRoute: "Não protege nenhuma rota. /auth/register, /auth/login e /auth/me são gerados mesmo assim.",
    authOk: (n: number) => `Protege ${n} rota(s) com JWT. Também gera /auth/register, /auth/login e /auth/me.`,
    authNoUser: "Nenhum model com campos email + password: um model de usuário próprio será gerado.",
    mwGlobal: "Sem rota ligada: roda em todas as requisições.",
    mwRoutes: (n: number) => `Roda antes dos endpoints de ${n} rota(s).`,
    database: "O código Node gerado usa MongoDB (via Docker Compose).",
  },
};

function badgeFor(ep: PlanEndpoint, t: typeof text.en): EndpointBadge {
  const a = ep.action;
  if (a.kind === "crud") {
    const m = a.op === "list" ? a.model.pluralName : a.model.name;
    return { kind: "crud", label: t[a.op](m), detail: t.crudDetail(crudHandlerNames(a.model)[a.op], a.model.name) };
  }
  if (a.kind === "rule") return { kind: "rule", label: t.rule(a.rule.name), detail: t.ruleDetail(a.rule.name) };
  return { kind: "stub", label: t.stub, detail: t.stubs[a.code] };
}

export function computeInsights(nodes: any[], edges: any[], lang: Lang = "en"): Map<string, NodeInsight> {
  const t = text[lang] || text.en;
  const plan = buildPlan({ nodes, edges });
  const result = new Map<string, NodeInsight>();
  const neighbors = (id: string, type: string) => {
    const ids = edges.filter(e => e.source === id || e.target === id).map(e => (e.source === id ? e.target : e.source));
    return nodes.filter(n => ids.includes(n.id) && n.type === type);
  };
  const warn = (message: string): NodeNote => ({ level: "warning", message });
  const info = (message: string): NodeNote => ({ level: "info", message });

  for (const route of plan.routes) {
    const node = nodes.find(n => n.id === route.id);
    const raw: any[] = Array.isArray(node?.data?.endpoints) ? node.data.endpoints : [];
    const badges: (EndpointBadge | null)[] = raw.map((e: any) =>
      String(e?.path || "").trim() ? { kind: "stub", label: "—", detail: t.duplicate } : { kind: "stub", label: "—", detail: t.emptyPath });
    const auto: NodeInsight["autoEndpoints"] = [];
    for (const ep of route.endpoints) {
      if (ep.sourceIndex === undefined) auto.push({ method: ep.method, path: ep.path, badge: badgeFor(ep, t) });
      else badges[ep.sourceIndex] = badgeFor(ep, t);
    }

    const notes: NodeNote[] = [];
    const stubs = badges.filter(b => b?.kind === "stub").length;
    if (route.controllers.length === 0 && raw.length > 0) notes.push(warn(t.routeNoController));
    else if (stubs > 0) notes.push(warn(t.routeStubs(stubs)));
    if (raw.length === 0) notes.push(auto.length ? info(t.routeAuto) : warn(t.routeEmpty));
    if (route.protected) notes.push(info(t.routeProtected));
    result.set(route.id, { notes, endpointBadges: badges, autoEndpoints: auto, protected: route.protected });
  }

  for (const model of plan.models) {
    const notes: NodeNote[] = [];
    if (model.isAuthUser) notes.push(info(t.modelAuthUser));
    else if (!plan.services.some(s => s.models.some(m => m.id === model.id))) notes.push(warn(t.modelNoService));
    if (model.fields.length === 0) notes.push(warn(t.modelNoFields));
    result.set(model.id, { notes });
  }

  for (const service of plan.services) {
    const notes: NodeNote[] = [];
    if (service.models.length === 0 && service.rules.length === 0) notes.push(warn(t.serviceEmpty));
    if (neighbors(service.id, "controller").length === 0) notes.push(warn(t.serviceNoController));
    result.set(service.id, { notes });
  }

  for (const controller of plan.controllers) {
    const notes: NodeNote[] = [];
    if (neighbors(controller.id, "service").length === 0) notes.push(warn(t.controllerNoService));
    if (neighbors(controller.id, "route").length === 0) notes.push(warn(t.controllerNoRoute));
    result.set(controller.id, { notes });
  }

  for (const n of nodes) {
    if (n.type === "auth") {
      const routes = neighbors(n.id, "route").length;
      const notes = [routes ? info(t.authOk(routes)) : warn(t.authNoRoute)];
      if (!plan.auth.userModel) notes.push(info(t.authNoUser));
      result.set(n.id, { notes });
    } else if (n.type === "middleware") {
      const routes = neighbors(n.id, "route").length;
      result.set(n.id, { notes: [info(routes ? t.mwRoutes(routes) : t.mwGlobal)] });
    } else if (n.type === "database") {
      result.set(n.id, { notes: [info(t.database)] });
    }
  }
  return result;
}
