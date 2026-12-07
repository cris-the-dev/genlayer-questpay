# QuestPay — quest bounties paid from the public leaderboard

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Game studios, streamers and guilds post bounties like "reach 2000 rating this
season", then someone has to judge screenshots and send the money by hand.
**QuestPay** locks the bounty with the goal and names the public page that will
show it: a player profile or leaderboard on a game host the owner approved.
Players enrol free under their in-game name. Anyone asks GenLayer validators to
read the page; the first time it shows an enrolled player meeting the goal, they
agree on who, quote the line and pin the page's SHA-256, and the bounty is paid.
Several players meeting it at the same reading split it. Nobody by the deadline:
the sponsor is refunded.

```
owner    ── deploy(sources) / set_source(host, name)                approved game hosts
sponsor  ── post_quest(title, goal, url, deadline) + bounty ─▶ QuestPay
            url on an approved host
player   ── enrol(quest, name)                                       free, before the deadline
            validators read the page first: already meeting the goal ─▶ refused
anyone   ── check(quest)                                             before the deadline
            enrolled players meeting the goal (+ page hash, quote) ─▶ RESOLVED     nobody ─▶ nothing changes
anyone   ── claim(entry) ─▶ the player's share (equal split, last takes the remainder)
anyone   ── close(quest)                                             after the deadline
            one last reading: met ─▶ RESOLVED | nobody ─▶ VOID, bounty back to the sponsor
anyone   ── settle_payout(payout, tx, finalize_tx) / payee ── recover(to)
```

## Live deployment

App: https://questpay.cristhedev.com (quests, players, the quoted line and every action; source in [`app/`](app/))  
Testnet Bradbury Phase 3 (chainId 4221, GenVM v0.4): [0xA43283b302Df051Fd9e4433584D23C0c18aD3937](https://explorer-bradbury.genlayer.com/address/0xA43283b302Df051Fd9e4433584D23C0c18aD3937)

## Bradbury evidence

Run by [`tests/integration/bradbury.mjs`](tests/integration/bradbury.mjs) on Bradbury Phase 3 (all checks passed). Contract `0xA43283b302Df051Fd9e4433584D23C0c18aD3937` (deploy [`0x2d79ef8a…`](https://explorer-bradbury.genlayer.com/tx/0x2d79ef8a9e2c7a7ef0c2c60a5c95ad9d6707bc2f5b2adc1cc96e12173d7edb8b)), code `build/quest_pay.py` (sha256 `032fb5dc…`), deployed with one approved host: `questpay.cristhedev.com` (the demo Starfall Arena ladder in [`evidence/`](evidence/)). Three accounts sponsor, enrol and claim; amounts are multiples of 0.0001 GEN. Quest **#0** (Grandmaster, reach 2500, 8-minute deadline) and quest **#1** (Diamond, reach 2000) are read against `ladder-s7.html`, first as [before](evidence/ladder-s7-before.html) (nobody enrolled at 2000; Zed Unknown, unenrolled, leads at 2140), then after the run publishes [the new ladder](evidence/ladder-s7-after.html) at the same url (Ana Torres 2060, Ben Okafor 2010).

| Step | Transaction | Outcome |
|---|---|---|
| approve a host as a player | [`0x4c6d1247…`](https://explorer-bradbury.genlayer.com/tx/0x4c6d1247383e601c1472c1aea0300727daba0dc9736e9b07ec7a9f61f1a4b750) | rejected: only the owner approves hosts |
| post on an unapproved host | [`0xcb2400a4…`](https://explorer-bradbury.genlayer.com/tx/0xcb2400a4b7ee591ccfd1cfacf1040024b2a33410300b9f1b7fb031ab30aac280) | rejected: a player-controlled page is refused |
| post the Grandmaster quest (reach 2500, short deadline) with 1x | [`0x12eb23eb…`](https://explorer-bradbury.genlayer.com/tx/0x12eb23eb7d3d99efee1f4c98ee5a64db1e591957797d89764f58b25ac57e4c90) | ok |
| post the Diamond quest (reach 2000) with 2x | [`0xb2ad3622…`](https://explorer-bradbury.genlayer.com/tx/0xb2ad3622b1514fdc52d780a25c552d524b1417115b5716ea004c96fe8f371173) | ok |
| enrol Zed Unknown (2140) | [`0x37c26012…`](https://explorer-bradbury.genlayer.com/tx/0x37c260124c55a5263915efaff5d438c834fb43e6cd9ed832a4af4d270039474c) | rejected: a player already meeting the goal cannot enrol |
| enrol Ana Torres | [`0xba1c27a3…`](https://explorer-bradbury.genlayer.com/tx/0xba1c27a37efdf79057db9bb951419837709bf4fbd01945eaa95b92f708c43e1c) | ok |
| enrol Ben Okafor | [`0x3ff9aadd…`](https://explorer-bradbury.genlayer.com/tx/0x3ff9aadd8fb73c3231953046742c8f68754b4f4f5c66b0ab8a7c5a93f4b21066) | ok |
| enrol Carl Weiss | [`0xf9d73eec…`](https://explorer-bradbury.genlayer.com/tx/0xf9d73eec71eaeb0230ea21856164898fabd8be7424cf9ef51828a41a71870ce7) | ok |
| enrol Ana Torres in the Grandmaster quest | [`0x5ec8d7c5…`](https://explorer-bradbury.genlayer.com/tx/0x5ec8d7c552f3fb5c1cc522a532bbfd4ae28256aa0b972ae93070ead6394cb4b4) | ok |
| read the Diamond quest before the climb | [`0xf586cab8…`](https://explorer-bradbury.genlayer.com/tx/0xf586cab8e8442f69456da2812bfc86249fdf54f87d942b9887d878c9f3a47598) | ok: nobody yet: None of the enrolled players has reached 2000 rating on the Season 7 ladder. |
| read the Diamond quest after the climb | [`0xc53dd2f6…`](https://explorer-bradbury.genlayer.com/tx/0xc53dd2f6799ebcbf5e1fb7488e03f8ab67badac1cad518d5e0efee9d424c6ff2) | ok: met: Ana Torres, Ben Okafor (Zed Unknown leads but never enrolled), page pinned 055a15525fde…, quoted: “2 Ana Torres 2060 158” |
| claim for Carl Weiss (1720) | [`0xa146e606…`](https://explorer-bradbury.genlayer.com/tx/0xa146e606e051af3a2ba7102a3b877da4477803d0142a127425d15ac275a0f840) | rejected: no share for a player short of the goal |
| pay Ana Torres her half | [`0x018070c4…`](https://explorer-bradbury.genlayer.com/tx/0x018070c47f30aa3e87e5a891b99accdb7a3ad83006bffc2e7f723e00a094634c) | ok |
| pay Ben Okafor the rest | [`0x212b9b1f…`](https://explorer-bradbury.genlayer.com/tx/0x212b9b1ff3a42735549f8cc0c6596b007d4987802275178f2f39e2c2b74357a4) | ok: the whole 2x bounty paid in two shares |
| pay Ana Torres again | [`0x02f2c8b5…`](https://explorer-bradbury.genlayer.com/tx/0x02f2c8b59a65021bc32b8ecdac53f11c3be228b0fe414149d8099d9e0eee2298) | rejected: a share is paid once |
| close the Grandmaster quest after the deadline (last reading) | [`0x92d446c3…`](https://explorer-bradbury.genlayer.com/tx/0x92d446c35f9a3d4ca3b895a46e4237b1093aefe59b4ac7d9f6c7b02e7335ce73) | ok: nobody reached 2500: VOID, bounty back to the sponsor|


Every payout was settled from its own transfer once the paying transaction finalized:

| Payout | Kind | Finalized by | `settle_payout` | Result |
|---|---|---|---|---|
| 0 | prize 0.0001 GEN to Ana Torres | [`0x631fc54e…`](https://explorer-bradbury.genlayer.com/tx/0x631fc54eb27e0a6b058e2c107282dea5a1c2caf8efdadbf66a64a55b1815be22) | [`0x84c00254…`](https://explorer-bradbury.genlayer.com/tx/0x84c00254004aab6b3af35c9b7fd19d4abdea44bf538dc56fc00e44d3cd9232bb) | DELIVERED |
| 1 | prize 0.0001 GEN to Ben Okafor | [`0x4308fe9e…`](https://explorer-bradbury.genlayer.com/tx/0x4308fe9e049f71e7505df47ed35136b465dda1919cef3d2c4789b18ce9e3d638) | [`0x77a680cd…`](https://explorer-bradbury.genlayer.com/tx/0x77a680cdc593aa36d45c1257e0beb780892fc6768edfd75f0cbcab389954ded5) | DELIVERED |
| 2 | refund 0.0001 GEN to the sponsor | [`0x3b764fda…`](https://explorer-bradbury.genlayer.com/tx/0x3b764fdaed22b9314247d5bcb8641d26c2e1d6c52478432004c577b9e1a40bf3) | [`0x36eda64c…`](https://explorer-bradbury.genlayer.com/tx/0x36eda64c001bfec9244771cae3a684ab62f6b35534a0185a55eb7cabd6a5cd21) | DELIVERED |

Settling the same payout again is rejected ([`0x742f522f…`](https://explorer-bradbury.genlayer.com/tx/0x742f522f790f89cb40dbb47e5bf3549df9e32a4514dea29a00a2a7aaf1ba09ba)). Afterwards the contract holds exactly what it expects plus 0.0001 GEN sent with the post that reverted (unapproved host): Bradbury still moves such a call's value into the contract, and `get_accounting` reports it as unaccounted.

## How a quest resolves

1. **A page no player writes.** The url must be `https://` on a host the owner
   approved (or its subdomain); anything else is refused before it is read.
2. **No enrolling on a known result.** Every enrolment reads the page first and
   refuses a player it already shows meeting the goal.
3. **One narrow question.** The LLM sees the quest, the goal, the enrolled names
   and the page, fenced as data: which enrolled players does the page show meeting
   the goal? Unenrolled players are skipped. Text over 20,000 characters is
   refused, never cut.
4. **Consensus on who and the page hash, quote checked by text.** Each validator
   reads the page itself; the winners must match, every name must be on its own
   copy, and the leader's quote must be there and name a winner.

## Where the money goes

- The bounty stays in the contract until the quest ends. It leaves as:
  - **prize**: bounty ÷ the number of players meeting the goal at the deciding
    reading; the last of them takes the rounding remainder, so the whole bounty is paid;
  - **refund**: the whole bounty back to the sponsor, when the quest is VOID.
- Anyone can claim for an entry or close a quest; the money always goes to the player or sponsor.

## Payments and settlement

Every transfer is a recorded payout (sender and creation time). `settle_payout(payout_id, tx_hash, finalize_tx)`
has validators read the paying transaction (this contract's paying method for that payout, by the recorded
sender at the recorded time, finalized with a successful result) and its finalization, and check the
transfer was executed: `DELIVERED`, or `FAILED` and recoverable by the payee with `recover(to)`.
`get_accounting` is informational only.

## Limits

- Validators read what the page shows when asked. A player who met the goal and
  dropped back before anyone checked is not seen; check early.
- Names are first-come and one per address: the contract cannot tell two people
  with the same name apart. Enrol under the exact name the page shows.
- A page taken down for good keeps the bounty locked until it can be read.
- At most 64 players per quest.

## The app

https://questpay.cristhedev.com ([`app/`](app/)) reads finalized state and treats a write as done only when it is `FINALIZED` with `FINISHED_WITH_RETURN`
and reading the contract back shows the change. GEN amounts use BigInt only. Enrol appears only before the deadline; "read the page" only with players;
close only after the deadline; a pay button only for shares the contract would pay. `node app/check-actions.mjs app/index.html` (CI) asserts the controls.

## API

| Method | Who | Notes |
|---|---|---|
| `set_source(host, name)` | owner | approve a game host; empty name withdraws it |
| `post_quest(title, goal, url, deadline)` payable | anyone | the value is the bounty; title 5–120, goal 8–300 chars; deadline within a year |
| `enrol(quest_id, name)` | anyone | free, before the deadline; name 2–32 chars, unique per quest, one per address |
| `check(quest_id)` | anyone | before the deadline; returns how many met the goal |
| `claim(entry_id)` | anyone | pays a winner its share |
| `close(quest_id)` | anyone | after the deadline: last reading, then VOID and refund if nobody met it |
| `settle_payout(payout_id, tx_hash, finalize_tx)` / `recover(to)` | anyone / payee | |
| `get_quest`, `get_quests`, `get_entry`, `get_entries`, `get_sources`, `get_payout`, `get_payouts`, `get_accounting`, `get_recoverable` | view | |

## Run

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
genvm-lint check contracts/quest_pay.py
pytest tests/direct -v                         # 35 tests
python deploy/shrink.py contracts/quest_pay.py build/quest_pay.py --pack
SWAP="…" node tests/integration/bradbury.mjs build/quest_pay.py
```

Bradbury rejects deploys above ~20 KB; deploy the packed build (32.5 KB → 9.3 KB). CI re-runs the direct tests on it. The E2E pages are in [`evidence/`](evidence/).

## Tests (35 direct)

- **Posting**: approved hosts only, owner-only sources, title, goal, bounty and deadline validation.
- **Enrolment**: free, name format, a taken name (case and spacing ignored), one name per address, deadline, a player already meeting the goal refused.
- **Resolution**: nobody changes nothing; one or several winners resolve with page hash and quote, in enrolment order; a bad reading (unenrolled or duplicate name, name or quote not on the page, a quote naming no winner) is an LLM error; an unreadable page or one over the limit moves nothing.
- **Claims and close**: shares paid once, the remainder to the last; no share refused; close before the deadline refused; close after it resolves on a last reading or refunds the sponsor.
- **Settlement**: delivered and failed payouts, recovery by the payee, a transaction that is not this payout is rejected.

## License

MIT
