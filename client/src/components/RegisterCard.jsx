import React, { useState } from "react";
import { shortAddr } from "../utils/bidHelpers";

export default function RegisterCard({
  demoAccounts,
  demoIds,
  tenderAddress,
  selectedAccount,
  onAccountChange,
  onSuccess,
  onNotify,
}) {
  const [localAccount, setLocalAccount] = useState(demoAccounts[0]?.address || "");
  const [id, setId] = useState(demoIds[0]?.id || "FAYDA-1001");
  const [code, setCode] = useState("");
  const [sentSms, setSentSms] = useState(null);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);

  const activeAccount = selectedAccount || localAccount || demoAccounts[0]?.address || "";

  async function handleSendOtp() {
    if (!id.trim()) {
      onNotify("Enter your Fayda ID first.", "error");
      return;
    }
    setSending(true);
    try {
      const resp = await fetch("/api/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: id.trim() }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed to send verification code");
      setSentSms(data);
      setCode("");
      onNotify(`Verification code sent for ${data.name}. Check the simulated SMS box below.`, "info");
    } catch (err) {
      setSentSms(null);
      onNotify(`Could not send code: ${err.message}`, "error");
    } finally {
      setSending(false);
    }
  }

  async function handleRegister() {
    if (!id.trim() || !code.trim()) {
      onNotify("First click 'Send Code', then enter the 6-digit verification code.", "error");
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenderAddress,
          account: activeAccount,
          id: id.trim(),
          code: code.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Registration failed");
      setSentSms(null);
      setCode("");
      onNotify(
        `Registered ${data.name} (${shortAddr(activeAccount)})! Real ID stayed off-chain.`,
        "success"
      );
      await onSuccess();
    } catch (err) {
      onNotify(`Registration rejected: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="card-header">
        <h2>
          1. Register with Fayda ID <span className="badge">FR12</span>
        </h2>
      </div>
      <p className="small muted">
        Enter your Fayda ID and click <strong>Send Code</strong>. Your real ID never goes on-chain—only a scrambled, tender-specific{" "}
        <code>personCode</code>.
      </p>

      <div className="hint-box">
        <strong>Demo Fayda IDs (click to fill):</strong>
        <div className="hint-list">
          {demoIds.map((d) => (
            <div
              key={d.id}
              className="hint-item"
              title="Click to fill Fayda ID"
              onClick={() => {
                setId(d.id);
                setSentSms(null);
                setCode("");
              }}
            >
              <span>
                <strong>{d.id}</strong>
              </span>
              <span className="muted">{d.name}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="regAccount">Select Local Account</label>
        <select
          id="regAccount"
          value={activeAccount}
          onChange={(e) => {
            setLocalAccount(e.target.value);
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
        <label htmlFor="regId">Step 1: Fayda ID</label>
        <div className="row">
          <input
            id="regId"
            type="text"
            value={id}
            onChange={(e) => {
              setId(e.target.value);
              setSentSms(null);
            }}
            placeholder="FAYDA-1001"
          />
          <button
            className="btn btn-secondary"
            type="button"
            disabled={sending}
            onClick={handleSendOtp}
          >
            {sending ? "Sending…" : "Send Code"}
          </button>
        </div>
      </div>

      {sentSms && (
        <div className="banner banner-info" style={{ marginBottom: 12 }}>
          <strong>Simulated Fayda SMS</strong> ({sentSms.name}): Your verification code is{" "}
          <code style={{ fontSize: "1rem", fontWeight: 700 }}>{sentSms.demoOtp}</code>
        </div>
      )}

      <div className="field">
        <label htmlFor="regCode">Step 2: Enter Verification Code</label>
        <input
          id="regCode"
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="6-digit code from SMS"
        />
      </div>

      <button
        className="btn btn-primary"
        type="button"
        disabled={busy}
        onClick={handleRegister}
      >
        {busy ? "Verifying…" : "Verify & Register"}
      </button>
    </section>
  );
}
