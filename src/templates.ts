/**
 * Ready-made architectures for the template gallery.
 *
 * Each template is declared compactly (blocks + links by label) and laid out
 * automatically in columns: models -> services -> controllers -> routes -> auth/middleware.
 * Every template must generate with no canvas warnings and a runnable API
 * (checked by scripts/check-templates.ts).
 */
import type { Edge, Node } from '@xyflow/react';

type Lang = 'en' | 'pt';
type Text = Record<Lang, string>;
type BlockType = 'model' | 'service' | 'controller' | 'route' | 'auth' | 'middleware' | 'database';
type FieldType = 'String' | 'Number' | 'Boolean' | 'Date' | 'ObjectId';

interface BlockSpec {
  type: BlockType;
  label: string;
  /** "name:Type" with a trailing "!" for required, e.g. "title:String!" */
  fields?: string[];
  rules?: [name: string, description: string][];
  /** "METHOD /path Name" */
  endpoints?: string[];
  description?: string;
}

export interface Template {
  id: string;
  accent: 'blue' | 'emerald' | 'purple' | 'orange' | 'cyan' | 'slate';
  title: Text;
  description: Text;
  tags: Text[];
  build: () => { nodes: Node[]; edges: Edge[] };
}

const COLUMN: Record<BlockType, number> = { model: 0, service: 1, controller: 2, route: 3, auth: 4, middleware: 4, database: 4 };
const X_GAP = 300;
const Y_GAP = 190;

function graph(blocks: BlockSpec[], links: [string, string][]) {
  return () => {
    const rows = [0, 0, 0, 0, 0];
    const idByLabel = new Map<string, string>();
    const nodes: Node[] = blocks.map((b, i) => {
      const id = `t${i + 1}`;
      idByLabel.set(b.label, id);
      const col = COLUMN[b.type];
      const position = { x: col * X_GAP, y: rows[col]++ * Y_GAP };
      const fields = (b.fields || []).map(f => {
        const [name, rawType] = f.split(':');
        return { name, type: rawType.replace('!', '') as FieldType, required: rawType.endsWith('!') };
      });
      const endpoints = (b.endpoints || []).map(e => {
        const [method, path, ...name] = e.split(' ');
        return { method, path, name: name.join(' ') };
      });
      const rules = (b.rules || []).map(([name, description]) => ({ name, description }));
      return {
        id, type: b.type, position,
        data: { label: b.label, fields, rules, endpoints, ...(b.description ? { description: b.description } : {}) },
      };
    });
    const edges: Edge[] = links.map(([a, b], i) => {
      const source = idByLabel.get(a);
      const target = idByLabel.get(b);
      if (!source || !target) throw new Error(`Template link to unknown block: ${a} -> ${b}`);
      return { id: `te${i + 1}`, source, target };
    });
    return { nodes, edges };
  };
}

export const templates: Template[] = [
  {
    id: 'todo',
    accent: 'blue',
    title: { en: 'Todo API', pt: 'API de Tarefas' },
    description: {
      en: 'Tasks with due dates behind JWT login. The smallest complete API: start here.',
      pt: 'Tarefas com prazo, protegidas por login JWT. A API completa mais simples: comece por aqui.',
    },
    tags: [{ en: 'JWT', pt: 'JWT' }, { en: 'REST CRUD', pt: 'CRUD REST' }, { en: 'Beginner', pt: 'Iniciante' }],
    build: graph([
      { type: 'model', label: 'User', fields: ['email:String!', 'password:String!', 'name:String'] },
      { type: 'model', label: 'Task', fields: ['title:String!', 'done:Boolean', 'dueDate:Date', 'ownerId:ObjectId'] },
      { type: 'service', label: 'TaskService' },
      { type: 'controller', label: 'TaskController' },
      { type: 'route', label: 'TaskRoutes' },
      { type: 'auth', label: 'JWT Auth' },
    ], [['Task', 'TaskService'], ['TaskService', 'TaskController'], ['TaskController', 'TaskRoutes'], ['JWT Auth', 'TaskRoutes']]),
  },
  {
    id: 'blog',
    accent: 'purple',
    title: { en: 'Blog with login', pt: 'Blog com login' },
    description: {
      en: 'Public reading, protected writing. Posts, comments and a "publish" business rule.',
      pt: 'Leitura pública, escrita protegida. Posts, comentários e uma regra de negócio "publicar".',
    },
    tags: [{ en: 'JWT', pt: 'JWT' }, { en: 'Public + private routes', pt: 'Rotas públicas + privadas' }, { en: 'Business rule', pt: 'Regra de negócio' }],
    build: graph([
      { type: 'model', label: 'User', fields: ['email:String!', 'password:String!', 'name:String!'] },
      { type: 'model', label: 'Post', fields: ['title:String!', 'content:String!', 'published:Boolean', 'publishedAt:Date', 'authorId:ObjectId'] },
      { type: 'model', label: 'Comment', fields: ['postId:ObjectId!', 'authorId:ObjectId', 'body:String!'] },
      { type: 'service', label: 'PostService', rules: [['Publish', 'Mark the post as published and set publishedAt to now']] },
      { type: 'controller', label: 'PostController' },
      { type: 'route', label: 'PublicRoutes', endpoints: ['GET /posts ListPosts', 'GET /posts/:id GetPost', 'GET /comments ListComments'] },
      { type: 'route', label: 'AuthorRoutes', endpoints: [
        'POST /posts CreatePost', 'PUT /posts/:id UpdatePost', 'DELETE /posts/:id DeletePost',
        'POST /posts/:id/publish Publish', 'POST /comments CreateComment', 'DELETE /comments/:id DeleteComment',
      ] },
      { type: 'auth', label: 'JWT Auth' },
    ], [
      ['Post', 'PostService'], ['Comment', 'PostService'], ['PostService', 'PostController'],
      ['PostController', 'PublicRoutes'], ['PostController', 'AuthorRoutes'], ['JWT Auth', 'AuthorRoutes'],
    ]),
  },
  {
    id: 'ecommerce',
    accent: 'emerald',
    title: { en: 'E-commerce', pt: 'E-commerce' },
    description: {
      en: 'Public catalog with categories and products, and authenticated orders with checkout and cancel rules.',
      pt: 'Catálogo público com categorias e produtos, e pedidos autenticados com regras de checkout e cancelamento.',
    },
    tags: [{ en: 'Catalog', pt: 'Catálogo' }, { en: 'Checkout', pt: 'Checkout' }, { en: 'JWT', pt: 'JWT' }],
    build: graph([
      { type: 'model', label: 'Category', fields: ['name:String!', 'slug:String!'] },
      { type: 'model', label: 'Product', fields: ['name:String!', 'price:Number!', 'stock:Number', 'categoryId:ObjectId'] },
      { type: 'model', label: 'Order', fields: ['customerEmail:String!', 'total:Number!', 'status:String'] },
      { type: 'service', label: 'CatalogService' },
      { type: 'service', label: 'OrderService', rules: [
        ['Checkout', 'Validate stock, compute the total and create the order'],
        ['CancelOrder', 'Cancel a pending order and restore stock'],
      ] },
      { type: 'controller', label: 'CatalogController' },
      { type: 'controller', label: 'OrderController' },
      { type: 'route', label: 'CatalogRoutes' },
      { type: 'route', label: 'OrderRoutes', endpoints: [
        'GET /orders ListOrders', 'GET /orders/:id GetOrder', 'POST /checkout Checkout', 'POST /orders/:id/cancel CancelOrder',
      ] },
      { type: 'auth', label: 'JWT Auth' },
    ], [
      ['Category', 'CatalogService'], ['Product', 'CatalogService'], ['CatalogService', 'CatalogController'], ['CatalogController', 'CatalogRoutes'],
      ['Order', 'OrderService'], ['OrderService', 'OrderController'], ['OrderController', 'OrderRoutes'], ['JWT Auth', 'OrderRoutes'],
    ]),
  },
  {
    id: 'saas',
    accent: 'orange',
    title: { en: 'Multi-tenant SaaS', pt: 'SaaS multi-tenant' },
    description: {
      en: 'Organizations, memberships with roles, invites and per-organization projects behind a tenant middleware.',
      pt: 'Organizações, membros com papéis, convites e projetos por organização, com um middleware de tenant.',
    },
    tags: [{ en: 'Multi-tenant', pt: 'Multi-tenant' }, { en: 'Middleware', pt: 'Middleware' }, { en: 'Advanced', pt: 'Avançado' }],
    build: graph([
      { type: 'model', label: 'User', fields: ['email:String!', 'password:String!', 'name:String!'] },
      { type: 'model', label: 'Organization', fields: ['name:String!', 'plan:String'] },
      { type: 'model', label: 'Membership', fields: ['organizationId:ObjectId!', 'userId:ObjectId!', 'role:String!'] },
      { type: 'model', label: 'Project', fields: ['organizationId:ObjectId!', 'name:String!', 'description:String'] },
      { type: 'service', label: 'OrganizationService', rules: [['InviteMember', 'Create a membership for an email and send the invite']] },
      { type: 'service', label: 'ProjectService' },
      { type: 'controller', label: 'OrganizationController' },
      { type: 'controller', label: 'ProjectController' },
      { type: 'route', label: 'OrganizationRoutes', endpoints: [
        'GET /organizations ListOrganizations', 'POST /organizations CreateOrganization', 'GET /organizations/:id GetOrganization',
        'GET /memberships ListMemberships', 'POST /organizations/:id/invite InviteMember',
      ] },
      { type: 'route', label: 'ProjectRoutes' },
      { type: 'auth', label: 'JWT Auth' },
      { type: 'middleware', label: 'Tenant Context', description: 'Read the X-Organization-Id header and check the user is a member' },
    ], [
      ['Organization', 'OrganizationService'], ['Membership', 'OrganizationService'], ['OrganizationService', 'OrganizationController'],
      ['OrganizationController', 'OrganizationRoutes'], ['Project', 'ProjectService'], ['ProjectService', 'ProjectController'],
      ['ProjectController', 'ProjectRoutes'], ['JWT Auth', 'OrganizationRoutes'], ['JWT Auth', 'ProjectRoutes'], ['Tenant Context', 'ProjectRoutes'],
    ]),
  },
  {
    id: 'booking',
    accent: 'cyan',
    title: { en: 'Bookings', pt: 'Agendamentos' },
    description: {
      en: 'Rooms, courts or professionals with bookings and an availability check. No login required.',
      pt: 'Salas, quadras ou profissionais com reservas e verificação de disponibilidade. Sem login.',
    },
    tags: [{ en: 'Dates', pt: 'Datas' }, { en: 'Business rule', pt: 'Regra de negócio' }, { en: 'Public API', pt: 'API pública' }],
    build: graph([
      { type: 'model', label: 'Resource', fields: ['name:String!', 'capacity:Number', 'location:String'] },
      { type: 'model', label: 'Booking', fields: [
        'resourceId:ObjectId!', 'customerName:String!', 'customerEmail:String!', 'startsAt:Date!', 'endsAt:Date!', 'status:String',
      ] },
      { type: 'service', label: 'BookingService', rules: [['CheckAvailability', 'Return the free time slots of a resource for a given day']] },
      { type: 'controller', label: 'BookingController' },
      { type: 'route', label: 'BookingRoutes', endpoints: [
        'GET /resources ListResources', 'POST /resources CreateResource', 'GET /resources/:id/availability CheckAvailability',
        'GET /bookings ListBookings', 'GET /bookings/:id GetBooking', 'POST /bookings CreateBooking', 'DELETE /bookings/:id CancelBooking',
      ] },
      { type: 'middleware', label: 'Request Logger', description: 'Log method, path, status and duration of every request' },
    ], [
      ['Resource', 'BookingService'], ['Booking', 'BookingService'], ['BookingService', 'BookingController'], ['BookingController', 'BookingRoutes'],
    ]),
  },
];
