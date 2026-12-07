# Demo app

A static page that talks to the contract deployed on GenLayer Testnet Bradbury (address in the page header).
Reads work without a wallet; writes go through MetaMask.

Files:
- `index.html` — the page
- `gl.js` — wallet + read/write helpers
- `app.css` — shared styles
- `check-actions.mjs` — asserts which controls the page shows per state, time and entry (`node app/check-actions.mjs app/index.html`, runs in CI)
- `genlayer.js` — not committed; a browser bundle of `genlayer-js@2.1.0` (Bradbury Phase 3):

```bash
npm i genlayer-js@2.1.0 esbuild
printf 'export { createClient, createAccount, MessageType, encodeExternalMessageFeeParams } from "genlayer-js";\nexport { testnetBradbury } from "genlayer-js/chains";\n' > entry.js
npx esbuild entry.js --bundle --format=esm --minify --platform=browser --outfile=app/genlayer.js
```

Paying calls (see the API table) send GEN out of the contract as an
external message, whose gas comes from the calling transaction's fee deposit: `gl.js` adds an External message
allocation for the payee (100k gas at 1 gwei). A paying call sent without that allocation still succeeds but
the transfer is never executed.

Serve the folder with any static server (`python -m http.server -d app`). The page loads its fonts from Google Fonts.
