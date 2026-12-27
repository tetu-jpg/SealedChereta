import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import TenderSummary from "./components/TenderSummary";
import CreateTenderModal from "./components/CreateTenderModal";
import BidderPortal from "./components/BidderPortal";
import RegisterCard from "./components/RegisterCard";
import CommitCard from "./components/CommitCard";
import RevealCard from "./components/RevealCard";
import ResultCard from "./components/ResultCard";
import BiddersTable from "./components/BiddersTable";
import AuditLog from "./components/AuditLog";
import { extractError, shortAddr, shortHash } from "./utils/bidHelpers";

const VIEWS = [
  { id: "bidder", label: "Bidder Portal" },
  { id: "organizer", label: "Organizer Console" },
  { id: "audit", label: "Public Audit" },
  { id: "all", label: "All-in-One Demo" },
];

export default function App() {
  const [activeView, setActiveView] = useState("bidder");
  const [config, setConfig] = useState(null);
  const [tenders, setTenders] = useState([]);
  const [currentTenderAddress, setCurrentTenderAddress] = useState("");
  const [tenderInfo, setTenderInfo] = useState(null);
  const [bidders, setBidders] = useState([]);
  const [events, setEvents] = useState([]);
  const [result, setResult] = useState(null);
  const [banner, setBanner] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [lastCommittedAccount, setLastCommittedAccount] = useState("");
  const [receiptTick, setReceiptTick] = useState(0);

  const provider = useMemo(
    () => new ethers.JsonRpcProvider(`${window.location.origin}/rpc`),
    []
  );

  const notify = useCallback((message, type = "info") => {
    setBanner({ message, type });
  }, []);

  const loadTenderList = useCallback(
    async (cfg, selectAddress) => {
      const factory = new ethers.Contract(cfg.factoryAddress, cfg.factoryAbi, provider);
      const addresses = await factory.getTenders();
      const items = await Promise.all(
        [...addresses].reverse().map(async (addr) => {
          const t = new ethers.Contract(addr, cfg.sealedBidAbi, provider);
          const item = await t.item();
          return { address: addr, item };
        })
      );
      setTenders(items);
      if (selectAddress && addresses.includes(selectAddress)) {
        setCurrentTenderAddress(selectAddress);
      } else if (addresses.length > 0) {
        setCurrentTenderAddress(addresses[addresses.length - 1]);
      }
    },
    [provider]
  );

  const refreshTenderState = useCallback(
    async (addr = currentTenderAddress, cfg = config) => {
      if (!addr || !cfg) return;
      const tender = new ethers.Contract(addr, cfg.sealedBidAbi, provider);
      const info = await tender.getTenderInfo();

      const now = Number(info._blockTimestamp);
      const biddingDeadline = Number(info._biddingDeadline);
      const revealDeadline = Number(info._revealDeadline);
      const parsedInfo = {
        organizer: info._organizer,
        item: info._item,
        biddingDeadline,
        revealDeadline,
        depositEth: ethers.formatEther(info._deposit),
        bidderCount: Number(info._bidderCount),
        committedCount: Number(info._committedCount),
        revealedCount: Number(info._revealedCount),
        forfeitedCollected: info._forfeitedCollected,
        now,
        isBuyTender: info._isBuyTender,
      };
      setTenderInfo(parsedInfo);

      // Load bidders table (FR11)
      const data = await tender.getAllBidders();
      const rows = data.accounts.map((acc, i) => ({
        account: acc,
        name: data.names[i],
        hash: data.hashes[i],
        committed: data.committed[i],
        revealed: data.revealed[i],
        revealedPrice: data.revealedPrices[i],
        commitSeq: Number(data.commitSeqs[i]),
      }));
      setBidders(rows);

      // Load on-chain events audit log
      const [regLogs, comLogs, revLogs, forLogs] = await Promise.all([
        tender.queryFilter(tender.filters.BidderRegistered(), 0, "latest"),
        tender.queryFilter(tender.filters.BidCommitted(), 0, "latest"),
        tender.queryFilter(tender.filters.BidRevealed(), 0, "latest"),
        tender.queryFilter(tender.filters.ForfeitedCollected(), 0, "latest"),
      ]);

      const merged = [
        ...regLogs.map((e) => ({
          block: e.blockNumber,
          index: e.index,
          label: "BidderRegistered",
          detail: `${e.args.name} (${shortAddr(e.args.account)}) — personCode ${shortHash(e.args.personCode)}`,
          tx: e.transactionHash,
        })),
        ...comLogs.map((e) => ({
          block: e.blockNumber,
          index: e.index,
          label: "BidCommitted",
          detail: `${shortAddr(e.args.bidder)} sealed hash ${shortHash(e.args.bidHash)} (order #${e.args.commitSeq})`,
          tx: e.transactionHash,
        })),
        ...revLogs.map((e) => ({
          block: e.blockNumber,
          index: e.index,
          label: "BidRevealed",
          detail: `${e.args.name} revealed ${Number(e.args.price).toLocaleString()} ETB (refunded ${ethers.formatEther(e.args.refundedDeposit)} ETH)`,
          tx: e.transactionHash,
        })),
        ...forLogs.map((e) => ({
          block: e.blockNumber,
          index: e.index,
          label: "ForfeitedCollected",
          detail: `Organizer collected ${ethers.formatEther(e.args.amount)} ETH (${e.args.unrevealedCount} unrevealed bid(s))`,
          tx: e.transactionHash,
        })),
      ].sort((a, b) => (b.block !== a.block ? b.block - a.block : b.index - a.index));
      setEvents(merged);

      // Load winner if reveal phase has ended
      if (now >= revealDeadline) {
        const res = await tender.result();
        setResult({
          hasValidBid: res.hasValidBid,
          winnerAddress: res.winnerAddress,
          winnerName: res.winnerName,
          price: res.price,
          commitSequence: Number(res.commitSequence),
        });
      } else {
        setResult(null);
      }
    },
    [currentTenderAddress, config, provider]
  );

  useEffect(() => {
    (async () => {
      try {
        const resp = await fetch("/api/config");
        const cfg = await resp.json();
        if (!resp.ok) throw new Error(cfg.error || "Server config unavailable");
        setConfig(cfg);
        await loadTenderList(cfg, cfg.defaultTenderAddress);
      } catch (err) {
        notify(`Startup error: ${err.message}`, "error");
      }
    })();
  }, [loadTenderList, notify]);

  useEffect(() => {
    if (config && currentTenderAddress) {
      refreshTenderState(currentTenderAddress, config);
    }
  }, [config, currentTenderAddress, refreshTenderState]);

  const phase = useMemo(() => {
    if (!tenderInfo) return "bidding";
    if (tenderInfo.now < tenderInfo.biddingDeadline) return "bidding";
    if (tenderInfo.now < tenderInfo.revealDeadline) return "reveal";
    return "ended";
  }, [tenderInfo]);

  async function handleAdvancePhase(target) {
    try {
      const resp = await fetch("/api/advance-phase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenderAddress: currentTenderAddress, target }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Could not advance phase");
      notify(
        target === "reveal"
          ? "Bidding ended early. Reveal phase is now open!"
          : "Reveal phase ended early. Official result is now available!",
        "info"
      );
      await refreshTenderState();
    } catch (err) {
      notify(`Phase advance failed: ${err.message}`, "error");
    }
  }

  async function handleQueryResult() {
    try {
      const tender = new ethers.Contract(currentTenderAddress, config.sealedBidAbi, provider);
      const res = await tender.result();
      setResult({
        hasValidBid: res.hasValidBid,
        winnerAddress: res.winnerAddress,
        winnerName: res.winnerName,
        price: res.price,
        commitSequence: Number(res.commitSequence),
      });
      notify("Official result loaded from the smart contract.", "success");
    } catch (err) {
      notify(`Cannot query result yet: ${extractError(err)}`, "error");
    }
  }

  async function handleCollectForfeited() {
    try {
      const organizer = await provider.getSigner(config.organizerAddress);
      const tender = new ethers.Contract(currentTenderAddress, config.sealedBidAbi, organizer);
      const tx = await tender.collectForfeited();
      await tx.wait();
      notify("Unrevealed deposits collected by the organizer.", "success");
      await refreshTenderState();
    } catch (err) {
      notify(`Collection rejected: ${extractError(err)}`, "error");
    }
  }

  return (
    <div className="container">
      <header className="topbar">
        <div>
          <div className="brand-row">
            <h1>SealedChereta</h1>
            <span className="pill pill-local">React + Local Hardhat Chain</span>
          </div>
          <p className="subtitle">
            Commit–reveal sealed-bid tender system. No one can read a price before bidding closes or alter it afterwards.
          </p>
        </div>

        <div className="tender-selector">
          <label htmlFor="tenderSelect">Active Tender</label>
          <div className="row">
            <select
              id="tenderSelect"
              value={currentTenderAddress}
              onChange={(e) => setCurrentTenderAddress(e.target.value)}
            >
              {tenders.map((t) => (
                <option key={t.address} value={t.address}>
                  {t.item} ({shortAddr(t.address)})
                </option>
              ))}
            </select>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => setShowCreateModal((v) => !v)}
            >
              + New Tender
            </button>
          </div>
        </div>
      </header>

      {banner && (
        <div className={`banner banner-${banner.type}`} role="status">
          {banner.message}
        </div>
      )}

      <nav className="nav-tabs" aria-label="Role views">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            className={`nav-tab ${activeView === v.id ? "nav-tab-active" : ""}`}
            onClick={() => setActiveView(v.id)}
          >
            {v.label}
          </button>
        ))}
      </nav>

      <CreateTenderModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onNotify={notify}
        onCreated={async (newAddr) => {
          await loadTenderList(config, newAddr);
          notify(`New tender deployed at ${shortAddr(newAddr)}!`, "success");
        }}
      />

      <TenderSummary
        tenderAddress={currentTenderAddress}
        tenderInfo={tenderInfo}
        phase={phase}
        showOrganizerControls={activeView === "organizer" || activeView === "all"}
        onAdvancePhase={handleAdvancePhase}
        onRefresh={() => refreshTenderState()}
      />

      {config && activeView === "bidder" && (
        <BidderPortal
          demoAccounts={config.demoAccounts}
          demoIds={config.demoIds}
          provider={provider}
          tenderAddress={currentTenderAddress}
          sealedBidAbi={config.sealedBidAbi}
          tenderInfo={tenderInfo}
          bidders={bidders}
          phase={phase}
          result={result}
          receiptTick={receiptTick}
          onRegistered={() => refreshTenderState()}
          onCommitted={async (bidderAddr) => {
            setLastCommittedAccount(bidderAddr);
            setReceiptTick((n) => n + 1);
            await refreshTenderState();
          }}
          onRevealed={() => refreshTenderState()}
          onQueryResult={handleQueryResult}
          onNotify={notify}
        />
      )}

      {config && activeView === "organizer" && (
        <>
          <BiddersTable bidders={bidders} phase={phase} />
          <ResultCard
            phase={phase}
            isBuyTender={tenderInfo?.isBuyTender ?? true}
            result={result}
            forfeitedCollected={Boolean(tenderInfo?.forfeitedCollected)}
            showCollectButton={true}
            onQueryResult={handleQueryResult}
            onCollectForfeited={handleCollectForfeited}
          />
        </>
      )}

      {config && activeView === "audit" && (
        <>
          <ResultCard
            phase={phase}
            isBuyTender={tenderInfo?.isBuyTender ?? true}
            result={result}
            forfeitedCollected={Boolean(tenderInfo?.forfeitedCollected)}
            showCollectButton={false}
            onQueryResult={handleQueryResult}
          />
          <BiddersTable bidders={bidders} phase={phase} />
          <AuditLog events={events} />
        </>
      )}

      {config && activeView === "all" && (
        <>
          <div className="grid-2">
            <RegisterCard
              demoAccounts={config.demoAccounts}
              demoIds={config.demoIds}
              tenderAddress={currentTenderAddress}
              onSuccess={() => refreshTenderState()}
              onNotify={notify}
            />
            <CommitCard
              demoAccounts={config.demoAccounts}
              provider={provider}
              tenderAddress={currentTenderAddress}
              sealedBidAbi={config.sealedBidAbi}
              requiredDepositEth={tenderInfo?.depositEth}
              onCommitted={async (bidderAddr) => {
                setLastCommittedAccount(bidderAddr);
                setReceiptTick((n) => n + 1);
                await refreshTenderState();
              }}
              onNotify={notify}
            />
            <RevealCard
              demoAccounts={config.demoAccounts}
              provider={provider}
              tenderAddress={currentTenderAddress}
              sealedBidAbi={config.sealedBidAbi}
              selectedAccount={lastCommittedAccount}
              refreshTrigger={receiptTick}
              onRevealed={() => refreshTenderState()}
              onNotify={notify}
            />
            <ResultCard
              phase={phase}
              isBuyTender={tenderInfo?.isBuyTender ?? true}
              result={result}
              forfeitedCollected={Boolean(tenderInfo?.forfeitedCollected)}
              showCollectButton={true}
              onQueryResult={handleQueryResult}
              onCollectForfeited={handleCollectForfeited}
            />
          </div>
          <BiddersTable bidders={bidders} phase={phase} />
          <AuditLog events={events} />
        </>
      )}
    </div>
  );
}
