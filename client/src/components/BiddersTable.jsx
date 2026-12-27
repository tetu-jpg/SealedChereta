import React from "react";
import { shortAddr, shortHash } from "../utils/bidHelpers";

export default function BiddersTable({ bidders, phase }) {
  return (
    <section className="card">
      <div className="card-header">
        <h2>
          Tender Participants &amp; Bids <span className="badge">FR11</span>
        </h2>
        <span className="small muted">
          Publicly auditable directly from the smart contract
        </span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Name</th>
              <th>Account</th>
              <th>Saved Bid Hash</th>
              <th>Order</th>
              <th>Status</th>
              <th>Revealed Price</th>
            </tr>
          </thead>
          <tbody>
            {bidders.length === 0 ? (
              <tr>
                <td colSpan="7" className="muted center">
                  No bidders registered yet.
                </td>
              </tr>
            ) : (
              bidders.map((b, idx) => {
                let statusBadge = <span className="pill pill-ended">Registered</span>;
                if (b.revealed) {
                  statusBadge = <span className="pill pill-revealed">Revealed</span>;
                } else if (b.committed && phase === "ended") {
                  statusBadge = <span className="pill pill-forfeited">Forfeited</span>;
                } else if (b.committed) {
                  statusBadge = <span className="pill pill-sealed">Sealed</span>;
                }

                return (
                  <tr key={b.account}>
                    <td>{idx + 1}</td>
                    <td>
                      <strong>{b.name}</strong>
                    </td>
                    <td className="mono small">{shortAddr(b.account)}</td>
                    <td className="mono small" title={b.hash}>
                      {shortHash(b.hash)}
                    </td>
                    <td>{b.committed ? `#${b.commitSeq}` : "—"}</td>
                    <td>{statusBadge}</td>
                    <td>
                      {b.revealed ? (
                        <strong>{Number(b.revealedPrice).toLocaleString()} ETB</strong>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
