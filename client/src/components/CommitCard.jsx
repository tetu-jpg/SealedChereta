import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import {
  downloadJson,
  extractError,
  generateSecret,
  loadReceipt,
  saveReceipt,
  shortAddr,
  shortHash,
} from "../utils/bidHelpers";

export default function CommitCard({
  demoAccounts,
  provider,
  tenderAddress,
  sealedBidAbi,
  requiredDepositEth,
  selectedAccount,
  onAccountChange,
  onCommitted,
  onNotify,
}) {
  const [account, setAccount] = useState(demoAccounts[0]?.address || "");
  const [price, setPrice] = useState("");
  const [deposit, setDeposit] = useState(requiredDepositEth || "1.0");
  const [customDeposit, setCustomDeposit] = useState(false);
  const [secret, setSecret] = useState(() => generateSecret());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (requiredDepositEth && !customDeposit) setDeposit(requiredDepositEth);
  }, [requiredDepositEth, customDeposit]);

  const activeAccount = selectedAccount || account || demoAccounts[0]?.address || "";

  async function handleCommit() {
    if (!price || Number(price) <= 0) {
      onNotify("Enter a positive integer bid price.", "error");
      return;
    }
    setBusy(true);
    try {
      const signer = await provider.getSigner(activeAccount);
      const tender = new ethers.Contract(tenderAddress, sealedBidAbi, signer);
      const bidHash = ethers.keccak256(
        ethers.AbiCoder.defaultAbiCoder().encode(
          ["uint256", "bytes32", "address", "address"],
          [BigInt(price), secret, activeAccount, tenderAddress]
        )
      );

      const tx = await tender.commitBid(bidHash, {
        value: ethers.parseEther(String(deposit)),
      });
      await tx.wait();

      const receipt = {
        tenderAddress,
        bidder: activeAccount,
        price: String(price),
        secret,
        bidHash,
        savedAt: new Date().toISOString(),
      };
      saveReceipt(receipt);
      setSecret(generateSecret());
      setPrice("");
      onNotify(
        `Sealed bid submitted! Hash ${shortHash(bidHash)} stored on-chain. Receipt saved in localStorage.`,
        "success"
      );
      await onCommitted(activeAccount);
    } catch (err) {
      onNotify(`Bid rejected: ${extractError(err)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadReceipt() {
    const saved = loadReceipt(tenderAddress, activeAccount);
    if (!saved) {
      onNotify("Submit a sealed bid for this account first to download its receipt.", "error");
      return;
    }
    downloadJson(saved, `bid-receipt-${shortAddr(activeAccount)}.json`);
  }

  return (
    <section className="card">
      <div className="card-header">
        <h2>
          2. Submit Sealed Bid <span className="badge">FR3–FR4</span>
        </h2>
      </div>
      <p className="small muted">
        Only <code>keccak256(price, secret, bidder, tender)</code> is sent on-chain with the fixed deposit. Secrets are saved in{" "}
        <code>localStorage</code> and can be downloaded as a JSON receipt.
      </p>

      <div className="field">
        <label htmlFor="commitAccount">Bidder Account</label>
        <select
          id="commitAccount"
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

      <div className="grid-2-tight">
        <div className="field">
          <label htmlFor="commitPrice">Bid Price (integer, ETB)</label>
          <input
            id="commitPrice"
            type="number"
            min="1"
            step="1"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="e.g. 45000"
          />
        </div>
        <div className="field">
          <label htmlFor="commitDeposit">Deposit Sent (ETH — fixed at {requiredDepositEth || "1.0"})</label>
          <input
            id="commitDeposit"
            type="text"
            value={deposit}
            readOnly={!customDeposit}
            onChange={(e) => setDeposit(e.target.value)}
          />
          <label className="small muted row mt-4" style={{ fontWeight: 400, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={customDeposit}
              onChange={(e) => {
                setCustomDeposit(e.target.checked);
                if (!e.target.checked && requiredDepositEth) setDeposit(requiredDepositEth);
              }}
            />
            Edit deposit (to test wrong-deposit rejection)
          </label>
        </div>
      </div>

      <div className="field">
        <label htmlFor="commitSecret">32-byte Secret (auto-generated)</label>
        <div className="row">
          <input
            id="commitSecret"
            type="text"
            className="mono small"
            value={secret}
            readOnly
          />
          <button
            className="btn btn-ghost btn-sm"
            type="button"
            onClick={() => setSecret(generateSecret())}
          >
            New
          </button>
        </div>
      </div>

      <div className="row">
        <button
          className="btn btn-primary"
          type="button"
          disabled={busy}
          onClick={handleCommit}
        >
          {busy ? "Sealing…" : "Seal & Submit Bid"}
        </button>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={handleDownloadReceipt}
        >
          Download Receipt
        </button>
      </div>
    </section>
  );
}
