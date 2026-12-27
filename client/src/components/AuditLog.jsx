import React from "react";
import { shortHash } from "../utils/bidHelpers";

export default function AuditLog({ events }) {
  return (
    <section className="card">
      <div className="card-header">
        <h2>On-Chain Audit Trail (Events)</h2>
        <span className="small muted">Immutable logs emitted by SealedBid.sol</span>
      </div>
      <div className="audit-log">
        {events.length === 0 ? (
          <div className="muted small">No events emitted yet.</div>
        ) : (
          events.map((ev, i) => (
            <div key={`${ev.tx}-${i}`} className="audit-item">
              <div>
                <strong>{ev.label}</strong> — {ev.detail}
              </div>
              <div className="mono small muted">
                blk #{ev.block} · {shortHash(ev.tx)}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
