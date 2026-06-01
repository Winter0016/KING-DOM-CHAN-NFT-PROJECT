// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {
    ERC721URIStorage
} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title EquipmentNFT
 * @notice Represents wearable items in Kingdom of Chains: weapons, armor, clothing, and horses.
 * @dev Each token is a unique piece of equipment with stat requirements.
 *      Equipment can ONLY be minted by the Marketplace contract (which holds MINTER_ROLE).
 *      Equipment is stored inside a character's Token Bound Account (TBA) after purchase.
 *      Stat requirements are checked by the Marketplace before allowing a character to equip.
 *
 *      IMPORTANT: Merchants mint equipment INTO the Marketplace listing (escrow),
 *      NOT into their own TBA. They are sellers, not self-suppliers.
 */
contract EquipmentNFT is ERC721URIStorage, AccessControl {
    // ============================================================
    // Roles
    // ============================================================

    /// @notice Only the Marketplace contract can mint new equipment.
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    /// @notice Only authorized game contracts/admins can burn equipment.
    bytes32 public constant BURNER_ROLE = keccak256("BURNER_ROLE");

    // ============================================================
    // Data Structures
    // ============================================================

    // ============================================================
    // State Variables
    // ============================================================

    /// @notice Auto-incrementing token ID counter.
    uint256 public currentTokenId;

    // ============================================================
    // Events
    // ============================================================

    event EquipmentMinted(
        uint256 indexed tokenId,
        address indexed mintedBy,
        string tokenURI
    );

    event EquipmentBurned(
        uint256 indexed tokenId,
        address indexed burnedBy
    );

    // ============================================================
    // Constructor
    // ============================================================

    constructor() ERC721("Kingdom of Chains Equipment", "GEAR") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(BURNER_ROLE, msg.sender);
    }

    // ============================================================
    // Core Functions
    // ============================================================

    /**
     * @notice Mints a new equipment NFT and assigns it to the Marketplace (escrow) on creation.
     * @dev Only the Marketplace contract (MINTER_ROLE) can call this.
     *      The Marketplace holds the item until a player purchases it.
     * @param to            The address to mint to (should always be the Marketplace contract).
     * @param tokenURI      The IPFS URI containing all metadata and stats for this equipment.
     * @return tokenId      The ID of the newly minted equipment token.
     */
    function mint(
        address to,
        string memory tokenURI
    ) external onlyRole(MINTER_ROLE) returns (uint256 tokenId) {
        currentTokenId++;
        tokenId = currentTokenId;

        _mint(to, tokenId);
        _setTokenURI(tokenId, tokenURI);

        emit EquipmentMinted(tokenId, to, tokenURI);
    }

    /**
     * @notice Burns a specific equipment NFT.
     * @dev Allows either the token owner / approved operator, or a caller with BURNER_ROLE.
     * @param tokenId The ID of the equipment token to burn.
     */
    function burn(uint256 tokenId) external {
        if (!hasRole(BURNER_ROLE, msg.sender)) {
            address owner = ownerOf(tokenId);
            require(
                msg.sender == owner || isApprovedForAll(owner, msg.sender) || getApproved(tokenId) == msg.sender,
                "ERC721: caller is not token owner or approved"
            );
        }

        _burn(tokenId);

        emit EquipmentBurned(tokenId, msg.sender);
    }

    /**
     * @dev Overrides internal _update to clean up the token URI storage on burn.
     */
    function _update(
        address to,
        uint256 tokenId,
        address auth
    ) internal override returns (address) {
        address previousOwner = super._update(to, tokenId, auth);

        // If the token is being burned (transferred to address(0))
        if (to == address(0)) {
            _setTokenURI(tokenId, "");
        }

        return previousOwner;
    }

    // ============================================================
    // Required overrides
    // ============================================================

    /**
     * @dev Resolves inheritance ambiguity between ERC721URIStorage and AccessControl for ERC165.
     */
    function supportsInterface(
        bytes4 interfaceId
    ) public view override(ERC721URIStorage, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
