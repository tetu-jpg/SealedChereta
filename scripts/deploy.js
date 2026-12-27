const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");

async function main() {
  const [organizer] = await ethers.getSigners();
  console.log("Deploying with organizer account:", organizer.address);

  const Factory = await ethers.getContractFactory("TenderFactory");
  const factory = await Factory.deploy();
  await factory.waitForDeployment();
  const factoryAddress = await factory.getAddress();
  console.log("TenderFactory deployed at:", factoryAddress);

  const block = await ethers.provider.getBlock("latest");
  const now = block.timestamp;
  const ONE_HOUR = 3600;
  const deposit = ethers.parseEther("1.0");
  const item = "50 Office Laptops (Core i7, 16GB RAM)";

  const tx = await factory.createTender(item, now + ONE_HOUR, now + ONE_HOUR * 2, deposit, true);
  await tx.wait();

  const tenders = await factory.getTenders();
  const tenderAddress = tenders[tenders.length - 1];
  console.log("Initial SealedBid tender deployed at:", tenderAddress);

  const deploymentsDir = path.join(__dirname, "..", "deployments");
  if (!fs.existsSync(deploymentsDir)) {
    fs.mkdirSync(deploymentsDir, { recursive: true });
  }

  const out = {
    network: "localhost",
    chainId: 31337,
    factoryAddress,
    tenderAddress,
    organizerAddress: organizer.address,
    deployedAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(deploymentsDir, "local.json"), JSON.stringify(out, null, 2));
  console.log("Saved deployment info to deployments/local.json");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
