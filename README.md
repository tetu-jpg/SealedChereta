# SealedChereta — Blockchain Tender Demo

A commit–reveal sealed-bid tender (*chereta*) Web3 application running on a local Hardhat blockchain. No bidder or organizer can read a submitted price before bidding closes, and no one can alter a bid afterwards.

## Key Features
- **Commit–Reveal Bidding (`SealedBid.sol`):** Bidders submit `keccak256(abi.encode(price, secret, bidder, tender))` with an exact fixed deposit (`1.0 ETH`).
- **Anti-Cheating Guarantees:**
  - Unregistered accounts are rejected.
  - Copy-pasting another bidder's hash cannot be revealed (hash binds `msg.sender` and the tender address).
  - Changing the price or using the wrong 32-byte secret is rejected.
  - Unrevealed bids forfeit their deposit to the organizer after reveal closes.
  - Ties on the lowest price are won by the earlier sealed bid (`commitSeq`).
- **Simulated Fayda ID Check (`FR12`):** The local server verifies demo IDs (`FAYDA-1001`, `FAYDA-1002`, `FAYDA-1003`) and sends only a scrambled `personCode` on-chain, preventing duplicate registration by the same person.
- **Multi-Tender Support (`TenderFactory.sol`):** Create and inspect multiple tenders directly from the UI.
- **Receipt Persistence:** Secrets are saved in `localStorage` and can be downloaded/loaded as `.json` receipts.

## Quick Start (One Command)
```powershell
npm start
```
This starts the local Hardhat blockchain, deploys `TenderFactory` and a demo tender, and starts the web UI at **http://localhost:3000**.

## Manual Start (Separate Terminals)
1. Terminal 1 — keep the local Hardhat node running:
   ```powershell
   npm run node
   ```
2. Terminal 2 — deploy contracts:
   ```powershell
   npm run deploy
   ```
3. Terminal 2 (or 3) — start the web demo server:
   ```powershell
   npm run server
   ```

## Run Automated Tests
```powershell
npm test
```

## Demo Walkthrough (3 Bidders + 1 Cheating Attempt)
1. **Register Bidders:** Use the 3 demo IDs (`FAYDA-1001 / 1111`, `FAYDA-1002 / 2222`, `FAYDA-1003 / 3333`) with Accounts `#1`, `#2`, and `#3`.
2. **Submit Sealed Bids:** Bid e.g. `45000` (Account #1), `45000` (Account #2), and `52000` (Account #3) with `1.0 ETH` deposit each.
3. **End Bidding Early:** Click **End Bidding Early → Reveal**.
4. **Test Cheating & Reveal:** Try changing Account #2's revealed price from `45000` to `40000` (rejected by the contract!), then reveal Account #1 and Account #2 with their true prices (`45000`) and leave Account #3 unrevealed.
5. **Finalize:** Click **End Reveal Early → Finalize**. Account #1 wins the tie (sealed earlier), and the organizer can click **Collect Forfeited Deposits** to claim Account #3's `1.0 ETH`.
