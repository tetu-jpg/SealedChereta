import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { extractError, loadReceipt, shortAddr } from "../utils/bidHelpers";

export default function RevealCard({
  demoAccounts,
  provider,
  tenderAddress,
  sealedBidAbi,
  selectedAccount,
  onAccountChange,
  refreshTrigger,
  onRevealed,
  onNotify,
}) {
  const [account, setAccount] = useState(demoAccounts[0]?.address || "");
  const [price, setPrice] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (selectedAccount) setAccount(selectedAccount);
  }, [selectedAccount]);

  const activeAccount = account || demoAccounts[0]?.address || "";

  useEffect(() => {
    const saved = loadReceipt(tenderAddress, activeAccount);
    if (saved) {
      setPrice(saved.price || "");
      setSecret(saved.secret || "");
    } else {
      setPrice("");
      setSecret("");
    }
  }, [tenderAddress, activeAccount, refreshTrigger]);

  async function handleReveal() {
    if (price === "" || !secret.trim()) {
      onNotify("Provide both the price and secret to reveal.", "error");
      return;
    }
    setBusy(true);
    try {
      const signer = await provider.getSigner(activeAccount);
      const tender = new ethers.Contract(tenderAddress, sealedBidAbi, signer);
      const tx = await tender.revealBid(BigInt(price), secret.trim());
      await tx.wait();
      onNotify(
        `Bid revealed (${Number(price).toLocaleString()} ETB) and deposit refunded!`,
        "success"
      );
      await onRevealed();
    } catch (err) {
      onNotify(`Reveal rejected: ${extractError(err)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  function handleLoadFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed.bidder) setAccount(parsed.bidder);
        if (parsed.price) setPrice(String(parsed.price));
        if (parsed.secret) setSecret(parsed.secret);
        onNotify("Receipt loaded into reveal form.", "info");
      } catch {
        onNotify("Invalid JSON receipt file.", "error");
      }
    };
    reader.readAsText(file);
  }

  return (
    <section className="card">
      <div className="card-header">
        <h2>
          3. Reveal Bid <span className="badge">FR5–FR7</span>
        </h2>
      </div>
      <p className="small muted">
        Reveal your original price and secret during the reveal phase to get your deposit back. Try changing the price or secret to test anti-cheating rejection.
      </p>

      <div className="field">
        <label htmlFor="revealAccount">Bidder Account</label>
        <select
          id="revealAccount"
          value={activeAccount}
          onChange={(e) => {
            setAccount(e.target.value);
            if (onAccountChange) onAccountChange(e.target.value);
          }}
        >
          {demoAccounts.map((acc) => (
            <option key={acc.address} value={acc.address}>
              {acc.label} — {shortAddr(acc.address)}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="revealPrice">Revealed Price (ETB)</label>
        <input
          id="revealPrice"
          type="number"
          min="0"
          step="1"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="Loaded from saved receipt"
        />
      </div>

      <div className="field">
        <label htmlFor="revealSecret">Secret (bytes32)</label>
        <input
          id="revealSecret"
          type="text"
          className="mono small"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          placeholder="0x..."
        />
      </div>

      <div className="row">
        <button
          className="btn btn-primary"
          type="button"
          disabled={busy}
          onClick={handleReveal}
        >
          {busy ? "Revealing…" : "Reveal Bid & Refund Deposit"}
        </button>
        <label className="btn btn-secondary file-label">
          Load Receipt
          <input type="file" accept=".json" hidden onChange={handleLoadFile} />
        </label>
      </div>
    </section>
  );
}
