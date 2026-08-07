// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {
    ERC20Votes
} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import {
    ERC20Permit
} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Nonces} from "@openzeppelin/contracts/utils/Nonces.sol";

/**
 * @title ReputationToken
 * @notice Represents the REP (Reputation) stat AND the governance voting token.
 * @dev REP is unique among the four traits because it serves a DUAL PURPOSE:
 *
 *      PURPOSE 1 — GAME STAT:
 *      - Increases when a player succeeds at a quest or a haggle negotiation.
 *      - Decreases when a player fails a haggle negotiation.
 *      - Gates access to high-tier quests and items (e.g., "Royal Armor requires 100 REP").
 *
 *      PURPOSE 2 — GOVERNANCE VOTING POWER:
 *      - Uses ERC20Votes extension so that the KingdomGovernor can use REP balances as votes.
 *      - ERC20Votes uses "vote snapshots" — it records every player's REP balance at the moment
 *        a proposal is created. This prevents players from buying REP mid-vote to cheat.
 *      - Players must call `delegate(address)` (or `delegate(msg.sender)` for self-delegation)
 *        to activate their voting power. This is standard OpenZeppelin governance behavior.
 */
contract ReputationToken is ERC20, ERC20Permit, ERC20Votes, AccessControl {
    /// @notice Role required to mint REP. Granted to QuestBoard and Marketplace.
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    /// @notice Role required to burn REP. Granted to Marketplace (for failed haggle penalty).
    bytes32 public constant BURNER_ROLE = keccak256("BURNER_ROLE");

    constructor() ERC20("Reputation", "REP") ERC20Permit("Reputation") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /**
     * @notice Mints REP into a target address (a character's TBA).
     * @dev Called by QuestBoard when a quest is won, or Marketplace when a haggle succeeds.
     */
    function mint(address to, uint256 amount) external onlyRole(MINTER_ROLE) {
        _mint(to, amount);
    }

    /**
     * @notice Burns REP from a target address (penalty for a failed haggle).
     * @dev Called by Marketplace when a haggle negotiation fails.
     *      Will not underflow — if a player has 0 REP, nothing is burned.
     */
    function burn(address from, uint256 amount) external onlyRole(BURNER_ROLE) {
        uint256 balance = balanceOf(from);
        // Burn only what we can. Reputation cannot go below zero.
        uint256 burnAmount = balance >= amount ? amount : balance;
        if (burnAmount > 0) {
            _burn(from, burnAmount);
        }
    }

    // ==========================================================================
    // Required overrides for ERC20Votes compatibility
    // ERC20Votes needs to hook into the _update function to track vote checkpoints.
    // ==========================================================================

    function _update(
        address from,
        address to,
        uint256 value
    ) internal override(ERC20, ERC20Votes) {
        super._update(from, to, value);
    }

    function nonces(
        address owner
    ) public view override(ERC20Permit, Nonces) returns (uint256) {
        return super.nonces(owner);
    }
}
