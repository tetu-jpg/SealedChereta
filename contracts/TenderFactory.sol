// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./SealedBid.sol";

/**
 * @title TenderFactory
 * @notice Creates and tracks multiple SealedBid tender contracts on-chain.
 */
contract TenderFactory {
    address[] private tenders;

    event TenderCreated(
        address indexed tenderAddress,
        address indexed organizer,
        string item,
        uint256 biddingDeadline,
        uint256 revealDeadline,
        uint256 deposit,
        bool isBuyTender
    );

    function createTender(
        string memory item,
        uint256 biddingDeadline,
        uint256 revealDeadline,
        uint256 deposit,
        bool isBuyTender
    ) external returns (address) {
        SealedBid tender = new SealedBid(
            msg.sender,
            item,
            biddingDeadline,
            revealDeadline,
            deposit,
            isBuyTender
        );
        address tenderAddr = address(tender);
        tenders.push(tenderAddr);

        emit TenderCreated(
            tenderAddr,
            msg.sender,
            item,
            biddingDeadline,
            revealDeadline,
            deposit,
            isBuyTender
        );
        return tenderAddr;
    }

    function getTenders() external view returns (address[] memory) {
        return tenders;
    }

    function getTenderCount() external view returns (uint256) {
        return tenders.length;
    }
}
