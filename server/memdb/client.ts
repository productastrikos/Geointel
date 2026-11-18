/**
 * In-memory data store with the same call shape the server used against Prisma
 * (`prisma.user.findUnique({ where, include })`, `findMany`, `create`, `update`, …).
 *
 * There is NO database: every table is an array in this process, filled at start-up by
 * `server/seed/run.ts` (see `server/db.ts → initDb`). Model metadata (relations, defaults) comes from
 * `schema.generated.ts`. State resets on every restart, by design.
 */
import { randomUUID } from 'node:crypto';
import { MODELS, type FieldMeta } from './schema.generated.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Args = Record<string, any>;

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const delegateToModel = new Map<string, string>(Object.keys(MODELS).map((m) => [lowerFirst(m), m]));

const tables = new Map<string, Row[]>();
const byId = new Map<string, Map<string, Row>>();
const versions = new Map<string, number>();
const eqIndexes = new Map<string, { version: number; map: Map<unknown, Row[]> }>();
for (const m of Object.keys(MODELS)) { tables.set(m, []); byId.set(m, new Map()); versions.set(m, 0); }

const fieldMeta = new Map<string, Map<string, FieldMeta>>();
for (const [m, meta] of Object.entries(MODELS)) fieldMeta.set(m, new Map(meta.fields.map((f) => [f.n, f])));
const field = (model: string, name: string) => fieldMeta.get(model)?.get(name);
const touch = (model: string) => versions.set(model, (versions.get(model) ?? 0) + 1);

const isPlainObject = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);

// ── value helpers ──────────────────────────────────────────────────────────────────────────────
function norm(v: unknown): unknown { return v instanceof Date ? v.getTime() : v === undefined ? null : v; }
function cmp(a: unknown, b: unknown): number {
  const x = norm(a), y = norm(b);
  if (x === y) return 0;
  if (x === null) return 1;      // nulls last when ascending (Postgres default)
  if (y === null) return -1;
  if (typeof x === 'string' && typeof y === 'string') return x < y ? -1 : 1;
  return (x as number) < (y as number) ? -1 : 1;
}
function cloneValue<T>(v: T): T {
  if (v instanceof Date) return new Date(v.getTime()) as T;
  if (Array.isArray(v) || isPlainObject(v)) return structuredClone(v);
  return v;
}

function applyDefault(f: FieldMeta): unknown {
  const d = f.d;
  if (d === undefined) return f.l ? [] : null;
  if (isPlainObject(d) && typeof d.name === 'string') {
    if (d.name.startsWith('uuid') || d.name.startsWith('cuid')) return randomUUID();
    if (d.name === 'now') return new Date();
    if (d.name === 'autoincrement') return 0;
    return null;
  }
  if (f.t === 'Json' && typeof d === 'string') { try { return JSON.parse(d); } catch { return d; } }
  return d;
}

// ── where matching ─────────────────────────────────────────────────────────────────────────────
function scalarMatches(value: unknown, cond: unknown): boolean {
  if (!isPlainObject(cond)) return norm(value) === norm(cond);
  const insensitive = cond.mode === 'insensitive';
  const lhs = (x: unknown) => (insensitive && typeof x === 'string' ? x.toLowerCase() : x);
  for (const [op, arg] of Object.entries(cond)) {
    switch (op) {
      case 'mode': break;
      case 'equals': if (norm(lhs(value)) !== norm(lhs(arg))) return false; break;
      case 'in': if (!(arg as unknown[]).some((a) => norm(lhs(a)) === norm(lhs(value)))) return false; break;
      case 'notIn': if ((arg as unknown[]).some((a) => norm(lhs(a)) === norm(lhs(value)))) return false; break;
      case 'not': if (scalarMatches(value, isPlainObject(arg) ? { ...arg, mode: cond.mode } : arg)) return false; break;
      case 'gt': if (value == null || !(cmp(value, arg) > 0)) return false; break;
      case 'gte': if (value == null || !(cmp(value, arg) >= 0)) return false; break;
      case 'lt': if (value == null || !(cmp(value, arg) < 0)) return false; break;
      case 'lte': if (value == null || !(cmp(value, arg) <= 0)) return false; break;
      case 'contains': if (typeof value !== 'string' || !String(lhs(value)).includes(String(lhs(arg)))) return false; break;
      case 'startsWith': if (typeof value !== 'string' || !String(lhs(value)).startsWith(String(lhs(arg)))) return false; break;
      case 'endsWith': if (typeof value !== 'string' || !String(lhs(value)).endsWith(String(lhs(arg)))) return false; break;
      default: throw new Error(`memdb: unsupported filter operator "${op}"`);
    }
  }
  return true;
}

function relatedRows(model: string, f: FieldMeta, row: Row): Row[] {
  const target = f.t;
  if (f.from && f.from.length) {                       // this side holds the foreign key
    const fk = row[f.from[0]];
    if (fk == null) return [];
    const hit = byId.get(target)?.get(fk);
    if (hit && f.to?.[0] === 'id') return [hit];
    return (tables.get(target) ?? []).filter((r) => r[f.to![0]] === fk);
  }
  // reverse side: find the opposite relation field on the target model
  const opp = MODELS[target].fields.find((o) => o.k === 'o' && o.r === f.r && o.t === model && o.from && o.from.length);
  if (!opp) return [];
  return lookup(target, opp.from![0], row[opp.to![0]]);
}

function matches(model: string, row: Row, where: Args | undefined): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === 'AND') { if (!([] as Args[]).concat(cond).every((w) => matches(model, row, w))) return false; continue; }
    if (key === 'OR') { if (!(cond as Args[]).some((w) => matches(model, row, w))) return false; continue; }
    if (key === 'NOT') { if (([] as Args[]).concat(cond).some((w) => matches(model, row, w))) return false; continue; }
    const f = field(model, key);
    if (!f) throw new Error(`memdb: unknown field ${model}.${key}`);
    if (f.k === 'o') {
      const rel = relatedRows(model, f, row);
      const c = cond as Args | null;
      if (c === null) { if (rel.length) return false; continue; }
      if ('some' in c) { if (!rel.some((r) => matches(f.t, r, c.some))) return false; continue; }
      if ('every' in c) { if (!rel.every((r) => matches(f.t, r, c.every))) return false; continue; }
      if ('none' in c) { if (rel.some((r) => matches(f.t, r, c.none))) return false; continue; }
      if ('isNot' in c) { if (rel[0] && matches(f.t, rel[0], c.isNot)) return false; continue; }
      const nested = 'is' in c ? c.is : c;
      if (nested === null) { if (rel.length) return false; continue; }
      if (!rel[0] || !matches(f.t, rel[0], nested)) return false;
      continue;
    }
    if (!scalarMatches(row[key], cond)) return false;
  }
  return true;
}

/** Rows of `model` whose `fieldName` equals `value` — cached hash index, rebuilt after any write. */
function lookup(model: string, fieldName: string, value: unknown): Row[] {
  if (fieldName === 'id') { const r = byId.get(model)?.get(value as string); return r ? [r] : []; }
  const key = `${model}.${fieldName}`;
  const v = versions.get(model) ?? 0;
  let idx = eqIndexes.get(key);
  if (!idx || idx.version !== v) {
    const map = new Map<unknown, Row[]>();
    for (const r of tables.get(model)!) { const k = norm(r[fieldName]); const a = map.get(k); if (a) a.push(r); else map.set(k, [r]); }
    idx = { version: v, map };
    eqIndexes.set(key, idx);
  }
  return idx.map.get(norm(value)) ?? [];
}

/** Candidate rows for a where clause, using an equality index where the clause has one. */
function candidates(model: string, where: Args | undefined): Row[] {
  if (where) {
    for (const [k, c] of Object.entries(where)) {
      if (k === 'AND' || k === 'OR' || k === 'NOT') continue;
      const f = field(model, k);
      if (f && f.k !== 'o' && c !== undefined && !isPlainObject(c)) return lookup(model, k, c);
    }
  }
  return tables.get(model)!;
}

// ── ordering / projection ──────────────────────────────────────────────────────────────────────
function sortRows(rows: Row[], orderBy: Args | Args[] | undefined): Row[] {
  if (!orderBy) return rows;
  const keys = ([] as Args[]).concat(orderBy).flatMap((o) => Object.entries(o));
  return [...rows].sort((a, b) => {
    for (const [k, dir] of keys) {
      const d = typeof dir === 'object' ? (dir as Args).sort : dir;
      const c = cmp(a[k], b[k]);
      if (c !== 0) return d === 'desc' ? -c : c;
    }
    return 0;
  });
}

function project(model: string, row: Row, args: Args | undefined): Row {
  const out: Row = {};
  const sel = args?.select as Args | undefined;
  const inc = args?.include as Args | undefined;
  const relArgs = (f: FieldMeta, a: unknown) => {
    const rel = relatedRows(model, f, row);
    const o = isPlainObject(a) ? a : {};
    let rows = rel.filter((r) => matches(f.t, r, o.where));
    rows = sortRows(rows, o.orderBy);
    if (typeof o.take === 'number') rows = rows.slice(0, o.take);
    const projected = rows.map((r) => project(f.t, r, o));
    return f.l ? projected : (projected[0] ?? null);
  };
  if (sel) {
    for (const [k, v] of Object.entries(sel)) {
      if (!v) continue;
      if (k === '_count') {
        const c: Row = {};
        for (const rk of Object.keys((v as Args).select ?? {})) c[rk] = relatedRows(model, field(model, rk)!, row).length;
        out._count = c;
        continue;
      }
      const f = field(model, k);
      if (!f) { out[k] = cloneValue(row[k]); continue; }
      out[k] = f.k === 'o' ? relArgs(f, v === true ? {} : v) : cloneValue(row[k]);
    }
    return out;
  }
  for (const [k, v] of Object.entries(row)) out[k] = cloneValue(v);
  if (inc) {
    for (const [k, v] of Object.entries(inc)) {
      if (!v) continue;
      if (k === '_count') {
        const c: Row = {};
        for (const rk of Object.keys((v as Args).select ?? {})) c[rk] = relatedRows(model, field(model, rk)!, row).length;
        out._count = c;
        continue;
      }
      out[k] = relArgs(field(model, k)!, v === true ? {} : v);
    }
  }
  return out;
}

// ── writes ─────────────────────────────────────────────────────────────────────────────────────
function buildRow(model: string, data: Args): Row {
  const row: Row = {};
  for (const f of MODELS[model].fields) {
    if (f.k === 'o') continue;
    const v = data[f.n];
    if (v !== undefined) row[f.n] = cloneValue(v);
    else row[f.n] = f.u ? new Date() : applyDefault(f);
  }
  // Fields the schema doesn't model (the lat/lng that replaced PostGIS point columns) are kept as given.
  for (const [k, v] of Object.entries(data)) if (!(k in row) && !field(model, k)) row[k] = cloneValue(v);
  return row;
}

function assertUnique(model: string, row: Row, ignore?: Row) {
  const metas = MODELS[model];
  const groups: string[][] = [...metas.unique, ...metas.fields.filter((f) => f.q && f.k !== 'o').map((f) => [f.n])];
  for (const g of groups) {
    if (g.some((k) => row[k] == null)) continue;
    const clash = (tables.get(model)!).find((r) => r !== ignore && g.every((k) => norm(r[k]) === norm(row[k])));
    if (clash) throw Object.assign(new Error(`Unique constraint failed on ${model}(${g.join(', ')})`), { code: 'P2002' });
  }
}

function insert(model: string, data: Args): Row {
  const row = buildRow(model, data);
  assertUnique(model, row);
  tables.get(model)!.push(row);
  byId.get(model)!.set(row.id, row);
  touch(model);
  return row;
}

function patchRow(model: string, row: Row, data: Args) {
  const next: Row = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    const f = field(model, k);
    if (f?.k === 'o') continue;
    if (isPlainObject(v) && 'increment' in v) next[k] = (row[k] ?? 0) + (v.increment as number);
    else if (isPlainObject(v) && 'decrement' in v) next[k] = (row[k] ?? 0) - (v.decrement as number);
    else if (isPlainObject(v) && 'set' in v && !(f && f.t === 'Json')) next[k] = cloneValue(v.set);
    else next[k] = cloneValue(v);
  }
  const probe = { ...row, ...next };
  assertUnique(model, probe, row);
  Object.assign(row, next);
  for (const f of MODELS[model].fields) if (f.u && !(f.n in next)) row[f.n] = new Date();
  touch(model);
}

function removeRows(model: string, rows: Row[]) {
  if (!rows.length) return;
  const gone = new Set(rows);
  tables.set(model, tables.get(model)!.filter((r) => !gone.has(r)));
  for (const r of rows) byId.get(model)!.delete(r.id);
  touch(model);
  // Cascade to children whose FK points here (onDelete: Cascade); SetNull otherwise.
  for (const [childName, meta] of Object.entries(MODELS)) {
    for (const f of meta.fields) {
      if (f.k !== 'o' || f.t !== model || !f.from?.length) continue;
      const fk = f.from[0], ref = f.to![0];
      const ids = new Set(rows.map((r) => r[ref]));
      const kids = tables.get(childName)!.filter((c) => c[fk] != null && ids.has(c[fk]));
      if (!kids.length) continue;
      if (f.od === 'Cascade') removeRows(childName, kids);
      else if (f.od === 'SetNull') { for (const k of kids) k[fk] = null; touch(childName); }
    }
  }
}

// ── delegates ──────────────────────────────────────────────────────────────────────────────────
function expandUniqueWhere(model: string, where: Args): Args {
  const out: Args = {};
  for (const [k, v] of Object.entries(where)) {
    if (!field(model, k) && isPlainObject(v)) Object.assign(out, v);   // compound key, e.g. scenarioId_key
    else out[k] = v;
  }
  return out;
}

function makeDelegate(model: string) {
  const find = (args?: Args): Row[] => {
    let rows = candidates(model, args?.where).filter((r) => matches(model, r, args?.where));
    rows = sortRows(rows, args?.orderBy);
    if (args?.distinct) {
      const keys = ([] as string[]).concat(args.distinct);
      const seen = new Set<string>();
      rows = rows.filter((r) => { const k = JSON.stringify(keys.map((x) => norm(r[x]))); if (seen.has(k)) return false; seen.add(k); return true; });
    }
    if (typeof args?.skip === 'number') rows = rows.slice(args.skip);
    if (typeof args?.take === 'number') rows = rows.slice(0, args.take);
    return rows;
  };
  const one = (args: Args) => {
    const where = expandUniqueWhere(model, args.where ?? {});
    return candidates(model, where).find((r) => matches(model, r, where));
  };
  return {
    findMany: async (args?: Args) => find(args).map((r) => project(model, r, args)),
    findFirst: async (args?: Args) => { const r = find({ ...args, take: 1 })[0]; return r ? project(model, r, args) : null; },
    findUnique: async (args: Args) => { const r = one(args); return r ? project(model, r, args) : null; },
    findFirstOrThrow: async (args?: Args) => { const r = find({ ...args, take: 1 })[0]; if (!r) throw new Error(`${model} not found`); return project(model, r, args); },
    findUniqueOrThrow: async (args: Args) => { const r = one(args); if (!r) throw new Error(`${model} not found`); return project(model, r, args); },
    create: async (args: Args) => project(model, insert(model, args.data), args),
    createMany: async (args: Args) => { for (const d of ([] as Args[]).concat(args.data)) insert(model, d); return { count: ([] as Args[]).concat(args.data).length }; },
    update: async (args: Args) => {
      const r = one(args);
      if (!r) throw Object.assign(new Error(`${model} record to update not found`), { code: 'P2025' });
      patchRow(model, r, args.data);
      return project(model, r, args);
    },
    updateMany: async (args: Args) => {
      const rows = find({ where: args.where });
      for (const r of rows) patchRow(model, r, args.data);
      return { count: rows.length };
    },
    upsert: async (args: Args) => {
      const r = one(args);
      if (r) { patchRow(model, r, args.update); return project(model, r, args); }
      return project(model, insert(model, args.create), args);
    },
    delete: async (args: Args) => {
      const r = one(args);
      if (!r) throw Object.assign(new Error(`${model} record to delete not found`), { code: 'P2025' });
      removeRows(model, [r]);
      return project(model, r, args);
    },
    deleteMany: async (args?: Args) => { const rows = find({ where: args?.where }); removeRows(model, rows); return { count: rows.length }; },
    count: async (args?: Args) => find({ where: args?.where }).length,
  };
}

type Delegate = ReturnType<typeof makeDelegate>;
type DelegateLoose = { [K in keyof Delegate]: (...a: any[]) => K extends 'findMany' ? Promise<any[]> : Promise<any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Every model from the schema, as `prisma.<modelName>`. Results are intentionally loosely typed. */
export type MemoryClient = { [name: string]: DelegateLoose } & {
  $transaction: <T>(ops: Promise<T>[] | ((tx: MemoryClient) => Promise<T>)) => Promise<T[] | T>;
  $disconnect: () => Promise<void>;
  $connect: () => Promise<void>;
};

export function createMemoryClient(): MemoryClient {
  const client = {} as MemoryClient;
  for (const name of delegateToModel.keys()) client[name] = makeDelegate(delegateToModel.get(name)!);
  client.$transaction = (async (arg: unknown) => (typeof arg === 'function' ? (arg as (tx: MemoryClient) => Promise<unknown>)(client) : Promise.all(arg as Promise<unknown>[]))) as MemoryClient['$transaction'];
  client.$disconnect = async () => undefined;
  client.$connect = async () => undefined;
  return client;
}
