/**
 * Holds the Main Backend to the Wrapper contract (docs/INTEGRATION/WRAPPER_CONTRACT.md): every call a
 * test's stand-in receives must be an endpoint the Wrapper has, with a body it would accept. The
 * stand-in can answer anything, so without this a wrong field name would only fail in production.
 */
import { readFileSync } from 'node:fs';
import { afterEach, expect } from 'vitest';

interface Schema {
  $ref?: string;
  type?: string;
  enum?: unknown[];
  nullable?: boolean;
  allOf?: Schema[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
}
interface Operation {
  parameters?: { name: string; in: string; required?: boolean }[];
  requestBody?: { content?: { 'application/json'?: { schema?: Schema } } };
}

const doc = JSON.parse(
  readFileSync(new URL('../../../erpnext-wrapper/openapi.json', import.meta.url), 'utf8'),
) as {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

// fixed paths before ones with a variable, so lists/defaults is not read as lists/{type}
const routes = Object.entries(doc.paths)
  .map(([template, operations]) => ({
    pattern: new RegExp(`^${template.replace(/^\/api\/v1/, '').replace(/\{[^}]+\}/g, '[^/]+')}$`),
    variables: template.split('{').length,
    operations,
  }))
  .sort((a, b) => a.variables - b.variables);

const resolve = (s: Schema): Schema =>
  s.$ref
    ? doc.components.schemas[s.$ref.split('/').pop()!]!
    : s.allOf?.length === 1
      ? { ...resolve(s.allOf[0]!), nullable: s.nullable }
      : s;

function check(value: unknown, schema: Schema, at: string, out: string[]): void {
  const s = resolve(schema);
  if (s.enum && !s.enum.includes(value)) out.push(`${at} must be one of ${s.enum.join(', ')}`);
  if (s.type === 'array') {
    if (!Array.isArray(value)) out.push(`${at} must be a list`);
    else value.forEach((v, i) => check(v, s.items ?? {}, `${at}[${i}]`, out));
  } else if (s.properties) {
    if (!value || typeof value !== 'object') return void out.push(`${at} must be an object`);
    const given = value as Record<string, unknown>;
    for (const name of s.required ?? [])
      if (given[name] === undefined) out.push(`${at}.${name} is missing`);
    for (const [name, v] of Object.entries(given)) {
      const property = s.properties[name];
      if (!property) out.push(`${at}.${name} is not in the contract`);
      // like the Wrapper's validation, an optional field may be sent as null
      else if (v === null) {
        if (s.required?.includes(name) && !resolve(property).nullable)
          out.push(`${at}.${name} may not be null`);
      } else check(v, property, `${at}.${name}`, out);
    }
  } else if (s.type && s.type !== 'object') {
    const is = s.type === 'integer' ? 'number' : s.type;
    if (typeof value !== is) out.push(`${at} must be a ${s.type}`);
  }
}

export function contractProblems(method: string, url: string, body?: unknown): string[] {
  const [path = '', query = ''] = url.split('?');
  const operation = routes.find((r) => r.pattern.test(path) && r.operations[method.toLowerCase()])
    ?.operations[method.toLowerCase()];
  if (!operation) return [`${method} ${path} is not an endpoint of the Wrapper`];
  const out: string[] = [];
  const params = (operation.parameters ?? []).filter((p) => p.in === 'query');
  const sent = new URLSearchParams(query);
  for (const p of params) if (p.required && !sent.has(p.name)) out.push(`query ${p.name} is missing`);
  for (const name of sent.keys())
    if (!params.some((p) => p.name === name)) out.push(`query ${name} is not in the contract`);
  const schema = operation.requestBody?.content?.['application/json']?.schema;
  if (schema) check(JSON.parse(JSON.stringify(body ?? {})), schema, 'body', out);
  return out.map((problem) => `${method} ${path}: ${problem}`);
}

// Collected rather than thrown: a throw inside a sync job would only mark the job failed.
const broken: string[] = [];
export function checkContract(method: string, path: string, body?: unknown): void {
  broken.push(...contractProblems(method, path, body));
}
afterEach(() => {
  expect(broken.splice(0)).toEqual([]);
});
