import React, { useState } from "react";
import { loadReceipt, shortAddr, shortHash } from "../utils/bidHelpers";
import RegisterCard from "./RegisterCard";
import CommitCard from "./CommitCard";
import RevealCard from "./RevealCard";
import ResultCard from "./ResultCard";

export default function BidderPortal({
  demoAccounts,
  demoIds,
  provider,
  tenderAddress,
  sealedBidAbi,
  tenderInfo,
  bidders,
  phase,
  result,
  receiptTick,
  onRegistered,
  onCommitted,
  onRevealed,
  onQueryResult,
  onNotify,
}) {
  const [selectedBidder, setSelectedBidder] = useState(demoAccounts[0]?.address || "");
  const activeBidder = selectedBidder || demoAccounts[0]?.address || "";

  const myRecord = bidders.find(
    (b) => b.account.toLowerCase() === activeBidder.toLowerCase()
  );
  const myReceipt = loadReceipt(tenderAddress, activeBidder);

  let statusLabel = "Not Registered";
  let statusClass = "pill pill-ended";
  if (myRecord) {
    if (myRecord.revealed) {
      statusLabel = `Revealed (${Number(myRecord.revealedPrice).toLocaleString()} ETB)`;
      statusClass = "pill pill-revealed";
    } else if (myRecord.committed && phase === "ended") {
      statusLabel = "Forfeited (Never Revealed)";
      statusClass = "pill pill-forfeited";
    } else if (myRecord.committed) {
      statusLabel = `Bid Sealed (Order #${myRecord.commitSeq})`;
      statusClass = "pill pill-sealed";
    } else {
      statusLabel = `Registered (${myRecord.name})`;
      statusClass = "pill pill-bidding";
    }
  }

  return (
    <div>
      {/* Active Bidder Switcher & Status Banner */}
      <section className="card bidder-bar">
        <div className="bidder-bar-left">
          <span className="label">Active Bidder Profile</span>
          <select
            value={activeBidder}
            onChange={(e) => setSelectedBidder(e.target.value)}
          >
            {demoAccounts.map((acc) => (
              <option key={acc.address} value={acc.address}>
                {acc.label} — {shortAddr(acc.address)}
              </option>
            ))}
          </select>
        </div>

        <div className="bidder-bar-right">
          <div>
            <span className="label">Your Status in This Tender</span>
            <span className={statusClass}>{statusLabel}</span>
          </div>
          <div>
            <span className="label">Saved Local Receipt</span>
            <span className="small mono">
              {myReceipt
                ? `${Number(myReceipt.price).toLocaleString()} ETB (${shortHash(myReceipt.bidHash)})`
                : "None yet"}
            </span>
          </div>
        </div>
      </section>

      <div className="grid-2">
        <RegisterCard
          demoAccounts={demoAccounts}
          demoIds={demoIds}
          tenderAddress={tenderAddress}
          selectedAccount={activeBidder}
          onAccountChange={setSelectedBidder}
          onSuccess={onRegistered}
          onNotify={onNotify}
        />

        <CommitCard
          demoAccounts={demoAccounts}
          provider={provider}
          tenderAddress={tenderAddress}
          sealedBidAbi={sealedBidAbi}
          requiredDepositEth={tenderInfo?.depositEth}
          selectedAccount={activeBidder}
          onAccountChange={setSelectedBidder}
          onCommitted={onCommitted}
          onNotify={onNotify}
        />

        <RevealCard
          demoAccounts={demoAccounts}
          provider={provider}
          tenderAddress={tenderAddress}
          sealedBidAbi={sealedBidAbi}
          selectedAccount={activeBidder}
          onAccountChange={setSelectedBidder}
          refreshTrigger={receiptTick}
          onRevealed={onRevealed}
          onNotify={onNotify}
        />

        <ResultCard
          phase={phase}
          isBuyTender={tenderInfo?.isBuyTender ?? true}
          result={result}
          forfeitedCollected={Boolean(tenderInfo?.forfeitedCollected)}
          showCollectButton={false}
          onQueryResult={onQueryResult}
        />
      </div>
    </div>
  );
}
