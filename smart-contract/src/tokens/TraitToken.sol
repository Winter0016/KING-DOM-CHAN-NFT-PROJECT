// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title TraitToken
 * @notice Abstract base contract for all character stat tokens (STR, AGI, INT).
 * @dev Each stat is an ERC-20 token stored inside a character's Token Bound Account.
 *      Only authorized game contracts (QuestBoard) can mint these tokens.
 *      Unlike Groschen, these tokens are NOT a currency — they represent permanent
 *      character growth and cannot be freely transferred between players.
 */
abstract contract TraitToken is ERC20, AccessControl {
    /// @notice Role required to mint new trait tokens. Granted to QuestBoard.
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    constructor(string memory name, string memory symbol) ERC20(name, symbol) {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /**
     * @notice Mints trait tokens into a target address (always a character's TBA).
     * @dev Only callable by the QuestBoard contract.
     */
    function mint(address to, uint256 amount) external onlyRole(MINTER_ROLE) {
        _mint(to, amount);
    }
    function burn(address to, uint256 amount) external onlyRole(MINTER_ROLE) {
        _burn(to, amount);
    }

    /**
     * @notice Overrides the ERC20 _update function to make the token soulbound.
     * @dev Only allows minting (from address(0)) and burning (to address(0)).
     */
    function _update(address from, address to, uint256 value) internal override {
        require(from == address(0) || to == address(0), "TraitTokens are soulbound and cannot be transferred");
        super._update(from, to, value);
    }
}

// =============================================================================
// STRENGTH TOKEN
// =============================================================================

/**
 * @title StrengthToken
 * @notice Represents the STR stat of a character.
 * @dev Earned by completing physical/combat quests.
 *      Required to equip heavy weapons and armor.
 *      Example: "Knight's Longsword requires 50 STR in your TBA."
 */
contract StrengthToken is TraitToken {
    constructor() TraitToken("Strength", "STR") {}
}

// =============================================================================
// AGILITY TOKEN
// =============================================================================

/**
 * @title AgilityToken
 * @notice Represents the AGI stat of a character.
 * @dev Earned by completing speed/stealth quests.
 *      Required to equip light armor and fast weapons.
 *      Example: "Leather Armor requires 30 AGI in your TBA."
 */
contract AgilityToken is TraitToken {
    constructor() TraitToken("Agility", "AGI") {}
}

// =============================================================================
// INTELLIGENCE TOKEN
// =============================================================================

/**
 * @title IntelligenceToken
 * @notice Represents the INT stat of a character.
 * @dev Automatically increments based on the total number of quests completed.
 *      The more quests a player participates in (win or lose), the smarter they get.
 *      A unique quest can only increment INT once per character to prevent gaming.
 *      Unlocks special rewards, shop discounts, and crafting recipes.
 */
contract IntelligenceToken is TraitToken {
    constructor() TraitToken("Intelligence", "INT") {}
}
