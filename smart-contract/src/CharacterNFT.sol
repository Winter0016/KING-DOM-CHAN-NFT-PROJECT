// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IERC6551Registry} from "./interfaces/IERC6551Registry.sol";

/**
 * @title CharacterNFT
 * @notice The playable character NFT for Kingdom of Chains.
 * @dev Each token represents one player character.
 *      When minted, the player specifies a custom name, and the role defaults to "Peasant".
 *      The contract automatically creates a Token Bound Account (TBA)
 *      for the character via the ERC-6551 Registry.
 *
 *      Whoever holds the CharacterNFT controls the TBA and everything inside it.
 */
contract CharacterNFT is ERC721, Ownable, AccessControl {
    // ==========================================================================
    // State Variables
    // ==========================================================================

    /// @notice The ERC-6551 Registry used to deploy Token Bound Accounts.
    IERC6551Registry public immutable registry;

    /// @notice The master implementation contract for all Token Bound Accounts.
    address public immutable tbaImplementation;

    /// @notice Auto-incrementing token ID counter.
    uint256 public currentTokenId;

    /// @notice Maps tokenId => address of its Token Bound Account.
    mapping(uint256 => address) public tokenBoundAccount;

    struct CharacterData {
        string name;
    }

    /// @notice Maps tokenId => CharacterData
    mapping(uint256 => CharacterData) public characters;

    // ==========================================================================
    // Events
    // ==========================================================================

    event CharacterMinted(
        address indexed player,
        uint256 indexed tokenId,
        address indexed tba,
        string name
    );

    // ==========================================================================
    // Constructor
    // ==========================================================================

    constructor(
        address _registry,
        address _tbaImplementation
    ) ERC721("Kingdom of Chains Character", "CITIZEN") Ownable(msg.sender) {
        registry = IERC6551Registry(_registry);
        tbaImplementation = _tbaImplementation;
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    // ==========================================================================
    // Core Functions
    // ==========================================================================

    /**
     * @notice Mints a new character NFT and automatically creates its Token Bound Account.
     * @param characterName The custom name the player chooses for their character.
     */
    function mint(
        string memory characterName
    ) external returns (uint256 tokenId, address tba) {
        currentTokenId++;
        tokenId = currentTokenId;

        // Mint the character NFT to the caller.
        _mint(msg.sender, tokenId);

        // Store the character data.
        characters[tokenId] = CharacterData({name: characterName});

        // Automatically deploy a Token Bound Account for this character.
        // Salt is 0 — each (implementation, chainId, contract, tokenId) combination is unique.
        tba = registry.createAccount(
            tbaImplementation,
            bytes32(0),
            block.chainid,
            address(this),
            tokenId
        );

        tokenBoundAccount[tokenId] = tba;

        // Grant the default role to the TBA
        _grantRole(keccak256("CITIZEN_ROLE"), tba);

        emit CharacterMinted(msg.sender, tokenId, tba, characterName);
    }

    /**
     * @notice Resolves multiple inheritance conflict for supportsInterface.
     */
    function supportsInterface(
        bytes4 interfaceId
    ) public view virtual override(ERC721, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }

    /**
     * @notice Helper to check if a character has a specific role directly by their Token ID.
     */
    function hasRoleByToken(
        uint256 tokenId,
        bytes32 roleHash
    ) external view returns (bool) {
        address tba = tokenBoundAccount[tokenId];
        return hasRole(roleHash, tba);
    }
}
