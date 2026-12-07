// End-to-end on Testnet Bradbury (Phase 3), on the packed code that is deployed:
//
//   python deploy/shrink.py contracts/quest_pay.py build/quest_pay.py --pack
//   npm i genlayer-js@2.1.0
//   GL_PK0=0x... GL_PK1=0x... GL_PK2=0x... SWAP="ssh ..." node tests/integration/bradbury.mjs build/quest_pay.py [contract]
//
// GL_PK0 deploys with one approved host, the one serving evidence/ (EVIDENCE), and sponsors both quests.
// `SWAP` is a shell command that publishes ladder-s7-after.html over ladder-s7.html (the players climb
// mid-run). Quest 0 (reach 2000 rating): three players enrol; a reading before the climb finds nobody; one
// after finds two of them at once (the unenrolled leader is skipped), quotes the line, pins the page and
// the two split the bounty. Quest 1 (reach 2500, a few minutes' deadline): nobody gets there, so after
// the deadline `close` reads the page one last time and refunds the sponsor. A player the page already
// shows meeting the goal, an unapproved host, a non-owner approving a host, a share for a player who
// did not meet the goal and a second claim are refused. Every payout settles.
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createAccount, createClient, MessageType, encodeExternalMessageFeeParams } from "genlayer-js";
import { testnetBradbury } from "genlayer-js/chains";

const PRICE = 10n ** 14n;
const EVIDENCE = process.env.EVIDENCE ?? "https://questpay.cristhedev.com/evidence/";
const HOST = new URL(EVIDENCE).host, ARGS = [new Map([[HOST, "Starfall Arena ranked ladder (evidence pages)"]])];
const LADDER = EVIDENCE + "ladder-s7.html";
const CONSENSUS_MAIN = testnetBradbury.consensusMainContract.address.toLowerCase();
const T_FINALIZED = "0x24196ec40f90671b7144e716978686b4f3c7d6b00b23da3971ef2b52af27d87f";
const PAYOUT_GAS = 100000n, PAYOUT_GAS_PRICE = 1000000000n;
// Bradbury Phase 3: writes and fee estimates go to the chain RPC (the preset default), which serves no
// gen_* methods; reads, receipts and logs go to the public full node.
const endpoint = "https://rpc.bradbury.genlayer.com";
const a0 = createAccount(process.env.GL_PK0);
const a1 = createAccount(process.env.GL_PK1);
const a2 = createAccount(process.env.GL_PK2);
const c0 = createClient({ chain: testnetBradbury, account: a0 });
const c1 = createClient({ chain: testnetBradbury, account: a1 });
const c2 = createClient({ chain: testnetBradbury, account: a2 });
const rd = createClient({ chain: testnetBradbury, endpoint, account: a0 });
const sha = (t) => createHash("sha256").update(t).digest("hex");
const fees = async (c, payee) => {
  const messageAllocations = payee && [{
    messageType: MessageType.External, onAcceptance: false, recipient: payee, budget: PAYOUT_GAS * PAYOUT_GAS_PRICE,
    callKey: "0x" + "00".repeat(32), feeParams: encodeExternalMessageFeeParams({ gasLimit: PAYOUT_GAS, maxGasPrice: PAYOUT_GAS_PRICE }),
  }];
  // A read, so retrying a dropped connection is safe.
  let e;
  for (let i = 0; !e; i++) {
    try { e = await c.estimateTransactionFees(payee ? { messageAllocations } : {}); }
    catch (err) { if (i >= 5 || !/fetch failed|ECONNRESET|timed out|timeout|socket|unknown RPC|base fee/i.test(String(err?.details ?? err?.message) + String(err?.cause?.cause ?? ""))) throw err; await new Promise((r) => setTimeout(r, 10000)); }
  }
  return { distribution: e.distribution, feeValue: e.feeValue, ...(payee && { messageAllocations: e.messageAllocations }) };
};
// The public RPC drops connections now and then; retry the wait, never the write.
async function wait(c, hash, waitUntil = "decided") {
  for (let i = 0; ; i++) {
    try {
      return await rd.waitForTransactionReceipt({ hash, waitUntil, interval: 10000, retries: 360 });
    } catch (e) {
      if (i >= 5 || !/fetch failed|ECONNRESET|timed out|timeout|socket|unknown RPC/i.test(String(e?.details ?? e?.message) + String(e?.cause?.cause ?? ""))) throw e;
      await new Promise((r) => setTimeout(r, 10000));
    }
  }
}
const check = (ok, what) => {
  console.log(ok ? "  ok  " : "  FAIL", what);
  if (!ok) process.exit(1);
};
// A finalized leader timeout (NOT_VOTED) or vote without a majority (NO_MAJORITY) applied nothing, so sending the call again is safe. Bradbury still
// moves the value of such a transaction, and of a reverted one, into the contract, where
// get_accounting shows it as unaccounted.
// A dropped connection while sending: send again only if the account's nonce did not move (nothing went out).
async function send(c, req) {
  for (let i = 0; ; i++) {
    const n = await rpc("eth_getTransactionCount", [c.account.address, "pending"]);
    try { return await c.writeContract(req); }
    catch (e) {
      if (i >= 5 || !/fetch failed|ECONNRESET|timed out|timeout|socket|unknown RPC/i.test(String(e?.details ?? e?.message) + String(e?.cause?.cause ?? ""))) throw e;
      await new Promise((r) => setTimeout(r, 15000));
      if ((await rpc("eth_getTransactionCount", [c.account.address, "pending"])) !== n) throw e;
    }
  }
}
let stray = 0n;
const NONE = new Set(["NO_MAJORITY", "MAJORITY_DISAGREE"]);
async function tx(c, label, functionName, args, { value = 0n, payee } = {}) {
  for (let i = 0; ; i++) {
    const hash = await send(c, { address, functionName, args, value, fees: await fees(c, payee) });
    let r = await wait(c, hash);
    // NOT_VOTED / NO_MAJORITY can be an intermediate round (one such buy later finalized and ran on
    // Bradbury): wait for finality and retry only if it still applied nothing.
    if (r.txExecutionResultName === "NOT_VOTED" || NONE.has(r.resultName)) r = await wait(c, hash, "finalized");
    // NO_MAJORITY / MAJORITY_DISAGREE (e.g. the leader's LLM quoted text not on the page, which no
    // validator accepts): nothing was applied, whatever the leader returned.
    const res = NONE.has(r.resultName) ? r.resultName : r.txExecutionResultName;
    console.log(`${label}: ${hash} ${res}`);
    if (res !== "FINISHED_WITH_RETURN") stray += value;
    if ((res !== "NOT_VOTED" && !NONE.has(res)) || i >= 5) return { ...r, txExecutionResultName: res, hash };
  }
}
const ok = async (...a) => { const r = await tx(...a); check(r.txExecutionResultName === "FINISHED_WITH_RETURN", `${a[1]} succeeds`); return r; };
// A rejection is a transaction that ran and reverted, never one that was not voted on.
const fails = async (what, ...a) => check((await tx(...a)).txExecutionResultName === "FINISHED_WITH_ERROR", what);
const read = async (functionName, args = []) => {
  let v;
  for (let i = 0; ; i++) {
    try { v = await rd.readContract({ address, functionName, args }); break; }
    catch (e) { if (i >= 5 || !/fetch failed|ECONNRESET|timed out|timeout|socket|unknown RPC/i.test(String(e?.details ?? e?.message) + String(e?.cause?.cause ?? ""))) throw e; await new Promise((r) => setTimeout(r, 10000)); }
  }
  const plain = (x) => (x instanceof Map ? Object.fromEntries([...x].map(([k, y]) => [k, plain(y)])) : Array.isArray(x) ? x.map(plain) : x);
  return plain(v);
};
// RPC nodes behind the edge can lag the one that reported the receipt: re-read until `ok` holds (or give up).
async function settled(fn, args, ok) {
  for (let i = 0; ; i++) {
    const v = await read(fn, args);
    if (ok(v) || i >= 12) return v;
    await new Promise((r) => setTimeout(r, 10000));
  }
}
// Reads only, so retrying a dropped connection is safe.
const rpc = async (method, params) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json", "user-agent": "questpay-e2e" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      return (await r.json()).result;
    } catch (e) { if (i >= 5) throw e; await new Promise((r) => setTimeout(r, 10000)); }
  }
};
// The consensus-layer transaction that finalized `hash`: it emits TransactionFinalized(txId).
async function finalizeTx(hash, fromBlock) {
  for (;;) {
    const to = BigInt(await rpc("eth_blockNumber", []));
    for (let b = fromBlock; b <= to; b += 1000n) {
      const end = b + 999n > to ? to : b + 999n;
      const logs = await rpc("eth_getLogs", [{ address: CONSENSUS_MAIN, topics: [T_FINALIZED, hash], fromBlock: "0x" + b.toString(16), toBlock: "0x" + end.toString(16) }]);
      if (logs?.length) return logs[0].transactionHash;
    }
    await new Promise((r) => setTimeout(r, 30000));
  }
}
async function settle(id, paid, fromBlock, again) {
  await wait(c0, paid.hash, "finalized");
  const fin = await finalizeTx(paid.hash, fromBlock);
  console.log(`finalized by ${fin}`);
  await ok(c2, `settle payout ${id}`, "settle_payout", [id, paid.hash, fin]);
  check((await settled("get_payout", [id], (x) => x.status === "DELIVERED")).status === "DELIVERED", `payout ${id} DELIVERED`);
  if (again) await fails("a payout settles once", c2, "settle again", "settle_payout", [id, paid.hash, fin]);
}

let address = process.argv[3];
if (!address) {
  const hash = await c0.deployContract({ code: readFileSync(process.argv[2], "utf8"), args: ARGS, fees: await fees(c0) });
  const r = await wait(c0, hash);
  address = r.txDataDecoded?.contractAddress;
  console.log(`deploy: ${hash} ${r.txExecutionResultName} -> ${address}`);
  check(r.txExecutionResultName === "FINISHED_WITH_RETURN", "deployed");
}
const fromBlock = BigInt(await rpc("eth_blockNumber", []));
stray = BigInt((await read("get_accounting")).unaccounted);
const pid = Number((await read("get_accounting")).payout_count), low = (x) => x?.toLowerCase();
const now = () => Math.floor(Date.now() / 1000), sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const a = (x) => x.address, p = PRICE;
const Q0 = Number((await read("get_quests", [0, 1])).total), Q1 = Q0 + 1, E0 = Number((await read("get_entries", [-1, 0, 1])).total);
const flat = async (url) => (await (await fetch(url, { cache: "no-store" })).text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").toLowerCase();
const q = (id, ok) => settled("get_quest", [id], ok);

check(JSON.stringify(await read("get_sources")).includes(HOST), `${HOST} is the approved host`);
await fails("only the owner approves hosts", c1, "approve a host as a player", "set_source", ["player.cristhedev.com", "Player"]);
await fails("a player-controlled page is refused", c0, "post on an unapproved host", "post_quest", ["Season 7: reach Diamond", "reach 2000 rating on the season 7 ladder", LADDER.replace(HOST, "player.cristhedev.com"), now() + 3600], { value: p });
const due = now() + 8 * 60;
await ok(c0, "post the Grandmaster quest (reach 2500, short deadline) with 1x", "post_quest", ["Season 7: reach Grandmaster", "reach 2500 rating on the season 7 ladder", LADDER, due], { value: p });
await ok(c0, "post the Diamond quest (reach 2000) with 2x", "post_quest", ["Season 7: reach Diamond", "reach 2000 rating on the season 7 ladder", LADDER, now() + 3 * 86400], { value: 2n * p });
const QD = Q1, QG = Q0; // ids by order of posting: grandmaster first
await fails("a player already meeting the goal cannot enrol", c2, "enrol Zed Unknown (2140)", "enrol", [QD, "Zed Unknown"]);
await ok(c1, "enrol Ana Torres", "enrol", [QD, "Ana Torres"]);
await ok(c2, "enrol Ben Okafor", "enrol", [QD, "Ben Okafor"]);
await ok(c0, "enrol Carl Weiss", "enrol", [QD, "Carl Weiss"]);
await ok(c1, "enrol Ana Torres in the Grandmaster quest", "enrol", [QG, "Ana Torres"]);
await ok(c2, "read the Diamond quest before the climb", "check", [QD]);
let x = await q(QD, (y) => y.players === 3);
check(x.status === "OPEN" && x.winners.length === 0, `nobody yet: ${x.reason}`);

console.log("publishing the new ladder…");
execSync(process.env.SWAP, { stdio: "inherit" });
check((await flat(LADDER)).includes("2060"), "the ladder moved");
await ok(c2, "read the Diamond quest after the climb", "check", [QD]);
x = await q(QD, (y) => y.status !== "OPEN");
const pinned = sha(Buffer.from(await (await fetch(LADDER)).arrayBuffer()));
check(x.status === "RESOLVED" && x.winners.join() === "Ana Torres,Ben Okafor" && x.page_hash === pinned && (await flat(LADDER)).includes(x.quote.toLowerCase()),
  `met: ${x.winners.join(", ")} (Zed Unknown leads but never enrolled), page pinned ${x.page_hash.slice(0, 12)}…, quoted: “${x.quote}”`);
await fails("no share for a player short of the goal", c2, "claim for Carl Weiss (1720)", "claim", [E0 + 2], { payee: a(a0) });
const w1 = await ok(c2, "pay Ana Torres her half", "claim", [E0], { payee: a(a1) });
const w2 = await ok(c0, "pay Ben Okafor the rest", "claim", [E0 + 1], { payee: a(a2) });
check(BigInt((await q(QD, (y) => y.claimed_n === 2)).paid) === 2n * p, "the whole 2x bounty paid in two shares");
await fails("a share is paid once", c2, "pay Ana Torres again", "claim", [E0], { payee: a(a1) });

const left = due - now() + 30;
if (left > 0) { console.log(`waiting ${Math.ceil(left / 60)} min for the Grandmaster quest deadline…`); await sleep(left); }
const r1 = await ok(c2, "close the Grandmaster quest after the deadline (last reading)", "close", [QG], { payee: a(a0) });
check((await q(QG, (y) => y.status !== "OPEN")).status === "VOID", "nobody reached 2500: VOID, bounty back to the sponsor");

const pays = [["prize", p, a(a1)], ["prize", p, a(a2)], ["refund", p, a(a0)]];
for (const [i, [kind, amount, to]] of pays.entries()) {
  const y = await settled("get_payout", [pid + i], (z) => !!z?.kind);
  check(y.kind === kind && BigInt(y.amount) === amount && low(y.to) === low(to), `payout ${pid + i}: ${kind} ${amount} to ${to.slice(0, 8)}`);
}
for (const [i, t] of [w1, w2, r1].entries()) await settle(pid + i, t, fromBlock, i === 0);
check(BigInt((await read("get_accounting")).unaccounted) === stray, `balance matches what the contract expects to hold (+${stray} from unexecuted or reverted txs)`);
console.log("contract", address, "quests (diamond, grandmaster)", QD, QG);
