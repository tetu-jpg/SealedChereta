import React, { useState } from "react";

export default function CreateTenderModal({ open, onClose, onCreated, onNotify }) {
  const [item, setItem] = useState("");
  const [depositEth, setDepositEth] = useState("1.0");
  const [duration, setDuration] = useState(60);
  const [isBuyTender, setIsBuyTender] = useState(true);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  async function handleCreate() {
    if (!item.trim()) {
      onNotify("Enter a tender item description.", "error");
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch("/api/create-tender", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: item.trim(),
          biddingMinutes: Number(duration || 60),
          revealMinutes: Number(duration || 60),
          depositEth,
          isBuyTender,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed to deploy tender");
      setItem("");
      onClose();
      await onCreated(data.tenderAddress);
    } catch (err) {
      onNotify(`Create tender failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="card-header">
        <h2>Create New Tender (TenderFactory)</h2>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="grid-4">
        <div className="field span-2">
          <label htmlFor="newItem">Tender Item</label>
          <input
            id="newItem"
            type="text"
            value={item}
            onChange={(e) => setItem(e.target.value)}
            placeholder="e.g. Solar Backup Kits (20 Units)"
          />
        </div>
        <div className="field">
          <label htmlFor="newDeposit">Deposit (ETH)</label>
          <input
            id="newDeposit"
            type="number"
            step="0.1"
            min="0.01"
            value={depositEth}
            onChange={(e) => setDepositEth(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="newDuration">Stage Duration (mins)</label>
          <input
            id="newDuration"
            type="number"
            min="1"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </div>
        <div className="field span-2">
          <label htmlFor="newMode">Tender Type</label>
          <select
            id="newMode"
            value={isBuyTender ? "buy" : "sell"}
            onChange={(e) => setIsBuyTender(e.target.value === "buy")}
          >
            <option value="buy">Buy / Procurement (Lowest Price Wins)</option>
            <option value="sell">Sell / Auction (Highest Price Wins)</option>
          </select>
        </div>
      </div>
      <div className="actions">
        <button
          className="btn btn-primary"
          type="button"
          disabled={busy}
          onClick={handleCreate}
        >
          {busy ? "Deploying…" : "Deploy Tender On-Chain"}
        </button>
      </div>
    </section>
  );
}
