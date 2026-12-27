const { spawn } = require("child_process");
const path = require("path");
const { ethers } = require("ethers");

const ROOT = path.join(__dirname, "..");
const RPC_URL = "http://127.0.0.1:8545";

function spawnNpm(args, label) {
  const isWin = process.platform === "win32";
  const child = spawn(isWin ? "cmd.exe" : "npm", isWin ? ["/c", "npm", ...args] : args, {
    cwd: ROOT,
    stdio: "inherit",
  });
  child.on("exit", (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[${label}] exited with code ${code}`);
    }
  });
  return child;
}

async function waitForRpc(timeoutMs = 30000) {
  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await provider.getBlockNumber();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error("Timed out waiting for Hardhat node at " + RPC_URL);
}

async function main() {
  console.log("1/3 Starting local Hardhat node...");
  const nodeProc = spawnNpm(["run", "node"], "hardhat-node");

  const cleanup = () => {
    if (!nodeProc.killed) nodeProc.kill();
    process.exit(0);
  };
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);

  await waitForRpc();
  console.log("2/3 Hardhat node ready. Deploying contracts...");

  await new Promise((resolve, reject) => {
    const deployProc = spawnNpm(["run", "deploy"], "deploy");
    deployProc.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Deploy failed with exit code ${code}`));
    });
  });

  console.log("3/3 Starting web demo server...");
  const serverProc = spawnNpm(["run", "server"], "web-server");
  serverProc.on("exit", () => cleanup());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
