// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {
    TimelockController
} from "@openzeppelin/contracts/governance/TimelockController.sol";

/*
 * @title KingdomTimeLock
 * @notice The time-delay enforcer for the Kingdom of Chains DAO.
 * @dev After a governance proposal passes in KingdomGovernor, it does NOT execute immediately.
 *      It is first queued here in the TimeLock for a minimum delay period (e.g., 2 days).
 *      This gives players time to react to a passed proposal before it takes effect.
 *      For example, if the community votes to slash a merchant's bond, the merchant has
 *      the delay window to appeal or withdraw before the action executes.
 *
 * @param minDelay: Minimum wait time (in seconds) between a passed proposal and its execution.
 * @param proposers: Addresses that can queue operations (typically just the Governor contract).
 * @param executors: Addresses that can execute queued operations (typically address(0) = anyone).
 * @param admin: Optional admin. Should be set to address(0) after deployment so the DAO is the only admin.
 */
contract KingdomTimeLock is TimelockController {
    constructor(
        uint256 minDelay,
        address[] memory proposers,
        address[] memory executors,
        address admin
    ) TimelockController(minDelay, proposers, executors, admin) {}
}
