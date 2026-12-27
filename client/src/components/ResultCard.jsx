import React from "react";
import { shortAddr } from "../utils/bidHelpers";

export default function ResultCard({
  phase,
  isBuyTender = true,
  result,
  forfeitedCollected,
  showCollectButton = true,
  onQueryResult,
  onCollectForfeited,
}) {
  return (
    <section className="card">
      <div className="card-header">
        <h2>
          4. Results &amp; Forfeited Deposits <span className="badge">FR8–FR10</span>
        </h2>
      </div>
      <p className="small muted">
        {isBuyTender
          ? "Lowest valid revealed price wins; ties go to the earlier sealed bid."
          : "Highest valid revealed price wins; ties go to the earlier sealed bid."}{" "}
        Deposits from unrevealed bids go to the organizer after reveal ends.
      </p>

      <div className={`result-box ${result?.hasValidBid ? "result-winner" : ""}`}>
        {phase !== "ended" || !result ? (
          <div className="muted small">
            Winner will be displayed here once the reveal phase ends.
          </div>
        ) : !result.hasValidBid ? (
          <div className="small">
            <strong>No valid revealed bids.</strong>
          </div>
        ) : (
          <>
            <div className="small muted">
              Official Winner (lowest price; ties broken by earliest commit)
            </div>
            <div className="value-lg mt-4">{result.winnerName}</div>
            <div className="small mt-4">
              Winning Price: <strong>{Number(result.price).toLocaleString()} ETB</strong> · Account:{" "}
              <span className="mono">{shortAddr(result.winnerAddress)}</span> · Commit Order:{" "}
              <strong>#{result.commitSequence}</strong>
            </div>
          </>
        )}
      </div>

      <div className="row mt-12">
        <button className="btn btn-primary" type="button" onClick={onQueryResult}>
          Query Official Result
        </button>
        {showCollectButton && (
          <button
            className="btn btn-danger"
            type="button"
            disabled={phase !== "ended" || forfeitedCollected}
            onClick={onCollectForfeited}
          >
            {forfeitedCollected ? "Forfeited Collected" : "Collect Forfeited Deposits"}
          </button>
        )}
      </div>
    </section>
  );
}
