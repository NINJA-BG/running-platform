// Minimal in-memory Firestore with the API subset the data layer uses.
// It enforces "reads before writes" inside transactions like the real service.
import { randomUUID } from "node:crypto";

type Data = Record<string, unknown>;
type Op = "==" | "!=" | "<" | "<=" | ">" | ">=" | "in" | "not-in" | "array-contains" | "array-contains-any";

const clone = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));
function stripUndefined(o: Data): Data {
  const out: Data = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v && typeof v === "object" && !Array.isArray(v) ? stripUndefined(v as Data) : v;
  return out;
}
function getField(d: Data, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Data)[k] : undefined), d);
}
function cmp(a: unknown, b: unknown) {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  return (a as number) < (b as number) ? -1 : 1;
}

class Snap {
  constructor(public ref: DocRef, private d: Data | undefined) {}
  get exists() { return this.d !== undefined; }
  get id() { return this.ref.id; }
  data() { return clone(this.d); }
}

export class FakeDb {
  store = new Map<string, Data>();
  collection(path: string) { return new ColRef(this, path); }
  doc(path: string) { const i = path.lastIndexOf("/"); return new DocRef(this, path.slice(0, i), path.slice(i + 1)); }
  async getAll(...refs: DocRef[]) { return refs.map((r) => new Snap(r, clone(this.store.get(r.path)))); }
  batch() { return new Batch(this); }
  async runTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const tx = new Tx(this);
    const out = await fn(tx);
    tx.commit();
    return out;
  }
  settings() {}
  // write helpers
  _set(path: string, data: Data, merge = false) {
    const cur = this.store.get(path);
    this.store.set(path, merge && cur ? deepMerge(cur, stripUndefined(data)) : stripUndefined(clone(data)));
  }
  _update(path: string, data: Data) {
    const cur = this.store.get(path);
    if (!cur) throw new Error(`NOT_FOUND: no document to update: ${path}`);
    const next = clone(cur);
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      const parts = k.split(".");
      let o: Data = next;
      for (const p of parts.slice(0, -1)) o = (o[p] ??= {}) as Data;
      // FieldValue.increment(n) from firebase-admin serializes with an `operand`.
      const inc = v && typeof v === "object" && v.constructor?.name?.includes("Increment") ? Number((v as { operand?: number }).operand) : null;
      const last = parts[parts.length - 1];
      o[last] = inc !== null ? Number(o[last] ?? 0) + inc : clone(v);
    }
    this.store.set(path, next);
  }
  _delete(path: string) { this.store.delete(path); }
}

function deepMerge(a: Data, b: Data): Data {
  const out = clone(a);
  for (const [k, v] of Object.entries(b)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" ? deepMerge(out[k] as Data, v as Data) : clone(v);
  }
  return out;
}

class DocRef {
  constructor(private db: FakeDb, public parentPath: string, public id: string) {}
  get path() { return `${this.parentPath}/${this.id}`; }
  collection(name: string) { return new ColRef(this.db, `${this.path}/${name}`); }
  async get() { return new Snap(this, clone(this.db.store.get(this.path))); }
  async set(d: Data, opts?: { merge?: boolean }) { this.db._set(this.path, d, opts?.merge); }
  async create(d: Data) { if (this.db.store.has(this.path)) throw new Error("ALREADY_EXISTS"); this.db._set(this.path, d); }
  async update(d: Data) { this.db._update(this.path, d); }
  async delete() { this.db._delete(this.path); }
}

class Query {
  constructor(protected db: FakeDb, public path: string, protected filters: [string, Op, unknown][] = [], protected orders: [string, "asc" | "desc"][] = [], protected lim?: number) {}
  where(f: string, op: Op, v: unknown) { return new Query(this.db, this.path, [...this.filters, [f, op, v]], this.orders, this.lim); }
  orderBy(f: string, dir: "asc" | "desc" = "asc") { return new Query(this.db, this.path, this.filters, [...this.orders, [f, dir]], this.lim); }
  limit(n: number) { return new Query(this.db, this.path, this.filters, this.orders, n); }
  count() { return { get: async () => { const s = await this.get(); return { data: () => ({ count: s.size }) }; } }; }
  _match(d: Data) {
    return this.filters.every(([f, op, v]) => {
      const x = getField(d, f);
      switch (op) {
        case "==": return v === null ? x === null : x === v;
        case "!=": return x !== undefined && x !== v;
        case "<": return x !== undefined && x !== null && cmp(x, v) < 0;
        case "<=": return x !== undefined && x !== null && cmp(x, v) <= 0;
        case ">": return x !== undefined && x !== null && cmp(x, v) > 0;
        case ">=": return x !== undefined && x !== null && cmp(x, v) >= 0;
        case "in": if ((v as unknown[]).length > 30) throw new Error("IN_LIMIT"); return (v as unknown[]).includes(x);
        case "not-in": return !(v as unknown[]).includes(x);
        case "array-contains": return Array.isArray(x) && x.includes(v);
        case "array-contains-any": return Array.isArray(x) && (v as unknown[]).some((y) => x.includes(y));
      }
    });
  }
  async get() {
    let rows: [string, Data][] = [];
    for (const [p, d] of this.db.store) {
      const i = p.lastIndexOf("/");
      if (p.slice(0, i) === this.path && this._match(d)) rows.push([p, d]);
    }
    for (const [f, dir] of [...this.orders].reverse()) {
      rows = rows.filter(([, d]) => getField(d, f) !== undefined);
      rows.sort((a, b) => cmp(getField(a[1], f), getField(b[1], f)) * (dir === "desc" ? -1 : 1));
    }
    if (this.lim !== undefined) rows = rows.slice(0, this.lim);
    const docs = rows.map(([p, d]) => new Snap(this.db.doc(p), clone(d)));
    return { docs, size: docs.length, empty: docs.length === 0, forEach: (fn: (s: Snap) => void) => docs.forEach(fn) };
  }
}

class ColRef extends Query {
  constructor(db: FakeDb, path: string) { super(db, path); }
  doc(id?: string) { return new DocRef(this.db, this.path, id ?? randomUUID().replace(/-/g, "").slice(0, 20)); }
  async add(d: Data) { const r = this.doc(); await r.set(d); return r; }
}

class Batch {
  private ops: (() => void)[] = [];
  constructor(private db: FakeDb) {}
  set(r: DocRef, d: Data, o?: { merge?: boolean }) { this.ops.push(() => this.db._set(r.path, d, o?.merge)); return this; }
  update(r: DocRef, d: Data) { this.ops.push(() => this.db._update(r.path, d)); return this; }
  delete(r: DocRef) { this.ops.push(() => this.db._delete(r.path)); return this; }
  async commit() { this.ops.forEach((f) => f()); }
}

class Tx {
  private ops: (() => void)[] = [];
  constructor(private db: FakeDb) {}
  async get(r: DocRef | Query) {
    if (this.ops.length) throw new Error("Firestore transactions require all reads to be executed before all writes.");
    return r.get();
  }
  set(r: DocRef, d: Data, o?: { merge?: boolean }) { this.ops.push(() => this.db._set(r.path, d, o?.merge)); return this; }
  update(r: DocRef, d: Data) { this.ops.push(() => this.db._update(r.path, d)); return this; }
  delete(r: DocRef) { this.ops.push(() => this.db._delete(r.path)); return this; }
  create(r: DocRef, d: Data) { this.ops.push(() => { if (this.db.store.has(r.path)) throw new Error("ALREADY_EXISTS"); this.db._set(r.path, d); }); return this; }
  commit() { this.ops.forEach((f) => f()); }
}
