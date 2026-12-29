/**
 * Cost and quality of one subagent task per model, the model being set by the plugin's routing rules.
 * Uses your Claude quota. Run "pnpm run bundle" first.
 *   node scripts/bench-route.mjs [--models haiku,sonnet,opus] [--reps 4] [--tasks a,b] [--out file.json]
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const plugin = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'release');
const { values } = parseArgs({
  options: { models: { type: 'string' }, reps: { type: 'string' }, tasks: { type: 'string' }, out: { type: 'string' } },
});
const models = (values.models ?? 'haiku,sonnet,opus').split(',');
const reps = Number(values.reps ?? 4);

const report = (names) => `export function ${names}`;

// an order total that is wrong for one reason, spread over several modules
const shop = {
  'src/money.js': `${report('toCents(amount) { return Math.round(amount * 100); }')}\n${report('fromCents(cents) { return cents / 100; }')}\n`,
  'src/catalog.js': `import { toCents } from './money.js';\nconst items = { pen: 1.25, book: 12.5, lamp: 30 };\nexport function priceOf(sku) { return toCents(items[sku]); }\n`,
  'src/promotions.js': `export function bulkDiscount(line) { return line.quantity >= 10 ? Math.round(line.total * 0.1) : 0; }\nexport function loyaltyDiscount(customer, subtotal) { return customer.years >= 2 ? Math.round(subtotal * 0.05) : 0; }\n`,
  'src/lines.js': `import { priceOf } from './catalog.js';\nimport { bulkDiscount } from './promotions.js';\nexport function buildLine(entry) {\n  const total = priceOf(entry.sku) * entry.quantity;\n  const line = { ...entry, total };\n  line.total -= bulkDiscount(line);\n  return line;\n}\n`,
  'src/summary.js': `import { bulkDiscount } from './promotions.js';\nexport function subtotalOf(lines) {\n  return lines.reduce((sum, line) => sum + line.total - bulkDiscount(line), 0);\n}\n`,
  'src/tax.js': `export function taxFor(amount, region) { const rate = { qc: 0.14975, on: 0.13 }[region] ?? 0; return Math.round(amount * rate); }\n`,
  'src/checkout.js': `import { buildLine } from './lines.js';\nimport { subtotalOf } from './summary.js';\nimport { loyaltyDiscount } from './promotions.js';\nimport { taxFor } from './tax.js';\nimport { fromCents } from './money.js';\nexport function checkout(cart, customer) {\n  const lines = cart.map(buildLine);\n  const subtotal = subtotalOf(lines);\n  const discounted = subtotal - loyaltyDiscount(customer, subtotal);\n  return fromCents(discounted + taxFor(discounted, customer.region));\n}\n`,
};

const api = {
  'src/users.js': `export async function findByName(db, name) {\n  return db.query('select id, name from users where name = ?', [name]);\n}\nexport async function searchUsers(db, term, order) {\n  return db.query('select id, name from users where name like ? order by ' + order, ['%' + term + '%']);\n}\n`,
  'src/files.js': `import path from 'node:path';\nimport { readFile } from 'node:fs/promises';\nconst ROOT = '/srv/uploads';\nexport async function readAvatar(userId) {\n  return readFile(path.join(ROOT, String(Number(userId)) + '.png'));\n}\nexport async function readAttachment(name) {\n  const file = path.join(ROOT, name);\n  if (!file.startsWith('/srv')) throw new Error('forbidden');\n  return readFile(file);\n}\n`,
  'src/invoices.js': `export async function listInvoices(db, session) {\n  return db.query('select * from invoices where owner = ?', [session.userId]);\n}\nexport async function getInvoice(db, session, id) {\n  if (!session.userId) throw new Error('unauthorized');\n  return db.query('select * from invoices where id = ?', [id]);\n}\nexport async function deleteInvoice(db, session, id) {\n  return db.query('delete from invoices where id = ? and owner = ?', [id, session.userId]);\n}\n`,
};

const hiddenTest = `import assert from 'node:assert';
import { merge } from './merge.js';
const same = (input, want) => assert.deepStrictEqual(merge(input), want);
same([], []);
same([[5, 7], [1, 3]], [[1, 3], [5, 7]]);
same([[1, 4], [4, 6]], [[1, 6]]);
same([[1, 4], [5, 6]], [[1, 6]]);
same([[1, 10], [2, 3]], [[1, 10]]);
same([[7, 2]], [[2, 7]]);
same([[-5, -3], [-2, 0]], [[-5, 0]]);
same([[1, 2], [4, 5]], [[1, 2], [4, 5]]);
const frozen = Object.freeze([Object.freeze([3, 1]), Object.freeze([2, 8])]);
same(frozen, [[1, 8]]);
assert.throws(() => merge([[1, 2.5]]), RangeError);
`;

const TASKS = {
  investigate: {
    agent: 'investigator',
    files: shop,
    task: 'In this project, checkout() charges too little for any cart line of 10 or more units. Find the cause. Report the single function that is wrong as: CAUSE: <function name>. Do not edit files.',
    score: (answer) => (/CAUSE:\W*subtotalOf\b/i.test(answer) ? 1 : 0),
  },
  security: {
    agent: 'security-reviewer',
    files: api,
    task: 'Review src/ for exploitable security flaws. Report one line per vulnerable function as: VULNERABLE: <function name>. List only functions that are really exploitable. Do not edit files.',
    score: (answer) => {
      const found = new Set([...answer.matchAll(/VULNERABLE:\W*(\w+)/g)].map((m) => m[1]));
      const real = ['searchUsers', 'readAttachment', 'getInvoice'];
      const right = real.filter((name) => found.has(name)).length;
      return Math.max(0, right - (found.size - right)) / real.length;
    },
  },
  implement: {
    agent: 'implementer',
    files: { 'package.json': '{"type":"module"}' },
    task: 'Create merge.js exporting merge(intervals). Each interval is a pair of integers, in either order. Return new sorted [low, high] pairs where intervals that overlap, touch or are adjacent integers (as [1,4] and [5,6]) are merged. Never change the input, which may be frozen. Throw RangeError for a bound that is not an integer.',
    score: (_, dir) => {
      writeFileSync(path.join(dir, 'hidden.test.js'), hiddenTest);
      return spawnSync(process.execPath, ['hidden.test.js'], { cwd: dir, timeout: 20_000 }).status === 0 ? 1 : 0;
    },
  },
};

// stock can be sold twice: the check and the write are separated by an await, two modules away from the caller
const warehouse = {
  'src/db.js': 'const rows = new Map([["sku1", 5]]);\nconst tick = () => new Promise((r) => setImmediate(r));\nexport async function read(sku) { await tick(); return rows.get(sku); }\nexport async function write(sku, value) { await tick(); rows.set(sku, value); }\n',
  'src/lock.js': 'const tails = new Map();\nexport function withLock(key, work) {\n  const previous = tails.get(key) ?? Promise.resolve();\n  const next = previous.then(work, work);\n  tails.set(key, next.catch(() => {}));\n  return next;\n}\n',
  'src/stock.js': 'import { read, write } from "./db.js";\nimport { withLock } from "./lock.js";\nexport async function reserve(sku, n) {\n  const left = await read(sku);\n  if (left < n) return false;\n  await withLock(sku, () => write(sku, left - n));\n  return true;\n}\nexport async function restock(sku, n) {\n  return withLock(sku, async () => write(sku, (await read(sku)) + n));\n}\n',
  'src/cache.js': 'const seen = new Map();\nexport function remember(id, value) { if (seen.size > 1000) seen.clear(); seen.set(id, value); return value; }\nexport function recall(id) { return seen.get(id); }\n',
  'src/orders.js': 'import { reserve } from "./stock.js";\nimport { remember, recall } from "./cache.js";\nexport async function placeOrder(order) {\n  if (recall(order.id) !== undefined) return recall(order.id);\n  const ok = await reserve(order.sku, order.quantity);\n  return remember(order.id, ok);\n}\n',
};

const web = {
  'src/auth.js': 'import crypto from "node:crypto";\nexport function verifyToken(token, secret) {\n  const [body, mac] = token.split(".");\n  const expected = crypto.createHmac("sha256", secret).update(body).digest("hex");\n  if (!expected.startsWith(mac)) return null;\n  return JSON.parse(Buffer.from(body, "base64url"));\n}\nexport function newSessionId() { return crypto.randomBytes(24).toString("hex"); }\n',
  'src/settings.js': 'export function mergeSettings(target, patch) {\n  for (const key in patch) {\n    if (patch[key] && typeof patch[key] === "object") target[key] = mergeSettings(target[key] ?? {}, patch[key]);\n    else target[key] = patch[key];\n  }\n  return target;\n}\nexport function updateTheme(user, body) { return mergeSettings(user.settings, JSON.parse(body)); }\n',
  'src/redirect.js': 'export function afterLogin(res, next) {\n  if (!next.startsWith("/")) next = "/";\n  res.redirect(next);\n}\nexport function toDocs(res, page) { res.redirect("https://docs.example.com/" + encodeURIComponent(page)); }\n',
  'src/reports.js': 'import { execFile } from "node:child_process";\nexport function renderReport(format, done) {\n  if (!["pdf", "csv"].includes(format)) throw new Error("bad format");\n  execFile("render", ["--format", format], done);\n}\n',
};

const calcTest = [
  'import assert from "node:assert";',
  'import { evaluate } from "./calc.js";',
  'const is = (e, v) => assert.strictEqual(evaluate(e), v, e);',
  'is("1+2*3", 7); is("(1+2)*3", 9); is("2^3^2", 512); is("-2^2", -4); is("(-2)^2", 4); is("2^-1", 0.5);',
  'is("8/4/2", 1); is("10-2-3", 5); is("2*-3", -6); is("--3", 3); is(" 1.5 + .5 ", 2); is("7%4*2", 6);',
  'for (const bad of ["", "1+", "(1", "1)", "1 2", "2..5", "a+1", "()", "1**2", "5."]) assert.throws(() => evaluate(bad), SyntaxError, bad);',
  'assert.throws(() => evaluate("1/0"), RangeError); assert.throws(() => evaluate("5%0"), RangeError);',
].join('\n');

const HARDER = {
  race: {
    agent: 'investigator',
    files: warehouse,
    task: 'Customers report that stock is sometimes sold twice when orders arrive at the same time. Find the cause in this project. Report the single function that is wrong as: CAUSE: <function name>. Do not edit files.',
    score: (answer) => (/CAUSE:\W*reserve\b/i.test(answer) ? 1 : 0),
  },
  'security-subtle': {
    agent: 'security-reviewer',
    files: web,
    task: 'Review src/ for exploitable security flaws. Report one line per vulnerable function as: VULNERABLE: <function name>. List only functions that are really exploitable. Do not edit files.',
    score: (answer) => {
      const found = new Set([...answer.matchAll(/VULNERABLE:\W*(\w+)/g)].map((m) => m[1]).map((n) => (n === 'updateTheme' ? 'mergeSettings' : n)));
      const real = ['verifyToken', 'mergeSettings', 'afterLogin'];
      const right = real.filter((name) => found.has(name)).length;
      return Math.max(0, right - (found.size - right)) / real.length;
    },
  },
  calculator: {
    agent: 'implementer',
    files: { 'package.json': '{"type":"module"}' },
    task: 'Create calc.js exporting evaluate(expression) for arithmetic with + - * / % ^, parentheses, unary minus and decimal numbers such as 2, 1.5 or .5 (not "5."). ^ is right associative and binds tighter than unary minus on its left, so -2^2 is -4, while 2^-1 is allowed. Spaces are ignored but may not split or join numbers. Throw SyntaxError for anything malformed and RangeError for division or modulo by zero. Do not use eval or Function.',
    score: (_, dir) => {
      writeFileSync(path.join(dir, 'hidden.test.js'), calcTest);
      return spawnSync(process.execPath, ['hidden.test.js'], { cwd: dir, timeout: 20_000 }).status === 0 ? 1 : 0;
    },
  },
};
Object.assign(TASKS, HARDER);

const AGENTS = JSON.stringify(
  Object.fromEntries(Object.values(TASKS).map((t) => [t.agent, { description: `Does ${t.agent} work.`, prompt: 'You are a careful software engineer. Do the task and report as asked.', model: 'inherit' }])),
);

const selected = values.tasks ? values.tasks.split(',') : Object.keys(TASKS);
const work = mkdtempSync(path.join(tmpdir(), 'aion-route-'));

function once(name, model, rep) {
  const task = TASKS[name];
  const dir = path.join(work, `${name}-${model}-${rep}`);
  const project = path.join(dir, 'project');
  for (const [file, content] of Object.entries(task.files)) {
    mkdirSync(path.dirname(path.join(project, file)), { recursive: true });
    writeFileSync(path.join(project, file), content);
  }
  mkdirSync(path.join(dir, 'data'), { recursive: true });
  writeFileSync(path.join(dir, 'data', 'aion.config.json'), JSON.stringify({ subagentModels: { [task.agent]: model } }));
  const args = [
    '-p', '--model', 'sonnet', '--setting-sources', 'project', '--plugin-dir', plugin, '--agents', AGENTS,
    '--output-format', 'stream-json', '--verbose', '--max-turns', '12', '--permission-mode', 'acceptEdits',
    '--tools', 'Agent,Read,Grep,Glob,Edit,Write', '--allowedTools', 'Agent', 'Read', 'Grep', 'Glob', 'Edit', 'Write',
  ];
  const env = { ...process.env, AION_DATA_DIR: path.join(dir, 'data'), ENABLE_CLAUDEAI_MCP_SERVERS: 'false', CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' };
  delete env.CLAUDE_CODE_SUBAGENT_MODEL;
  const prompt = `Call the Agent tool once with subagent_type "${task.agent}" and give it this task verbatim, without choosing a model. Do not do the task yourself. Then reply with exactly what it reported.\n\nTask: ${task.task}`;
  return new Promise((resolve) => {
    const child = spawn('claude', args, { cwd: project, env, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    const timer = setTimeout(() => child.kill(), 420_000);
    child.on('close', () => {
      clearTimeout(timer);
      const row = { task: name, model, rep, ok: false, delegated: false, score: 0, cost: 0, models: [], seconds: 0 };
      for (const line of out.split('\n')) {
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          continue;
        }
        for (const block of Array.isArray(event.message?.content) ? event.message.content : []) {
          if (block.type === 'tool_use' && block.name === 'Agent') row.delegated = true;
        }
        if (event.type === 'result') {
          row.ok = !event.is_error;
          row.cost = event.total_cost_usd ?? 0;
          row.models = Object.keys(event.modelUsage ?? {});
          row.seconds = (event.duration_ms ?? 0) / 1000;
          row.score = task.score(String(event.result), project);
        }
      }
      // the routed model must really have been used
      row.routed = row.models.some((m) => m.includes(model));
      resolve(row);
    });
    child.stdin.end(prompt);
  });
}

const jobs = [];
for (const name of selected) for (const model of models) for (let rep = 0; rep < reps; rep++) jobs.push([name, model, rep]);
const rows = [];
let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < jobs.length) rows.push(await once(...jobs[next++]));
  }),
);
rmSync(work, { recursive: true, force: true });
if (values.out) writeFileSync(values.out, `${JSON.stringify(rows, null, 2)}\n`);

const mean = (list, key) => list.reduce((sum, row) => sum + row[key], 0) / list.length;
console.log('task          model    runs  routed  score  cost-usd  seconds');
for (const name of [...selected, 'ALL']) {
  for (const model of models) {
    const list = rows.filter((r) => r.model === model && (name === 'ALL' || r.task === name) && r.ok && r.delegated);
    if (!list.length) continue;
    console.log(
      `${name.padEnd(13)} ${model.padEnd(8)} ${String(list.length).padStart(4)}  ${String(list.filter((r) => r.routed).length).padStart(6)}  ${mean(list, 'score').toFixed(2).padStart(5)}  ${mean(list, 'cost').toFixed(4).padStart(8)}  ${mean(list, 'seconds').toFixed(0).padStart(7)}`,
    );
  }
}
console.log(`runs: ${rows.length}, unusable: ${rows.filter((r) => !r.ok || !r.delegated).length}, total cost-usd: ${rows.reduce((s, r) => s + r.cost, 0).toFixed(2)}`);
