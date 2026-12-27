const express = require("express");
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const app = express();
const PORT = process.env.PORT || 3000;
const RPC_URL = process.env.RPC_URL || "http://127.0.0.1:8545";

app.use(express.json());

// Simulated Fayda ID directory (lives only on the server; real IDs never go on-chain)
const DEMO_IDENTITIES = [
  { id: "FAYDA-1001", name: "Abebe Kebede (EthioTech Supplies)" },
  { id: "FAYDA-1002", name: "Selamawit Tadesse (BlueNile IT)" },
  { id: "FAYDA-1003", name: "Dawit Mekonnen (Addis Office Hub)" },
];

// Stores temporary simulated Fayda SMS OTP codes in memory
const pendingOtps = new Map();

// Salt used to scramble person IDs into tender-specific personCodes
const SERVER_SALT = "SealedChereta-LocalDemo-Salt-2026";

const DEPLOYMENT_PATH = path.join(__dirname, "..", "deployments", "local.json");
const SEALED_BID_ARTIFACT_PATH = path.join(
  __dirname,
  "..",
  "artifacts",
  "contracts",
  "SealedBid.sol",
  "SealedBid.json"
);
const FACTORY_ARTIFACT_PATH = path.join(
  __dirname,
  "..",
  "artifacts",
  "contracts",
  "TenderFactory.sol",
  "TenderFactory.json"
);

function loadJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function getProvider() {
  return new ethers.JsonRpcProvider(RPC_URL);
}

function computePersonCode(id, tenderAddress) {
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["string", "address", "string"],
      [id.trim().toUpperCase(), tenderAddress, SERVER_SALT]
    )
  );
}

// Serve built React frontend (client/dist) or fallback to static public/
const CLIENT_DIST_PATH = path.join(__dirname, "..", "client", "dist");
if (fs.existsSync(CLIENT_DIST_PATH)) {
  app.use(express.static(CLIENT_DIST_PATH));
} else {
  app.use(express.static(path.join(__dirname, "..", "public")));
  app.use(
    "/vendor",
    express.static(path.join(__dirname, "..", "node_modules", "ethers", "dist"))
  );
}

// Same-origin JSON-RPC passthrough to local Hardhat node (avoids any browser CORS quirk)
app.post("/rpc", async (req, res) => {
  try {
    const response = await fetch(RPC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body),
    });
    const data = await response.text();
    res.status(response.status).type("application/json").send(data);
  } catch (err) {
    res.status(502).json({
      error: "Cannot reach local Hardhat node at " + RPC_URL,
      details: err.message,
    });
  }
});

// Provide contract addresses, ABIs, demo accounts, and demo ID hints
app.get("/api/config", async (req, res) => {
  try {
    const deployment = loadJson(DEPLOYMENT_PATH);
    const sealedBidArtifact = loadJson(SEALED_BID_ARTIFACT_PATH);
    const factoryArtifact = loadJson(FACTORY_ARTIFACT_PATH);

    if (!deployment || !sealedBidArtifact || !factoryArtifact) {
      return res.status(503).json({
        error:
          "Contracts not compiled/deployed yet. Run `npm run compile` and `npm run deploy` while Hardhat node is running.",
      });
    }

    const provider = getProvider();
    const accounts = await provider.send("eth_accounts", []);

    res.json({
      rpcUrl: RPC_URL,
      factoryAddress: deployment.factoryAddress,
      defaultTenderAddress: deployment.tenderAddress,
      organizerAddress: accounts[0],
      demoAccounts: [
        { label: "Account #1 (Bidder A)", address: accounts[1], index: 1 },
        { label: "Account #2 (Bidder B)", address: accounts[2], index: 2 },
        { label: "Account #3 (Bidder C)", address: accounts[3], index: 3 },
        { label: "Account #4 (Unregistered Outsider)", address: accounts[4], index: 4 },
      ],
      demoIds: DEMO_IDENTITIES.map((d) => ({
        id: d.id,
        name: d.name,
      })),
      sealedBidAbi: sealedBidArtifact.abi,
      factoryAbi: factoryArtifact.abi,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Simulated Fayda SMS OTP sender
app.post("/api/send-otp", (req, res) => {
  const { id } = req.body || {};
  if (!id || !String(id).trim()) {
    return res.status(400).json({ error: "Please enter a Fayda ID first." });
  }
  const normalizedId = String(id).trim().toUpperCase();
  const identity = DEMO_IDENTITIES.find((entry) => entry.id.toUpperCase() === normalizedId);
  if (!identity) {
    return res.status(404).json({ error: `Fayda ID "${id}" not found in demo directory.` });
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  pendingOtps.set(normalizedId, {
    code,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  res.json({
    success: true,
    id: identity.id,
    name: identity.name,
    demoOtp: code,
    message: `Simulated Fayda SMS sent to ${identity.name}'s phone.`,
  });
});

// FR12: Simulated Fayda ID verification + on-chain registration
app.post("/api/register", async (req, res) => {
  try {
    const { tenderAddress, account, id, code } = req.body || {};
    if (!tenderAddress || !account || !id || !code) {
      return res.status(400).json({
        error: "Please enter your Fayda ID, send the verification code, and enter the code.",
      });
    }

    const normalizedId = String(id).trim().toUpperCase();
    const identity = DEMO_IDENTITIES.find((entry) => entry.id.toUpperCase() === normalizedId);
    if (!identity) {
      return res.status(403).json({
        error: "Fayda ID not found in demo directory.",
      });
    }

    const pending = pendingOtps.get(normalizedId);
    if (!pending || Date.now() > pending.expiresAt || pending.code !== String(code).trim()) {
      return res.status(403).json({
        error: "Invalid or expired verification code. Click 'Send Code' and enter the code shown.",
      });
    }

    const sealedBidArtifact = loadJson(SEALED_BID_ARTIFACT_PATH);
    if (!sealedBidArtifact) {
      return res.status(503).json({ error: "SealedBid artifact missing. Compile contracts first." });
    }

    const provider = getProvider();
    const organizer = await provider.getSigner(0);
    const tender = new ethers.Contract(tenderAddress, sealedBidArtifact.abi, organizer);

    // Scramble real ID into tender-specific personCode so real ID never touches the blockchain
    const personCode = computePersonCode(identity.id, tenderAddress);

    const tx = await tender.registerBidder(account, identity.name, personCode);
    const receipt = await tx.wait();
    pendingOtps.delete(normalizedId);

    res.json({
      success: true,
      name: identity.name,
      account,
      personCode,
      txHash: receipt.hash,
    });
  } catch (err) {
    const reason = err?.shortMessage || err?.reason || err?.message || "Registration failed";
    res.status(400).json({ error: reason });
  }
});

// Demo helper: advance Hardhat local clock to end bidding or reveal stage early
app.post("/api/advance-phase", async (req, res) => {
  try {
    const { tenderAddress, target } = req.body || {};
    const sealedBidArtifact = loadJson(SEALED_BID_ARTIFACT_PATH);
    if (!tenderAddress || !sealedBidArtifact) {
      return res.status(400).json({ error: "Missing tender address or compiled artifact." });
    }

    const provider = getProvider();
    const tender = new ethers.Contract(tenderAddress, sealedBidArtifact.abi, provider);
    const info = await tender.getTenderInfo();

    const currentTs = Number(info._blockTimestamp);
    const biddingDeadline = Number(info._biddingDeadline);
    const revealDeadline = Number(info._revealDeadline);

    let nextTs;
    if (target === "reveal") {
      if (currentTs >= biddingDeadline) {
        return res.json({ success: true, message: "Already in reveal phase or later.", timestamp: currentTs });
      }
      nextTs = biddingDeadline + 1;
    } else if (target === "end") {
      if (currentTs >= revealDeadline) {
        return res.json({ success: true, message: "Reveal phase has already ended.", timestamp: currentTs });
      }
      nextTs = revealDeadline + 1;
    } else {
      return res.status(400).json({ error: "target must be 'reveal' or 'end'" });
    }

    await provider.send("evm_setNextBlockTimestamp", [nextTs]);
    await provider.send("evm_mine", []);

    res.json({ success: true, target, newTimestamp: nextTs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create a new tender via TenderFactory (organizer = Hardhat account #0)
app.post("/api/create-tender", async (req, res) => {
  try {
    const { item, biddingMinutes, revealMinutes, depositEth, isBuyTender } = req.body || {};
    const deployment = loadJson(DEPLOYMENT_PATH);
    const factoryArtifact = loadJson(FACTORY_ARTIFACT_PATH);

    if (!deployment || !factoryArtifact) {
      return res.status(503).json({ error: "Factory not deployed yet." });
    }
    if (!item || !String(item).trim()) {
      return res.status(400).json({ error: "Item description is required." });
    }

    const bMins = Number(biddingMinutes || 60);
    const rMins = Number(revealMinutes || 60);
    const depositWei = ethers.parseEther(String(depositEth || "1.0"));

    const provider = getProvider();
    const block = await provider.getBlock("latest");
    const now = Math.max(block.timestamp, Math.floor(Date.now() / 1000));
    const organizer = await provider.getSigner(0);
    const factory = new ethers.Contract(deployment.factoryAddress, factoryArtifact.abi, organizer);

    const buyMode = isBuyTender !== false;
    const tx = await factory.createTender(
      String(item).trim(),
      now + Math.max(60, Math.round(bMins * 60)),
      now + Math.max(60, Math.round(bMins * 60)) + Math.max(60, Math.round(rMins * 60)),
      depositWei,
      buyMode
    );
    const receipt = await tx.wait();
    const tenders = await factory.getTenders();
    const newTenderAddress = tenders[tenders.length - 1];

    res.json({
      success: true,
      tenderAddress: newTenderAddress,
      txHash: receipt.hash,
    });
  } catch (err) {
    res.status(400).json({ error: err?.shortMessage || err?.message || "Failed to create tender" });
  }
});

app.listen(PORT, () => {
  console.log(`SealedChereta demo server running at http://localhost:${PORT}`);
  console.log(`Using local Hardhat RPC at ${RPC_URL}`);
});
