import { ethers } from "ethers";

const STORAGE_PREFIX = "sealed_chereta_receipt_";

export function shortAddr(addr) {
  if (!addr) return "—";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function shortHash(h) {
  if (!h || h === ethers.ZeroHash) return "—";
  return `${h.slice(0, 10)}…${h.slice(-6)}`;
}

export function formatTime(ts) {
  return new Date(Number(ts) * 1000).toLocaleString();
}

export function generateSecret() {
  return ethers.hexlify(ethers.randomBytes(32));
}

export function extractError(err) {
  if (err?.shortMessage) return err.shortMessage;
  if (err?.reason) return err.reason;
  if (err?.info?.error?.message) return err.info.error.message;
  return err?.message || "Transaction failed";
}

function receiptKey(tenderAddr, bidderAddr) {
  return `${STORAGE_PREFIX}${tenderAddr.toLowerCase()}_${bidderAddr.toLowerCase()}`;
}

export function saveReceipt(receipt) {
  localStorage.setItem(
    receiptKey(receipt.tenderAddress, receipt.bidder),
    JSON.stringify(receipt)
  );
}

export function loadReceipt(tenderAddr, bidderAddr) {
  if (!tenderAddr || !bidderAddr) return null;
  const raw = localStorage.getItem(receiptKey(tenderAddr, bidderAddr));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
