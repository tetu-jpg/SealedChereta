const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("SealedBid (Chereta)", function () {
  const DEPOSIT = ethers.parseEther("1.0");
  const ONE_HOUR = 3600;

  async function deployFixture() {
    const signers = await ethers.getSigners();
    const [organizer, bidder1, bidder2, bidder3, outsider] = signers;

    const now = await time.latest();
    const biddingDeadline = now + ONE_HOUR;
    const revealDeadline = now + ONE_HOUR * 2;

    const SealedBid = await ethers.getContractFactory("SealedBid");
    const tender = await SealedBid.deploy(
      organizer.address,
      "50 Office Laptops (Core i7)",
      biddingDeadline,
      revealDeadline,
      DEPOSIT,
      true
    );
    await tender.waitForDeployment();
    const tenderAddress = await tender.getAddress();

    return {
      tender,
      tenderAddress,
      organizer,
      bidder1,
      bidder2,
      bidder3,
      outsider,
      signers,
      biddingDeadline,
      revealDeadline,
    };
  }

  function personCodeFor(id, tenderAddress) {
    return ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["string", "address", "string"],
        [id, tenderAddress, "demo-salt"]
      )
    );
  }

  function makeHash(price, secret, bidderAddress, tenderAddress) {
    return ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["uint256", "bytes32", "address", "address"],
        [price, secret, bidderAddress, tenderAddress]
      )
    );
  }

  describe("Deployment & Validation (FR1)", function () {
    it("rejects empty item, bad deadlines, or zero deposit", async function () {
      const [organizer] = await ethers.getSigners();
      const now = await time.latest();
      const SealedBid = await ethers.getContractFactory("SealedBid");

      await expect(
        SealedBid.deploy(organizer.address, "", now + ONE_HOUR, now + 2 * ONE_HOUR, DEPOSIT, true)
      ).to.be.revertedWith("Item description required");

      await expect(
        SealedBid.deploy(organizer.address, "Chairs", now - 10, now + ONE_HOUR, DEPOSIT, true)
      ).to.be.revertedWith("Bidding deadline must be in the future");

      await expect(
        SealedBid.deploy(organizer.address, "Chairs", now + ONE_HOUR, now + ONE_HOUR, DEPOSIT, true)
      ).to.be.revertedWith("Reveal deadline must be after bidding deadline");

      await expect(
        SealedBid.deploy(organizer.address, "Chairs", now + ONE_HOUR, now + 2 * ONE_HOUR, 0, true)
      ).to.be.revertedWith("Deposit must be above zero");
    });
  });

  describe("Core SRS Test Plan", function () {
    it("1. Unregistered account bids -> Rejected", async function () {
      const { tender, tenderAddress, outsider } = await deployFixture();
      const secret = ethers.hexlify(ethers.randomBytes(32));
      const hash = makeHash(1000n, secret, outsider.address, tenderAddress);

      await expect(
        tender.connect(outsider).commitBid(hash, { value: DEPOSIT })
      ).to.be.revertedWith("Account is not registered");
    });

    it("2. Same person registers with a second account -> Rejected (FR12)", async function () {
      const { tender, tenderAddress, organizer, bidder1, bidder2 } = await deployFixture();
      const code = personCodeFor("FAYDA-1001", tenderAddress);

      await tender.connect(organizer).registerBidder(bidder1.address, "Abebe Kebede", code);

      await expect(
        tender.connect(organizer).registerBidder(bidder2.address, "Abebe Duplicate", code)
      ).to.be.revertedWith("Person already registered in this tender");
    });

    it("3. Wrong deposit, or a second bid -> Rejected (FR3)", async function () {
      const { tender, tenderAddress, organizer, bidder1 } = await deployFixture();
      await tender
        .connect(organizer)
        .registerBidder(bidder1.address, "Abebe", personCodeFor("ID-1", tenderAddress));

      const secret = ethers.hexlify(ethers.randomBytes(32));
      const hash = makeHash(5000n, secret, bidder1.address, tenderAddress);

      await expect(
        tender.connect(bidder1).commitBid(hash, { value: ethers.parseEther("0.5") })
      ).to.be.revertedWith("Exact deposit amount required");

      await expect(
        tender.connect(bidder1).commitBid(hash, { value: ethers.parseEther("2.0") })
      ).to.be.revertedWith("Exact deposit amount required");

      await tender.connect(bidder1).commitBid(hash, { value: DEPOSIT });

      const hash2 = makeHash(4000n, secret, bidder1.address, tenderAddress);
      await expect(
        tender.connect(bidder1).commitBid(hash2, { value: DEPOSIT })
      ).to.be.revertedWith("Bid already submitted");
    });

    it("4. Late bid or early reveal -> Rejected (FR4, FR5)", async function () {
      const { tender, tenderAddress, organizer, bidder1, bidder2, biddingDeadline, revealDeadline } =
        await deployFixture();

      await tender
        .connect(organizer)
        .registerBidder(bidder1.address, "Abebe", personCodeFor("ID-1", tenderAddress));
      await tender
        .connect(organizer)
        .registerBidder(bidder2.address, "Selam", personCodeFor("ID-2", tenderAddress));

      const s1 = ethers.hexlify(ethers.randomBytes(32));
      const h1 = makeHash(5000n, s1, bidder1.address, tenderAddress);
      await tender.connect(bidder1).commitBid(h1, { value: DEPOSIT });

      // Early reveal before bidding deadline
      await expect(tender.connect(bidder1).revealBid(5000n, s1)).to.be.revertedWith(
        "Reveal phase has not started"
      );

      // Advance past bidding deadline
      await time.increaseTo(biddingDeadline);

      // Late bid after bidding deadline
      const s2 = ethers.hexlify(ethers.randomBytes(32));
      const h2 = makeHash(4500n, s2, bidder2.address, tenderAddress);
      await expect(
        tender.connect(bidder2).commitBid(h2, { value: DEPOSIT })
      ).to.be.revertedWith("Bidding deadline has passed");

      // Advance past reveal deadline -> late reveal rejected
      await time.increaseTo(revealDeadline);
      await expect(tender.connect(bidder1).revealBid(5000n, s1)).to.be.revertedWith(
        "Reveal deadline has passed"
      );
    });

    it("5. Changed price or wrong secret -> Rejected (FR6)", async function () {
      const { tender, tenderAddress, organizer, bidder1, biddingDeadline } = await deployFixture();
      await tender
        .connect(organizer)
        .registerBidder(bidder1.address, "Abebe", personCodeFor("ID-1", tenderAddress));

      const secret = ethers.hexlify(ethers.randomBytes(32));
      const wrongSecret = ethers.hexlify(ethers.randomBytes(32));
      const hash = makeHash(5000n, secret, bidder1.address, tenderAddress);
      await tender.connect(bidder1).commitBid(hash, { value: DEPOSIT });

      await time.increaseTo(biddingDeadline);

      await expect(tender.connect(bidder1).revealBid(4999n, secret)).to.be.revertedWith(
        "Price or secret does not match saved hash"
      );
      await expect(tender.connect(bidder1).revealBid(5000n, wrongSecret)).to.be.revertedWith(
        "Price or secret does not match saved hash"
      );
      await expect(tender.connect(bidder1).revealBid(0n, secret)).to.be.revertedWith(
        "Price must be above zero"
      );
    });

    it("6. Another bidder's hash is copied -> The copy cannot be revealed", async function () {
      const { tender, tenderAddress, organizer, bidder1, bidder2, biddingDeadline } =
        await deployFixture();

      await tender
        .connect(organizer)
        .registerBidder(bidder1.address, "Abebe", personCodeFor("ID-1", tenderAddress));
      await tender
        .connect(organizer)
        .registerBidder(bidder2.address, "Selam", personCodeFor("ID-2", tenderAddress));

      const secret1 = ethers.hexlify(ethers.randomBytes(32));
      const hash1 = makeHash(5000n, secret1, bidder1.address, tenderAddress);

      await tender.connect(bidder1).commitBid(hash1, { value: DEPOSIT });
      // Bidder2 copies Bidder1's exact hash
      await tender.connect(bidder2).commitBid(hash1, { value: DEPOSIT });

      await time.increaseTo(biddingDeadline);

      // Bidder1 reveals successfully
      await tender.connect(bidder1).revealBid(5000n, secret1);
      // Bidder2 cannot reveal with Bidder1's price & secret because hash includes msg.sender
      await expect(tender.connect(bidder2).revealBid(5000n, secret1)).to.be.revertedWith(
        "Price or secret does not match saved hash"
      );
    });

    it("7. Two equal lowest prices -> Earlier sealed bid wins (FR8, FR9)", async function () {
      const { tender, tenderAddress, organizer, bidder1, bidder2, bidder3, biddingDeadline, revealDeadline } =
        await deployFixture();

      await tender
        .connect(organizer)
        .registerBidder(bidder1.address, "Abebe", personCodeFor("ID-1", tenderAddress));
      await tender
        .connect(organizer)
        .registerBidder(bidder2.address, "Selam", personCodeFor("ID-2", tenderAddress));
      await tender
        .connect(organizer)
        .registerBidder(bidder3.address, "Dawit", personCodeFor("ID-3", tenderAddress));

      const s1 = ethers.hexlify(ethers.randomBytes(32));
      const s2 = ethers.hexlify(ethers.randomBytes(32));
      const s3 = ethers.hexlify(ethers.randomBytes(32));

      // Bidder1 commits FIRST with 4500, Bidder2 commits SECOND with 4500, Bidder3 with 4800
      await tender
        .connect(bidder1)
        .commitBid(makeHash(4500n, s1, bidder1.address, tenderAddress), { value: DEPOSIT });
      await tender
        .connect(bidder2)
        .commitBid(makeHash(4500n, s2, bidder2.address, tenderAddress), { value: DEPOSIT });
      await tender
        .connect(bidder3)
        .commitBid(makeHash(4800n, s3, bidder3.address, tenderAddress), { value: DEPOSIT });

      await time.increaseTo(biddingDeadline);

      // Even if Bidder2 reveals FIRST, Bidder1 still wins because Bidder1 sealed earlier
      await tender.connect(bidder2).revealBid(4500n, s2);
      await tender.connect(bidder1).revealBid(4500n, s1);
      await tender.connect(bidder3).revealBid(4800n, s3);

      // Result cannot be queried before reveal deadline (FR9)
      await expect(tender.result()).to.be.revertedWith("Reveal phase has not ended");

      await time.increaseTo(revealDeadline);

      const res = await tender.result();
      expect(res.hasValidBid).to.equal(true);
      expect(res.winnerAddress).to.equal(bidder1.address);
      expect(res.winnerName).to.equal("Abebe");
      expect(res.price).to.equal(4500n);
    });

    it("8. Bidder never reveals -> Deposit goes to the organizer (FR7, FR10)", async function () {
      const { tender, tenderAddress, organizer, bidder1, bidder2, biddingDeadline, revealDeadline } =
        await deployFixture();

      await tender
        .connect(organizer)
        .registerBidder(bidder1.address, "Abebe", personCodeFor("ID-1", tenderAddress));
      await tender
        .connect(organizer)
        .registerBidder(bidder2.address, "Selam", personCodeFor("ID-2", tenderAddress));

      const s1 = ethers.hexlify(ethers.randomBytes(32));
      const s2 = ethers.hexlify(ethers.randomBytes(32));

      await tender
        .connect(bidder1)
        .commitBid(makeHash(4500n, s1, bidder1.address, tenderAddress), { value: DEPOSIT });
      await tender
        .connect(bidder2)
        .commitBid(makeHash(4200n, s2, bidder2.address, tenderAddress), { value: DEPOSIT });

      await time.increaseTo(biddingDeadline);

      // Bidder1 reveals and gets deposit refunded
      await expect(tender.connect(bidder1).revealBid(4500n, s1)).to.changeEtherBalance(
        bidder1,
        DEPOSIT
      );

      // Cannot collect before reveal deadline
      await expect(tender.connect(organizer).collectForfeited()).to.be.revertedWith(
        "Reveal phase has not ended"
      );

      await time.increaseTo(revealDeadline);

      // Non-organizer cannot collect
      await expect(tender.connect(bidder1).collectForfeited()).to.be.revertedWith(
        "Only organizer allowed"
      );

      // Organizer collects Bidder2's forfeited 1 ETH deposit
      await expect(tender.connect(organizer).collectForfeited()).to.changeEtherBalance(
        organizer,
        DEPOSIT
      );

      // Double collection rejected
      await expect(tender.connect(organizer).collectForfeited()).to.be.revertedWith(
        "Forfeited deposits already collected"
      );
    });
  });

  describe("Registration Limits & TenderFactory (FR2)", function () {
    it("enforces organizer-only registration and 50 bidder cap", async function () {
      const { tender, tenderAddress, organizer, outsider } = await deployFixture();

      await expect(
        tender
          .connect(outsider)
          .registerBidder(outsider.address, "Rogue", personCodeFor("ID-R", tenderAddress))
      ).to.be.revertedWith("Only organizer allowed");

      // Register 50 distinct wallets
      for (let i = 0; i < 50; i++) {
        const w = ethers.Wallet.createRandom();
        await tender
          .connect(organizer)
          .registerBidder(w.address, `Bidder ${i + 1}`, personCodeFor(`ID-${i}`, tenderAddress));
      }

      const extra = ethers.Wallet.createRandom();
      await expect(
        tender
          .connect(organizer)
          .registerBidder(extra.address, "Bidder 51", personCodeFor("ID-51", tenderAddress))
      ).to.be.revertedWith("Maximum bidder limit reached");
    });

    it("deploys and tracks tenders via TenderFactory (Buy & Sell modes)", async function () {
      const [organizer, bidder1, bidder2] = await ethers.getSigners();
      const now = await time.latest();

      const Factory = await ethers.getContractFactory("TenderFactory");
      const factory = await Factory.deploy();
      await factory.waitForDeployment();

      await factory
        .connect(organizer)
        .createTender("Solar Backup Kits", now + ONE_HOUR, now + 2 * ONE_HOUR, DEPOSIT, true);

      await factory
        .connect(organizer)
        .createTender("Used Company Vehicle", now + ONE_HOUR, now + 2 * ONE_HOUR, DEPOSIT, false);

      const list = await factory.getTenders();
      expect(list.length).to.equal(2);

      const buyTender = await ethers.getContractAt("SealedBid", list[0]);
      expect(await buyTender.item()).to.equal("Solar Backup Kits");
      expect(await buyTender.isBuyTender()).to.equal(true);

      const sellTender = await ethers.getContractAt("SealedBid", list[1]);
      expect(await sellTender.isBuyTender()).to.equal(false);
      const sellAddr = await sellTender.getAddress();

      await sellTender.connect(organizer).registerBidder(bidder1.address, "Abebe", personCodeFor("S1", sellAddr));
      await sellTender.connect(organizer).registerBidder(bidder2.address, "Selam", personCodeFor("S2", sellAddr));

      const s1 = ethers.hexlify(ethers.randomBytes(32));
      const s2 = ethers.hexlify(ethers.randomBytes(32));
      await sellTender.connect(bidder1).commitBid(makeHash(300000n, s1, bidder1.address, sellAddr), { value: DEPOSIT });
      await sellTender.connect(bidder2).commitBid(makeHash(450000n, s2, bidder2.address, sellAddr), { value: DEPOSIT });

      await time.increaseTo(now + ONE_HOUR);
      await sellTender.connect(bidder1).revealBid(300000n, s1);
      await sellTender.connect(bidder2).revealBid(450000n, s2);

      await time.increaseTo(now + 2 * ONE_HOUR);
      const res = await sellTender.result();
      expect(res.winnerAddress).to.equal(bidder2.address);
      expect(res.price).to.equal(450000n);
    });
  });
});
