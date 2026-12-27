// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title SealedBid
 * @notice Commit-reveal sealed-bid tender (chereta) smart contract.
 *         Runs on a local practice Hardhat blockchain for demo/educational use.
 */
contract SealedBid {
    uint256 public constant MAX_BIDDERS = 50;

    address public immutable organizer;
    string public item;
    uint256 public immutable biddingDeadline;
    uint256 public immutable revealDeadline;
    uint256 public immutable deposit;
    bool public immutable isBuyTender;

    struct Bidder {
        bool registered;
        string name;
        bytes32 personCode;
        bytes32 bidHash;
        bool committed;
        uint256 commitSeq;
        bool revealed;
        uint256 revealedPrice;
    }

    mapping(address => Bidder) public bidders;
    mapping(bytes32 => bool) public usedPersonCode;
    address[] private bidderList;

    uint256 public commitCounter;
    uint256 public committedCount;
    uint256 public revealedCount;

    bool public hasWinner;
    address public winner;
    uint256 public winningPrice;
    uint256 public winningCommitSeq;

    bool public forfeitedCollected;

    event BidderRegistered(address indexed account, string name, bytes32 indexed personCode);
    event BidCommitted(address indexed bidder, bytes32 bidHash, uint256 commitSeq, uint256 deposit);
    event BidRevealed(address indexed bidder, string name, uint256 price, uint256 refundedDeposit);
    event ForfeitedCollected(address indexed organizer, uint256 unrevealedCount, uint256 amount);

    modifier onlyOrganizer() {
        require(msg.sender == organizer, "Only organizer allowed");
        _;
    }

    constructor(
        address _organizer,
        string memory _item,
        uint256 _biddingDeadline,
        uint256 _revealDeadline,
        uint256 _deposit,
        bool _isBuyTender
    ) {
        require(_organizer != address(0), "Invalid organizer");
        require(bytes(_item).length > 0, "Item description required");
        require(_biddingDeadline > block.timestamp, "Bidding deadline must be in the future");
        require(_revealDeadline > _biddingDeadline, "Reveal deadline must be after bidding deadline");
        require(_deposit > 0, "Deposit must be above zero");

        organizer = _organizer;
        item = _item;
        biddingDeadline = _biddingDeadline;
        revealDeadline = _revealDeadline;
        deposit = _deposit;
        isBuyTender = _isBuyTender;
    }

    /**
     * @notice Compute the sealed bid hash for a given price, secret, and bidder bound to this tender.
     */
    function computeBidHash(
        uint256 price,
        bytes32 secret,
        address bidder
    ) public view returns (bytes32) {
        return keccak256(abi.encode(price, secret, bidder, address(this)));
    }

    /**
     * @notice Register a verified bidder before bidding closes.
     *         The real ID never goes on-chain; only a tender-specific scrambled personCode is stored.
     */
    function registerBidder(
        address account,
        string calldata name,
        bytes32 personCode
    ) external onlyOrganizer {
        require(block.timestamp < biddingDeadline, "Bidding already closed");
        require(account != address(0), "Invalid bidder address");
        require(bytes(name).length > 0, "Bidder name required");
        require(personCode != bytes32(0), "Invalid person code");
        require(!bidders[account].registered, "Account already registered");
        require(!usedPersonCode[personCode], "Person already registered in this tender");
        require(bidderList.length < MAX_BIDDERS, "Maximum bidder limit reached");

        bidders[account] = Bidder({
            registered: true,
            name: name,
            personCode: personCode,
            bidHash: bytes32(0),
            committed: false,
            commitSeq: 0,
            revealed: false,
            revealedPrice: 0
        });
        usedPersonCode[personCode] = true;
        bidderList.push(account);

        emit BidderRegistered(account, name, personCode);
    }

    /**
     * @notice Submit one sealed bid hash with the exact required deposit before the bidding deadline.
     */
    function commitBid(bytes32 bidHash) external payable {
        require(block.timestamp < biddingDeadline, "Bidding deadline has passed");
        Bidder storage b = bidders[msg.sender];
        require(b.registered, "Account is not registered");
        require(!b.committed, "Bid already submitted");
        require(bidHash != bytes32(0), "Bid hash cannot be empty");
        require(msg.value == deposit, "Exact deposit amount required");

        commitCounter += 1;
        b.bidHash = bidHash;
        b.committed = true;
        b.commitSeq = commitCounter;
        committedCount += 1;

        emit BidCommitted(msg.sender, bidHash, b.commitSeq, msg.value);
    }

    /**
     * @notice Reveal a previously committed bid during the reveal phase.
     *         Refunds the deposit immediately upon valid reveal.
     */
    function revealBid(uint256 price, bytes32 secret) external {
        require(block.timestamp >= biddingDeadline, "Reveal phase has not started");
        require(block.timestamp < revealDeadline, "Reveal deadline has passed");

        Bidder storage b = bidders[msg.sender];
        require(b.committed, "No sealed bid found for this account");
        require(!b.revealed, "Bid already revealed");
        require(price > 0, "Price must be above zero");

        bytes32 expectedHash = computeBidHash(price, secret, msg.sender);
        require(expectedHash == b.bidHash, "Price or secret does not match saved hash");

        b.revealed = true;
        b.revealedPrice = price;
        revealedCount += 1;

        // Buy tender: lowest price wins. Sell tender: highest price wins.
        // On a tie, the earlier sealed bid (smaller commitSeq) wins.
        bool isBetterPrice = isBuyTender
            ? price < winningPrice
            : price > winningPrice;
        if (
            !hasWinner ||
            isBetterPrice ||
            (price == winningPrice && b.commitSeq < winningCommitSeq)
        ) {
            hasWinner = true;
            winner = msg.sender;
            winningPrice = price;
            winningCommitSeq = b.commitSeq;
        }

        // Refund deposit after state updates (checks-effects-interactions)
        (bool refunded, ) = payable(msg.sender).call{value: deposit}("");
        require(refunded, "Deposit refund failed");

        emit BidRevealed(msg.sender, b.name, price, deposit);
    }

    /**
     * @notice Report the winning bidder after the reveal deadline.
     */
    function result()
        external
        view
        returns (
            bool hasValidBid,
            address winnerAddress,
            string memory winnerName,
            uint256 price,
            uint256 commitSequence
        )
    {
        require(block.timestamp >= revealDeadline, "Reveal phase has not ended");
        if (!hasWinner) {
            return (false, address(0), "", 0, 0);
        }
        return (true, winner, bidders[winner].name, winningPrice, winningCommitSeq);
    }

    /**
     * @notice Allow the organizer to collect forfeited deposits from unrevealed bids after reveal closes.
     */
    function collectForfeited() external onlyOrganizer {
        require(block.timestamp >= revealDeadline, "Reveal phase has not ended");
        require(!forfeitedCollected, "Forfeited deposits already collected");

        forfeitedCollected = true;
        uint256 unrevealed = committedCount - revealedCount;
        uint256 amount = unrevealed * deposit;

        if (amount > 0) {
            (bool sent, ) = payable(organizer).call{value: amount}("");
            require(sent, "Forfeited transfer failed");
        }

        emit ForfeitedCollected(organizer, unrevealed, amount);
    }

    /**
     * @notice Return all registered bidder addresses.
     */
    function getBidderAddresses() external view returns (address[] memory) {
        return bidderList;
    }

    /**
     * @notice Return summary data for all registered bidders for UI inspection.
     */
    function getAllBidders()
        external
        view
        returns (
            address[] memory accounts,
            string[] memory names,
            bytes32[] memory hashes,
            bool[] memory committed,
            bool[] memory revealed,
            uint256[] memory revealedPrices,
            uint256[] memory commitSeqs
        )
    {
        uint256 len = bidderList.length;
        accounts = new address[](len);
        names = new string[](len);
        hashes = new bytes32[](len);
        committed = new bool[](len);
        revealed = new bool[](len);
        revealedPrices = new uint256[](len);
        commitSeqs = new uint256[](len);

        for (uint256 i = 0; i < len; i++) {
            address acc = bidderList[i];
            Bidder storage b = bidders[acc];
            accounts[i] = acc;
            names[i] = b.name;
            hashes[i] = b.bidHash;
            committed[i] = b.committed;
            revealed[i] = b.revealed;
            revealedPrices[i] = b.revealedPrice;
            commitSeqs[i] = b.commitSeq;
        }
    }

    /**
     * @notice Return key tender metadata and live counts.
     */
    function getTenderInfo()
        external
        view
        returns (
            address _organizer,
            string memory _item,
            uint256 _biddingDeadline,
            uint256 _revealDeadline,
            uint256 _deposit,
            uint256 _bidderCount,
            uint256 _committedCount,
            uint256 _revealedCount,
            bool _forfeitedCollected,
            uint256 _blockTimestamp,
            bool _isBuyTender
        )
    {
        return (
            organizer,
            item,
            biddingDeadline,
            revealDeadline,
            deposit,
            bidderList.length,
            committedCount,
            revealedCount,
            forfeitedCollected,
            block.timestamp,
            isBuyTender
        );
    }
}
