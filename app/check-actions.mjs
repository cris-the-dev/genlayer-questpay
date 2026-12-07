// Asserts which QuestPay app controls appear per quest state, time and entry, and that GEN amounts are exact
// (run: node app/check-actions.mjs app/index.html).
import { readFileSync } from "node:fs";
const html = readFileSync(process.argv[2], "utf8");
const js = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const body = js.slice(js.indexOf("function actions"), js.indexOf("async function show"));
const gl = readFileSync(new URL("./gl.js", import.meta.url), "utf8");
const pick = (name) => gl.slice(gl.indexOf(`export const ${name} =`), gl.indexOf("\n};\n", gl.indexOf(`export const ${name} =`)) + 3).replace("export ", "");
const { gen, toWei } = new Function(`${pick("gen")}\n${pick("toWei")}\nreturn { gen, toWei };`)();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const line = (name) => js.match(new RegExp(`const ${name} = .*;`))[0];
const make = new Function("esc", "gen", "B", "short", "EXPLORER", "ctx", `let me = ctx.me; const view = ctx.view; const when = (t) => String(t); ${line("addr")} ${body}; return { actions, entries, ruling, claimable };`);
const DUE = 2000, P = 10n ** 15n;
const mk = { id: 0, status: "OPEN", winners: [], quote: "", reason: "", page_hash: "", bounty: 2n * P, deadline: DUE, players: 2, paid: 0n };
const es = [{ id: 0, name: "Ana Torres", player: "0xA", status: "ENROLLED", prize: 0n, payout: 0 }, { id: 1, name: "Ben Okafor", player: "0xB", status: "ENROLLED", prize: 0n, payout: 0 }];
const fns = (me) => make(esc, gen, BigInt, (a) => a, "x", { me, view: { entries: es } });
const run = (me, m = {}, now = 10, recov = 0) => fns(me).actions({ ...mk, ...m }, recov, now);
const has = (s, f) => s.includes(`data-form="${f}"`);
const check = (name, ok) => { console.log(ok ? "ok  " : "FAIL", name); if (!ok) process.exitCode = 1; };

check("no wallet: prompt only", run(null).includes("Connect a wallet") && !run(null).includes("form"));
check("enrol only while open and before the deadline", has(run("0xA"), "enrol") && !has(run("0xA", {}, DUE), "enrol") && !has(run("0xA", { status: "RESOLVED" }), "enrol"));
check("read the page only with players, before the deadline", has(run("0xA"), "check") && !has(run("0xA", { players: 0 }), "check") && !has(run("0xA", {}, DUE), "check"));
check("close only after the deadline while open", has(run("0xA", {}, DUE), "close") && !has(run("0xA"), "close") && !has(run("0xA", { status: "VOID" }, DUE), "close"));
check("recover only with a failed transfer", has(run("0xX", {}, 10, 5n), "recover") && !run("0xX", {}, 10, 0n).includes("recover"));
const c = fns("0xX").claimable, won = { ...mk, status: "RESOLVED", winners: ["Ana Torres"] };
check("claim: winners only once resolved, once", c(won, { ...es[0], prize: P }) && !c(won, es[1]) && !c(won, { ...es[0], prize: P, status: "PAID" }) && !c(mk, { ...es[0], prize: P }));
es[0].prize = P;
check("entries: pay button only with a wallet", !fns(null).entries(won).includes("data-act") && fns("0xX").entries(won).includes('data-act="claim"'));
const r = fns("0xX").ruling;
check("ruling: names and quote escaped; void explained", r({ ...won, quote: "<b>", winners: ["<i>"], page_hash: "ab" }).includes("&lt;b&gt;") && !r({ ...won, winners: ["<i>"], page_hash: "ab" }).includes("<i>") && r({ ...mk, status: "VOID" }).includes("sponsor"));
check("exact amounts", gen(10n ** 14n) === "0.0001" && toWei("0.009007199254740993") === 9007199254740993n);
