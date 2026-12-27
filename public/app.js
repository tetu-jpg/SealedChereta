/* global ethers */
(function () {
  const STORAGE_PREFIX = "sealed_chereta_receipt_";

  let config = null;
  let provider = null;
  let currentTenderAddress = null;
  let lastSavedReceipt = null;

  const $ = (id) => document.getElementById(id);

  function showBanner(message, type = "info") {
    const el = $("statusBanner");
    el.textContent = message;
    el.className = `banner banner-${type}`;
    el.classList.remove("hidden");
  }

  function clearBanner() {
    $("statusBanner").classList.add("hidden");
  }

  function shortAddr(addr) {
    if (!addr) return "—";
    return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
  }

  function shortHash(h) {
    if (!h || h === ethers.ZeroHash) return "—";
    return `${h.slice(0, 10)}…${h.slice(-6)}`;
  }

  function formatTime(ts) {
    return new Date(Number(ts) * 1000).toLocaleString();
  }

  function generateSecret() {
    return ethers.hexlify(ethers.randomBytes(32));
  }

  function receiptKey(tenderAddr, bidderAddr) {
    return `${STORAGE_PREFIX}${tenderAddr.toLowerCase()}_${bidderAddr.toLowerCase()}`;
  }

  function saveReceipt(receipt) {
    localStorage.setItem(receiptKey(receipt.tenderAddress, receipt.bidder), JSON.stringify(receipt));
    lastSavedReceipt = receipt;
  }

  function loadReceipt(tenderAddr, bidderAddr) {
    const raw = localStorage.getItem(receiptKey(tenderAddr, bidderAddr));
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function downloadJson(obj, filename) {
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

  function extractError(err) {
    if (err?.shortMessage) return err.shortMessage;
    if (err?.reason) return err.reason;
    if (err?.info?.error?.message) return err.info.error.message;
    return err?.message || "Transaction failed";
  }

  function getTenderContract(runner) {
    return new ethers.Contract(currentTenderAddress, config.sealedBidAbi, runner || provider);
  }

  function getFactoryContract(runner) {
    return new ethers.Contract(config.factoryAddress, config.factoryAbi, runner || provider);
  }

  function populateAccountSelects() {
    const selects = ["regAccount", "commitAccount", "revealAccount"];
    selects.forEach((id) => {
      const sel = $(id);
      sel.innerHTML = "";
      config.demoAccounts.forEach((acc) => {
        const opt = document.createElement("option");
        opt.value = acc.address;
        opt.textContent = `${acc.label} — ${shortAddr(acc.address)}`;
        sel.appendChild(opt);
      });
    });
  }

  function renderDemoIdHints() {
    const container = $("demoIdHints");
    container.innerHTML = "";
    config.demoIds.forEach((d) => {
      const div = document.createElement("div");
      div.className = "hint-item";
      div.title = "Click to fill ID and code";
      div.innerHTML = `<span><strong>${d.id}</strong> / code <code>${d.code}</code></span><span class="muted">${d.name}</span>`;
      div.addEventListener("click", () => {
        $("regId").value = d.id;
        $("regCode").value = d.code;
      });
      container.appendChild(div);
    });
  }

  async function refreshTenderList(selectAddress) {
    const factory = getFactoryContract(provider);
    const tenders = await factory.getTenders();
    const sel = $("tenderSelect");
    sel.innerHTML = "";

    for (let i = tenders.length - 1; i >= 0; i--) {
      const addr = tenders[i];
      const t = new ethers.Contract(addr, config.sealedBidAbi, provider);
      const item = await t.item();
      const opt = document.createElement("option");
      opt.value = addr;
      opt.textContent = `${item} (${shortAddr(addr)})`;
      sel.appendChild(opt);
    }

    if (selectAddress && tenders.includes(selectAddress)) {
      currentTenderAddress = selectAddress;
    } else if (!currentTenderAddress || !tenders.includes(currentTenderAddress)) {
      currentTenderAddress = tenders[tenders.length - 1];
    }
    sel.value = currentTenderAddress;
  }

  function syncRevealFormFromStorage() {
    if (!currentTenderAddress) return;
    const bidder = $("revealAccount").value;
    const saved = loadReceipt(currentTenderAddress, bidder);
    if (saved) {
      $("revealPrice").value = saved.price;
      $("revealSecret").value = saved.secret;
    } else {
      $("revealPrice").value = "";
      $("revealSecret").value = "";
    }
  }

  async function refreshTenderState() {
    if (!currentTenderAddress) return;
    const tender = getTenderContract(provider);
    const info = await tender.getTenderInfo();

    const now = Number(info._blockTimestamp);
    const biddingDeadline = Number(info._biddingDeadline);
    const revealDeadline = Number(info._revealDeadline);
    const depositEth = ethers.formatEther(info._deposit);

    $("tenderItem").textContent = info._item;
    $("tenderAddress").textContent = currentTenderAddress;
    $("tenderDeposit").textContent = `${depositEth} ETH`;
    $("commitDeposit").value = depositEth;
    $("tenderCounts").textContent = `${info._bidderCount} / ${info._committedCount} / ${info._revealedCount}`;

    const badge = $("phaseBadge");
    let phase = "bidding";
    if (now < biddingDeadline) {
      phase = "bidding";
      badge.textContent = "BIDDING OPEN";
      badge.className = "pill pill-bidding";
      $("phaseMeta").textContent = `Closes: ${formatTime(biddingDeadline)}`;
    } else if (now < revealDeadline) {
      phase = "reveal";
      badge.textContent = "REVEAL OPEN";
      badge.className = "pill pill-reveal";
      $("phaseMeta").textContent = `Reveal closes: ${formatTime(revealDeadline)}`;
    } else {
      phase = "ended";
      badge.textContent = "FINALIZED";
      badge.className = "pill pill-ended";
      $("phaseMeta").textContent = `Ended: ${formatTime(revealDeadline)}`;
    }

    $("endBiddingBtn").disabled = phase !== "bidding";
    $("endRevealBtn").disabled = phase === "ended";
    $("collectForfeitedBtn").disabled = phase !== "ended" || info._forfeitedCollected;

    await renderBiddersTable(tender, phase);
    await renderAuditLog(tender);

    if (phase === "ended") {
      await showOfficialResult(tender);
    } else {
      $("resultBox").className = "result-box";
      $("resultBox").innerHTML = `<div class="muted small">Winner will be displayed here once the reveal phase ends.</div>`;
    }
  }

  async function renderBiddersTable(tender, phase) {
    const data = await tender.getAllBidders();
    const tbody = $("biddersTableBody");
    const len = data.accounts.length;

    if (len === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="muted center">No bidders registered yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = "";
    for (let i = 0; i < len; i++) {
      const committed = data.committed[i];
      const revealed = data.revealed[i];
      let statusBadge = `<span class="pill pill-ended">Registered</span>`;
      if (revealed) {
        statusBadge = `<span class="pill pill-revealed">Revealed</span>`;
      } else if (committed && phase === "ended") {
        statusBadge = `<span class="pill pill-forfeited">Forfeited</span>`;
      } else if (committed) {
        statusBadge = `<span class="pill pill-sealed">Sealed</span>`;
      }

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${i + 1}</td>
        <td><strong>${data.names[i]}</strong></td>
        <td class="mono small">${shortAddr(data.accounts[i])}</td>
        <td class="mono small" title="${data.hashes[i]}">${shortHash(data.hashes[i])}</td>
        <td>${committed ? `#${data.commitSeqs[i]}` : "—"}</td>
        <td>${statusBadge}</td>
        <td>${revealed ? `<strong>${Number(data.revealedPrices[i]).toLocaleString()} ETB</strong>` : "—"}</td>
      `;
      tbody.appendChild(tr);
    }
  }

  async function renderAuditLog(tender) {
    const logEl = $("auditLog");
    const events = [];

    const regLogs = await tender.queryFilter(tender.filters.BidderRegistered(), 0, "latest");
    regLogs.forEach((e) =>
      events.push({
        block: e.blockNumber,
        index: e.index,
        label: "BidderRegistered",
        detail: `${e.args.name} (${shortAddr(e.args.account)}) — personCode ${shortHash(e.args.personCode)}`,
        tx: e.transactionHash,
      })
    );

    const comLogs = await tender.queryFilter(tender.filters.BidCommitted(), 0, "latest");
    comLogs.forEach((e) =>
      events.push({
        block: e.blockNumber,
        index: e.index,
        label: "BidCommitted",
        detail: `${shortAddr(e.args.bidder)} sealed hash ${shortHash(e.args.bidHash)} (order #${e.args.commitSeq})`,
        tx: e.transactionHash,
      })
    );

    const revLogs = await tender.queryFilter(tender.filters.BidRevealed(), 0, "latest");
    revLogs.forEach((e) =>
      events.push({
        block: e.blockNumber,
        index: e.index,
        label: "BidRevealed",
        detail: `${e.args.name} revealed ${Number(e.args.price).toLocaleString()} ETB (refunded ${ethers.formatEther(e.args.refundedDeposit)} ETH)`,
        tx: e.transactionHash,
      })
    );

    const forLogs = await tender.queryFilter(tender.filters.ForfeitedCollected(), 0, "latest");
    forLogs.forEach((e) =>
      events.push({
        block: e.blockNumber,
        index: e.index,
        label: "ForfeitedCollected",
        detail: `Organizer collected ${ethers.formatEther(e.args.amount)} ETH (${e.args.unrevealedCount} unrevealed bid(s))`,
        tx: e.transactionHash,
      })
    );

    if (events.length === 0) {
      logEl.innerHTML = `<div class="muted small">No events emitted yet.</div>`;
      return;
    }

    events.sort((a, b) => (b.block !== a.block ? b.block - a.block : b.index - a.index));
    logEl.innerHTML = "";
    events.forEach((ev) => {
      const div = document.createElement("div");
      div.className = "audit-item";
      div.innerHTML = `
        <div><strong>${ev.label}</strong> — ${ev.detail}</div>
        <div class="mono small muted">blk #${ev.block} · ${shortHash(ev.tx)}</div>
      `;
      logEl.appendChild(div);
    });
  }

  async function showOfficialResult(tender) {
    const res = await tender.result();
    const box = $("resultBox");
    if (!res.hasValidBid) {
      box.className = "result-box";
      box.innerHTML = `<div class="small"><strong>No valid revealed bids.</strong></div>`;
      return;
    }
    box.className = "result-box result-winner";
    box.innerHTML = `
      <div class="small muted">Official Winner (lowest price; ties broken by earliest commit)</div>
      <div class="value-lg mt-4">${res.winnerName}</div>
      <div class="small mt-4">
        Winning Price: <strong>${Number(res.price).toLocaleString()} ETB</strong> ·
        Account: <span class="mono">${shortAddr(res.winnerAddress)}</span> ·
        Commit Order: <strong>#${res.commitSequence}</strong>
      </div>
    `;
  }

  async function handleRegister() {
    clearBanner();
    const account = $("regAccount").value;
    const id = $("regId").value.trim();
    const code = $("regCode").value.trim();
    if (!id || !code) {
      showBanner("Please enter both Demo ID and verification code.", "error");
      return;
    }

    try {
      const resp = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenderAddress: currentTenderAddress, account, id, code }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Registration failed");
      showBanner(`Registered ${data.name} (${shortAddr(account)})! Real ID stayed off-chain.`, "success");
      await refreshTenderState();
    } catch (err) {
      showBanner(`Registration rejected: ${err.message}`, "error");
    }
  }

  async function handleCommit() {
    clearBanner();
    const bidder = $("commitAccount").value;
    const priceStr = $("commitPrice").value.trim();
    const depositStr = $("commitDeposit").value.trim();
    const secret = $("commitSecret").value.trim();

    if (!priceStr || Number(priceStr) <= 0) {
      showBanner("Enter a positive integer bid price.", "error");
      return;
    }

    try {
      const price = BigInt(priceStr);
      const depositWei = ethers.parseEther(depositStr);
      const signer = await provider.getSigner(bidder);
      const tender = getTenderContract(signer);

      const bidHash = ethers.keccak256(
        ethers.AbiCoder.defaultAbiCoder().encode(
          ["uint256", "bytes32", "address", "address"],
          [price, secret, bidder, currentTenderAddress]
        )
      );

      const tx = await tender.commitBid(bidHash, { value: depositWei });
      await tx.wait();

      const receipt = {
        tenderAddress: currentTenderAddress,
        bidder,
        price: priceStr,
        secret,
        bidHash,
        savedAt: new Date().toISOString(),
      };
      saveReceipt(receipt);
      $("commitSecret").value = generateSecret();
      $("revealAccount").value = bidder;
      syncRevealFormFromStorage();

      showBanner(
        `Sealed bid submitted! Hash ${shortHash(bidHash)} stored on-chain. Receipt saved in localStorage.`,
        "success"
      );
      await refreshTenderState();
    } catch (err) {
      showBanner(`Bid rejected: ${extractError(err)}`, "error");
    }
  }

  async function handleReveal() {
    clearBanner();
    const bidder = $("revealAccount").value;
    const priceStr = $("revealPrice").value.trim();
    const secret = $("revealSecret").value.trim();

    if (priceStr === "" || !secret) {
      showBanner("Provide both the price and secret to reveal.", "error");
      return;
    }

    try {
      const signer = await provider.getSigner(bidder);
      const tender = getTenderContract(signer);
      const tx = await tender.revealBid(BigInt(priceStr), secret);
      await tx.wait();
      showBanner(`Bid revealed (${Number(priceStr).toLocaleString()} ETB) and deposit refunded!`, "success");
      await refreshTenderState();
    } catch (err) {
      showBanner(`Reveal rejected: ${extractError(err)}`, "error");
    }
  }

  async function handleAdvance(target) {
    clearBanner();
    try {
      const resp = await fetch("/api/advance-phase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenderAddress: currentTenderAddress, target }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not advance phase");
      showBanner(
        target === "reveal"
          ? "Bidding ended early. Reveal phase is now open!"
          : "Reveal phase ended early. Official result is now available!",
        "info"
      );
      await refreshTenderState();
    } catch (err) {
      showBanner(`Phase advance failed: ${err.message}`, "error");
    }
  }

  async function handleQueryResult() {
    clearBanner();
    try {
      const tender = getTenderContract(provider);
      await showOfficialResult(tender);
      showBanner("Official result loaded from the smart contract.", "success");
    } catch (err) {
      showBanner(`Cannot query result yet: ${extractError(err)}`, "error");
    }
  }

  async function handleCollectForfeited() {
    clearBanner();
    try {
      const organizer = await provider.getSigner(config.organizerAddress);
      const tender = getTenderContract(organizer);
      const tx = await tender.collectForfeited();
      await tx.wait();
      showBanner("Unrevealed deposits collected by the organizer.", "success");
      await refreshTenderState();
    } catch (err) {
      showBanner(`Collection rejected: ${extractError(err)}`, "error");
    }
  }

  async function handleCreateTender() {
    clearBanner();
    const item = $("newItem").value.trim();
    const depositEth = $("newDeposit").value.trim();
    const mins = Number($("newDuration").value || 60);
    if (!item) {
      showBanner("Enter a tender item description.", "error");
      return;
    }

    try {
      const resp = await fetch("/api/create-tender", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item,
          biddingMinutes: mins,
          revealMinutes: mins,
          depositEth,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Failed to deploy tender");
      $("createTenderPanel").classList.add("hidden");
      $("newItem").value = "";
      await refreshTenderList(data.tenderAddress);
      syncRevealFormFromStorage();
      await refreshTenderState();
      showBanner(`New tender deployed at ${shortAddr(data.tenderAddress)}!`, "success");
    } catch (err) {
      showBanner(`Create tender failed: ${err.message}`, "error");
    }
  }

  async function init() {
    try {
      const resp = await fetch("/api/config");
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Server config unavailable");
      config = data;
      provider = new ethers.JsonRpcProvider(`${window.location.origin}/rpc`);

      populateAccountSelects();
      renderDemoIdHints();
      $("commitSecret").value = generateSecret();

      await refreshTenderList(config.defaultTenderAddress);
      syncRevealFormFromStorage();
      await refreshTenderState();
    } catch (err) {
      showBanner(`Startup error: ${err.message}`, "error");
    }

    // Bind events
    $("registerBtn").addEventListener("click", handleRegister);
    $("commitBtn").addEventListener("click", handleCommit);
    $("revealBtn").addEventListener("click", handleReveal);
    $("endBiddingBtn").addEventListener("click", () => handleAdvance("reveal"));
    $("endRevealBtn").addEventListener("click", () => handleAdvance("end"));
    $("refreshBtn").addEventListener("click", refreshTenderState);
    $("checkResultBtn").addEventListener("click", handleQueryResult);
    $("collectForfeitedBtn").addEventListener("click", handleCollectForfeited);

    $("regenSecretBtn").addEventListener("click", () => {
      $("commitSecret").value = generateSecret();
    });

    $("tenderSelect").addEventListener("change", async (e) => {
      currentTenderAddress = e.target.value;
      syncRevealFormFromStorage();
      await refreshTenderState();
    });

    $("revealAccount").addEventListener("change", syncRevealFormFromStorage);

    $("downloadReceiptBtn").addEventListener("click", () => {
      const bidder = $("commitAccount").value;
      const saved = loadReceipt(currentTenderAddress, bidder) || lastSavedReceipt;
      if (!saved) {
        showBanner("Submit a sealed bid first so there is a receipt to download.", "error");
        return;
      }
      downloadJson(saved, `bid-receipt-${shortAddr(bidder)}.json`);
    });

    $("loadReceiptInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (parsed.bidder) $("revealAccount").value = parsed.bidder;
          if (parsed.price) $("revealPrice").value = parsed.price;
          if (parsed.secret) $("revealSecret").value = parsed.secret;
          showBanner("Receipt loaded into reveal form.", "info");
        } catch {
          showBanner("Invalid JSON receipt file.", "error");
        }
      };
      reader.readAsText(file);
    });

    $("openCreateTenderBtn").addEventListener("click", () =>
      $("createTenderPanel").classList.toggle("hidden")
    );
    $("closeCreateTenderBtn").addEventListener("click", () =>
      $("createTenderPanel").classList.add("hidden")
    );
    $("createTenderBtn").addEventListener("click", handleCreateTender);
  }

  window.addEventListener("DOMContentLoaded", init);
})();
