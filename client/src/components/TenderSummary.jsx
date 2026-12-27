import React from "react";
import { formatTime } from "../utils/bidHelpers";

export default function TenderSummary({
  tenderAddress,
  tenderInfo,
  phase,
  showOrganizerControls = true,
  onAdvancePhase,
  onRefresh,
}) {
  if (!tenderInfo) {
    return (
      <section className="card summary-card">
        <div className="muted">Loading tender details from blockchain…</div>
      </section>
    );
  }

  const phaseBadge =
    phase === "bidding"
      ? { text: "BIDDING OPEN", cls: "pill pill-bidding", meta: `Closes: ${formatTime(tenderInfo.biddingDeadline)}` }
      : phase === "reveal"
      ? { text: "REVEAL OPEN", cls: "pill pill-reveal", meta: `Reveal closes: ${formatTime(tenderInfo.revealDeadline)}` }
      : { text: "FINALIZED", cls: "pill pill-ended", meta: `Ended: ${formatTime(tenderInfo.revealDeadline)}` };

  return (
    <section className="card summary-card">
      <div className="summary-grid">
        <div>
          <span className="label">Item</span>
          <div className="value-lg">{tenderInfo.item}</div>
          <div className="row mt-4">
            <span className="mono small muted">{tenderAddress}</span>
            <span className="pill pill-sealed">
              {tenderInfo.isBuyTender ? "BUY · Lowest Wins" : "SELL · Highest Wins"}
            </span>
          </div>
        </div>
        <div>
          <span className="label">Phase</span>
          <div className="row">
            <span className={phaseBadge.cls}>{phaseBadge.text}</span>
          </div>
          <div className="small muted mt-4">{phaseBadge.meta}</div>
        </div>
        <div>
          <span className="label">Required Deposit</span>
          <div className="value-lg">{tenderInfo.depositEth} ETH</div>
          <div className="small muted">Refunded on valid reveal</div>
        </div>
        <div>
          <span className="label">Counts</span>
          <div className="value-lg">
            {tenderInfo.bidderCount} / {tenderInfo.committedCount} / {tenderInfo.revealedCount}
          </div>
          <div className="small muted">Registered / Sealed / Revealed</div>
        </div>
      </div>

      <div className="phase-controls">
        <div className="small muted">
          {showOrganizerControls ? (
            <>
              <strong>Organizer Demo Controls:</strong> End the current stage early by advancing the local Hardhat clock.
            </>
          ) : (
            <>
              <strong>Live Blockchain State:</strong> Click Refresh to sync the latest block and tender status.
            </>
          )}
        </div>
        <div className="row">
          {showOrganizerControls && (
            <>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={phase !== "bidding"}
                onClick={() => onAdvancePhase("reveal")}
              >
                End Bidding Early → Reveal
              </button>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                disabled={phase === "ended"}
                onClick={() => onAdvancePhase("end")}
              >
                End Reveal Early → Finalize
              </button>
            </>
          )}
          <button className="btn btn-ghost btn-sm" type="button" onClick={onRefresh}>
            Refresh
          </button>
        </div>
      </div>
    </section>
  );
}
