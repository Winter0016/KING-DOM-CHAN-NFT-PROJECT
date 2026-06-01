// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title GroschenToken
 * @notice The in-game currency of Kingdom of Chains.
 * @dev Earned by completing quests on the QuestBoard.
 *      Spent at the Marketplace to buy equipment.
 *      Stored directly inside a character's Token Bound Account (TBA).
 *      Only authorized contracts (QuestBoard, Marketplace) can mint Groschen.
 */
contract GroschenToken is ERC20, AccessControl {
    /// @notice Role required to mint new Groschen. Granted to QuestBoard and Marketplace.
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    /// @notice Role required to burn Groschen (e.g., pulling funds from a TBA for a purchase).
    bytes32 public constant BURNER_ROLE = keccak256("BURNER_ROLE");

    constructor() ERC20("Groschen", "GRSCH") {
        // The deployer becomes the default admin and can grant roles to other contracts.
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(MINTER_ROLE, msg.sender);
        _grantRole(BURNER_ROLE, msg.sender);
    }

    /**
     * @notice Mints Groschen into a target address (usually a character's TBA).
     * @dev Only callable by contracts with the MINTER_ROLE (e.g., QuestBoard).
     */
    function mint(address to, uint256 amount) external onlyRole(MINTER_ROLE) {
        _mint(to, amount);
    }

    /**
     * @notice Burns Groschen from a target address (e.g., paying for an item at the Marketplace).
     * @dev Only callable by contracts with the BURNER_ROLE (e.g., Marketplace).
     */
    function burn(address from, uint256 amount) external onlyRole(BURNER_ROLE) {
        _burn(from, amount);
    }
}
