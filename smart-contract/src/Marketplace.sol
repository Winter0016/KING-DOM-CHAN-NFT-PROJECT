// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {
    AccessControlUpgradeable
} from "openzeppelin-contracts-upgradeable/contracts/access/AccessControlUpgradeable.sol";
import {
    ReentrancyGuard
} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {
    EIP712Upgradeable
} from "openzeppelin-contracts-upgradeable/contracts/utils/cryptography/EIP712Upgradeable.sol";
import {
    SignatureChecker
} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {EquipmentNFT} from "./EquipmentNFT.sol";
import {CharacterNFT} from "./CharacterNFT.sol";
import {
    Initializable
} from "openzeppelin-contracts-upgradeable/contracts/proxy/utils/Initializable.sol";
import {
    UUPSUpgradeable
} from "openzeppelin-contracts-upgradeable/contracts/proxy/utils/UUPSUpgradeable.sol";

interface IReputationToken {
    function burn(address from, uint256 amount) external;
}

interface IGroschenToken {
    function burn(address from, uint256 amount) external;
    function mint(address to, uint256 amount) external;
}

/**
 * @title Marketplace
 * @notice The curated equipment store for Kingdom of Chains with an Off-Chain Orderbook.
 * @dev Replicates OpenSea's Seaport architecture using EIP-712 Lazy Minting.
 *
 *      THE OFF-CHAIN ORDERBOOK:
 *      - Listings and Offers do NOT exist on the blockchain until they are fulfilled.
 *      - Merchants sign `Listing` structs off-chain ($0 gas).
 *      - Buyers sign `Offer` structs off-chain ($0 gas).
 *      - Both are stored in a standard Web2 database by the Wagmi frontend.
 *
 *      FULFILLMENT (ON-CHAIN):
 *      - `fulfillListing()`: A buyer submits a merchant's off-chain signature to instantly buy an item.
 *      - `fulfillOffer()`: A merchant submits a buyer's off-chain signature to accept a trade offer.
 *      - Upon fulfillment, the EquipmentNFT is minted "lazy" (just-in-time) and Groschen/items are swapped.
 */
contract Marketplace is
    Initializable,
    AccessControlUpgradeable,
    ReentrancyGuard,
    EIP712Upgradeable,
    UUPSUpgradeable
{
    // ============================================================
    // Roles
    // ============================================================

    bytes32 public constant MERCHANT_ROLE = keccak256("MERCHANT_ROLE");

    // ============================================================
    // EIP-712 Structs & Type Hashes
    // ============================================================

    bytes32 public constant LISTING_TYPEHASH =
        keccak256(
            "Listing(address sellerTBA,uint256 sellerTokenId,string tokenURI,uint256 price,uint256 amount,uint256 haggleRepBonus,uint256 haggleRepPenalty,uint256 nonce,uint256 deadline)"
        );

    bytes32 public constant VOUCHER_TYPEHASH =
        keccak256(
            "CheckoutVoucher(address buyer,bytes32 listingHash,uint256 quantity,uint256 minReputation,uint256 nonce,uint256 deadline)"
        );

    bytes32 public constant TRADE_ITEM_TYPEHASH =
        keccak256("TradeItem(uint256 tokenId)");

    bytes32 public constant OFFER_TYPEHASH =
        keccak256(
            "Offer(address buyerTBA,bytes32 listingHash,uint256 quantity,uint256 offeredGroschen,TradeItem[] items,uint256 nonce,uint256 deadline)TradeItem(uint256 tokenId)"
        );

    struct Listing {
        address sellerTBA; // The merchant's Token Bound Account. Mirrors voucher.buyer and offer.buyerTBA.
        uint256 sellerTokenId;
        string tokenURI;
        uint256 price;
        uint256 amount;
        uint256 haggleRepBonus;
        uint256 haggleRepPenalty;
        uint256 nonce;
        uint256 deadline;
    }

    struct CheckoutVoucher {
        address buyer;
        bytes32 listingHash;
        uint256 quantity;
        uint256 minReputation;
        uint256 nonce;
        uint256 deadline;
    }

    struct TradeItem {
        uint256 tokenId;
    }

    struct Offer {
        address buyerTBA;
        bytes32 listingHash;
        uint256 quantity;
        uint256 offeredGroschen;
        TradeItem[] items;
        uint256 nonce;
        uint256 deadline;
    }

    // ============================================================
    // State Variables
    // ============================================================

    EquipmentNFT public equipmentNFT;
    IERC20 public groschenToken;
    address public reputationToken;
    CharacterNFT public characterNFT;

    /// @dev Tracks which EIP-712 signatures have already been executed or cancelled.
    mapping(bytes32 => bool) public isFulfilledOrCancelled;

    /// @dev Tracks the amount of items already sold from each listing signature hash.
    mapping(bytes32 => uint256) public amountSold;

    /// @notice The public address of the secure game server operator.
    address public serverOperator;

    /// @dev Tracks which server ticket nonces have already been consumed.
    mapping(uint256 => bool) public isVoucherNonceUsed;

    /// @notice Tracks the bond deposited by a Character (tokenId).
    mapping(uint256 => uint256) public merchantBond;
    uint256 public constant MERCHANT_BOND_AMOUNT = 500e18;

    uint256 public merchantAcquisitionFeeBps = 2000; // Defaults to 20%

    // ============================================================
    // Events
    // ============================================================

    event ListingFulfilled(
        bytes32 indexed listingHash,
        address indexed buyerTBA,
        address indexed sellerTBA
    );
    event MerchantBondLocked(uint256 indexed tokenId, uint256 amount);
    event MerchantBondReturned(uint256 indexed tokenId, uint256 amount);
    event MerchantBondSlashed(uint256 indexed tokenId, uint256 amount);

    event ListingCancelled(bytes32 indexed listingHash);

    event ListingAcquired(
        bytes32 indexed listingHash,
        address indexed merchant
    );

    event MerchantBondLocked(address indexed applicant, uint256 amount);
    event MerchantBondSlashed(address indexed merchant, uint256 amount);
    event MerchantBondReturned(address indexed applicant, uint256 amount);

    // ============================================================
    // Errors
    // ============================================================

    error InvalidSignature();
    error SignatureAlreadyUsed();
    error DeadlinePassed();
    error HashMismatch();
    error NotMerchant();
    error NotSeller();
    error NotOfferOwner();
    error BondAlreadyLocked();
    error NoBondFound();
    error CallFailed(uint256 index, bytes returnData);

    // ============================================================
    // Constructor
    // ============================================================

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @notice Initializes the Marketplace contract.
     */
    function initialize(
        address _equipmentNFT,
        address _groschenToken,
        address _reputationToken,
        address _characterNFT,
        address _timelockAddress
    ) public initializer {
        __EIP712_init("KingdomMarketplace", "1");
        __AccessControl_init();

        equipmentNFT = EquipmentNFT(_equipmentNFT);
        groschenToken = IERC20(_groschenToken);
        reputationToken = _reputationToken;
        characterNFT = CharacterNFT(_characterNFT);

        _grantRole(DEFAULT_ADMIN_ROLE, _timelockAddress);
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        serverOperator = 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266;
        merchantAcquisitionFeeBps = 2000; // Defaults to 20%
    }

    /**
     * @notice Updates the secure server operator address.
     * @dev Only callable by the DAO/Admin.
     */
    function setServerOperator(
        address _operator
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        serverOperator = _operator;
    }

    function setEquipmentNFT(
        address _equipmentNFT
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        equipmentNFT = EquipmentNFT(_equipmentNFT);
    }

    /**
     * @notice Authorizes upgrades to the implementation.
     * @dev Restricted to the DEFAULT_ADMIN_ROLE.
     */
    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}

    /**
     * @notice Returns the current implementation version.
     */
    function version() external pure virtual returns (string memory) {
        return "2.3";
    }

    // ============================================================
    // Merchant Bond Functions
    // ============================================================

    /**
     * @notice Locks a Groschen bond as part of a merchant application for a specific character.
     * @param tokenId The ID of the character applying for the merchant role.
     */
    function lockBond(uint256 tokenId) external nonReentrant {
        require(
            characterNFT.ownerOf(tokenId) == msg.sender,
            "Caller does not own the character"
        );
        if (merchantBond[tokenId] > 0) revert BondAlreadyLocked();
        bool success = groschenToken.transferFrom(
            msg.sender,
            address(this),
            MERCHANT_BOND_AMOUNT
        );
        require(success, "Transfer failed");
        merchantBond[tokenId] = MERCHANT_BOND_AMOUNT;
        emit MerchantBondLocked(tokenId, MERCHANT_BOND_AMOUNT);
    }

    /**
     * @notice Returns the bond to a rejected merchant applicant.
     * @param tokenId The ID of the character reclaiming the bond.
     */
    function reclaimBond(uint256 tokenId) external nonReentrant {
        require(
            characterNFT.ownerOf(tokenId) == msg.sender,
            "Caller does not own the character"
        );
        address characterTBA = characterNFT.tokenBoundAccount(tokenId);
        if (characterNFT.hasRole(MERCHANT_ROLE, characterTBA))
            revert("Active merchants cannot reclaim bond");

        uint256 bond = merchantBond[tokenId];
        if (bond == 0) revert NoBondFound();
        merchantBond[tokenId] = 0;
        bool success = groschenToken.transfer(msg.sender, bond);
        require(success, "Transfer failed");
        emit MerchantBondReturned(tokenId, bond);
    }

    /**
     * @notice Slashes a merchant's bond as punishment for scamming.
     * @dev Only callable by the DAO (DEFAULT_ADMIN_ROLE = KingdomTimeLock).
     * @param tokenId The ID of the character being punished.
     */
    function slashBond(uint256 tokenId) external onlyRole(DEFAULT_ADMIN_ROLE) {
        uint256 bond = merchantBond[tokenId];
        if (bond == 0) revert NoBondFound();
        merchantBond[tokenId] = 0;
        bool success = groschenToken.transfer(address(0xdead), bond);
        require(success, "Transfer failed");
        emit MerchantBondSlashed(tokenId, bond);
    }

    /**
     * @notice Updates the fee basis points for a merchant acquiring their own listing.
     * @dev Only callable by the DAO (DEFAULT_ADMIN_ROLE).
     */
    function setMerchantAcquisitionFee(
        uint256 feeBps
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(feeBps <= 10000, "Fee cannot exceed 100%");
        merchantAcquisitionFeeBps = feeBps;
    }

    // (grant/revoke logic removed in favor of CharacterNFT token-bound roles)

    // ============================================================
    // EIP-712 Hashing
    // ============================================================

    /**
     * @notice Computes the EIP-712 typed data hash for a Listing struct.
     * @param listing The off-chain listing struct signed by the merchant.
     * @return The bytes32 hash of the listing.
     */
    function hashListing(Listing memory listing) public pure returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    LISTING_TYPEHASH,
                    listing.sellerTBA,
                    listing.sellerTokenId,
                    keccak256(bytes(listing.tokenURI)),
                    listing.price,
                    listing.amount,
                    listing.haggleRepBonus,
                    listing.haggleRepPenalty,
                    listing.nonce,
                    listing.deadline
                )
            );
    }

    /**
     * @notice Computes the EIP-712 typed data hash for a CheckoutVoucher struct.
     */
    function hashVoucher(
        CheckoutVoucher memory voucher
    ) public pure returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    VOUCHER_TYPEHASH,
                    voucher.buyer,
                    voucher.listingHash,
                    voucher.quantity,
                    voucher.minReputation,
                    voucher.nonce,
                    voucher.deadline
                )
            );
    }

    /**
     * @notice Computes the EIP-712 typed data hash for an Offer struct.
     * @param offer The off-chain offer struct signed by the buyer.
     * @return The bytes32 hash of the offer.
     */
    function hashOffer(Offer memory offer) public pure returns (bytes32) {
        bytes32[] memory itemHashes = new bytes32[](offer.items.length);
        for (uint256 i = 0; i < offer.items.length; i++) {
            itemHashes[i] = keccak256(
                abi.encode(TRADE_ITEM_TYPEHASH, offer.items[i].tokenId)
            );
        }

        return
            keccak256(
                abi.encode(
                    OFFER_TYPEHASH,
                    offer.buyerTBA,
                    offer.listingHash,
                    offer.quantity,
                    offer.offeredGroschen,
                    keccak256(abi.encodePacked(itemHashes)),
                    offer.nonce,
                    offer.deadline
                )
            );
    }

    // ============================================================
    // Fulfillment (Execution)
    // ============================================================

    function _mintEquipment(
        address buyerTBA,
        Listing calldata listing
    ) internal {
        equipmentNFT.mint(buyerTBA, listing.tokenURI);
    }

    /**
     * @notice Instantly purchase a specific quantity of an item using a secure server-signed ticket voucher.
     * @dev Enforces the merchant's price, total stock, and verified limits per buyer via off-chain tickets.
     */
    function fulfillListingWithVoucher(
        Listing calldata listing,
        bytes calldata merchantSignature,
        CheckoutVoucher calldata voucher,
        bytes calldata operatorSignature,
        uint256 buyerTokenId
    ) external nonReentrant {
        require(
            characterNFT.ownerOf(buyerTokenId) == msg.sender,
            "Caller does not own the character"
        );
        require(
            voucher.buyer == characterNFT.tokenBoundAccount(buyerTokenId),
            "Voucher buyer does not match TBA"
        );
        require(
            block.timestamp <= voucher.deadline,
            "Voucher deadline has passed"
        );
        require(
            !isVoucherNonceUsed[voucher.nonce],
            "Voucher nonce already consumed"
        );

        bytes32 listingHash = hashListing(listing);
        require(
            voucher.listingHash == listingHash,
            "Voucher listingHash mismatch"
        );
        require(
            !isFulfilledOrCancelled[listingHash],
            "Listing already fulfilled or cancelled"
        );

        // Check total stock availability
        if (amountSold[listingHash] + voucher.quantity > listing.amount)
            revert SignatureAlreadyUsed();
        if (block.timestamp > listing.deadline) revert DeadlinePassed();
        if (block.timestamp > voucher.deadline) revert DeadlinePassed();

        // Verify buyer meets the minimum reputation required by the voucher
        if (voucher.minReputation > 0) {
            require(
                IERC20(reputationToken).balanceOf(voucher.buyer) >=
                    voucher.minReputation,
                "Insufficient reputation"
            );
        }

        // 1. Verify Server Operator Ticket Signature
        bytes32 voucherHash = hashVoucher(voucher);
        bytes32 operatorDigest = _hashTypedDataV4(voucherHash);
        bool isValidOperator = SignatureChecker.isValidSignatureNow(
            serverOperator,
            operatorDigest,
            operatorSignature
        );
        if (!isValidOperator) revert InvalidSignature();

        // 2. Verify Merchant Listing Signature
        // Derive merchant EOA on-chain — no EOA stored in the Listing struct.
        bytes32 merchantDigest = _hashTypedDataV4(listingHash);
        address merchantEOA = characterNFT.ownerOf(listing.sellerTokenId);
        bool isValidMerchant = SignatureChecker.isValidSignatureNow(
            merchantEOA,
            merchantDigest,
            merchantSignature
        );
        if (!isValidMerchant) revert InvalidSignature();

        // 3. Verify seller TBA matches the sellerTokenId (mirrors buyer TBA check)
        require(
            listing.sellerTBA == characterNFT.tokenBoundAccount(listing.sellerTokenId),
            "Listing seller does not match TBA"
        );
        require(
            characterNFT.hasRole(MERCHANT_ROLE, listing.sellerTBA),
            "Character is not a merchant"
        );

        // Consume the voucher ticket nonce
        isVoucherNonceUsed[voucher.nonce] = true;

        // Update the sold count
        amountSold[listingHash] += voucher.quantity;
        if (amountSold[listingHash] >= listing.amount) {
            isFulfilledOrCancelled[listingHash] = true;
        }

        // Transfer offered Groschen (Burn from buyer TBA, Mint to seller TBA)
        if (listing.price > 0) {
            IGroschenToken(address(groschenToken)).burn(
                voucher.buyer,
                listing.price * voucher.quantity
            );
            IGroschenToken(address(groschenToken)).mint(
                listing.sellerTBA,
                listing.price * voucher.quantity
            );
        }

        // Lazy Mint the Item(s) directly to Buyer in a loop
        for (uint256 i = 0; i < voucher.quantity; i++) {
            _mintEquipment(voucher.buyer, listing);
        }

        emit ListingFulfilled(listingHash, voucher.buyer, listing.sellerTBA);
    }

    /**
     * @notice A Merchant accepts an off-chain offer from a buyer.
     * @dev Executes the swaps for the haggled deal: JIT mints the equipment NFT to the buyer,
     *      transfers offered Groschen from buyer's TBA to the merchant's EOA, and transfers
     *      offered items from buyer's TBA to merchant's TBA.
     */
    function fulfillOffer(
        Listing calldata listing,
        Offer calldata offer,
        bytes calldata buyerSignature,
        bytes calldata operatorSignature,
        uint256 buyerTokenId
    ) external nonReentrant {
        // 1. Verify msg.sender owns the listing character (EOA derived on-chain, not in struct)
        require(
            characterNFT.ownerOf(listing.sellerTokenId) == msg.sender,
            "Caller does not own the listing character"
        );

        // 2. Verify seller TBA matches (mirrors buyer TBA check)
        require(
            listing.sellerTBA == characterNFT.tokenBoundAccount(listing.sellerTokenId),
            "Listing seller does not match TBA"
        );
        require(
            characterNFT.hasRole(MERCHANT_ROLE, listing.sellerTBA),
            "Character is not a merchant"
        );

        // 3. Verify buyer TBA matches
        require(
            characterNFT.tokenBoundAccount(buyerTokenId) == offer.buyerTBA,
            "Buyer TBA mismatch"
        );

        // 4. Verify deadlines
        if (block.timestamp > listing.deadline) revert DeadlinePassed();
        if (block.timestamp > offer.deadline) revert DeadlinePassed();

        // 5. Verify Listing Hash matches
        bytes32 listingHash = hashListing(listing);
        require(offer.listingHash == listingHash, "Listing hash mismatch");

        // 6. Verify and consume Listing Stock
        if (amountSold[listingHash] + offer.quantity > listing.amount)
            revert SignatureAlreadyUsed();
        if (isFulfilledOrCancelled[listingHash]) revert SignatureAlreadyUsed();

        // 7. Verify and consume Offer
        bytes32 offerHash = hashOffer(offer);
        if (isFulfilledOrCancelled[offerHash]) revert SignatureAlreadyUsed();

        // 8. Verify Server Operator signature on the Offer digest
        bytes32 operatorDigest = _hashTypedDataV4(offerHash);
        bool isValidOperator = SignatureChecker.isValidSignatureNow(
            serverOperator,
            operatorDigest,
            operatorSignature
        );
        if (!isValidOperator) revert InvalidSignature();

        // 8.5 Verify Buyer's signature on the Offer digest
        bytes32 buyerDigest = _hashTypedDataV4(offerHash);
        address buyerEOA = characterNFT.ownerOf(buyerTokenId);
        bool isValidBuyer = SignatureChecker.isValidSignatureNow(
            buyerEOA,
            buyerDigest,
            buyerSignature
        );
        if (!isValidBuyer) revert InvalidSignature();

        // Consume state (mark offer used, increment sold)
        isFulfilledOrCancelled[offerHash] = true;
        amountSold[listingHash] += offer.quantity;
        if (amountSold[listingHash] >= listing.amount) {
            isFulfilledOrCancelled[listingHash] = true;
        }

        // 9. Execute swaps — listing.sellerTBA used directly, no re-derivation needed
        // A) Transfer offered Groschen: burn from buyer TBA, mint to seller TBA
        if (offer.offeredGroschen > 0) {
            IGroschenToken(address(groschenToken)).burn(
                offer.buyerTBA,
                offer.offeredGroschen
            );
            IGroschenToken(address(groschenToken)).mint(
                listing.sellerTBA,
                offer.offeredGroschen
            );
        }

        // B) Transfer trade items: buyer TBA → seller TBA
        for (uint256 i = 0; i < offer.items.length; i++) {
            uint256 tokenId = offer.items[i].tokenId;
            require(
                equipmentNFT.ownerOf(tokenId) == offer.buyerTBA,
                "Buyer TBA does not own item"
            );
            equipmentNFT.transferFrom(offer.buyerTBA, listing.sellerTBA, tokenId);
        }

        // C) JIT-mint listed item to the buyer
        for (uint256 i = 0; i < offer.quantity; i++) {
            _mintEquipment(offer.buyerTBA, listing);
        }

        // D) Reward reputation bonus to buyer TBA
        if (listing.haggleRepBonus > 0) {
            _mintTrait(
                reputationToken,
                offer.buyerTBA,
                listing.haggleRepBonus * offer.quantity
            );
        }

        emit ListingFulfilled(listingHash, offer.buyerTBA, listing.sellerTBA);
    }

    // ============================================================
    // Cancellations
    // ============================================================

    /**
     * @notice Invalidates a listing signature on-chain so it cannot be fulfilled.
     * @dev Only the seller who created the listing can cancel it.
     * @param listing The listing data to invalidate.
     */
    function cancelListing(Listing calldata listing) external {
        if (msg.sender != characterNFT.ownerOf(listing.sellerTokenId)) revert NotSeller();
        bytes32 listingHash = hashListing(listing);
        isFulfilledOrCancelled[listingHash] = true;
        emit ListingCancelled(listingHash);
    }

    // ============================================================
    // Internal Helpers
    // ============================================================

    /**
     * @dev Calls mint() on a trait token contract to issue tokens directly into a TBA.
     *      This contract must hold MINTER_ROLE on the trait token contract.
     */
    function _mintTrait(
        address traitToken,
        address to,
        uint256 amount
    ) internal {
        (bool success, ) = traitToken.call(
            abi.encodeWithSignature("mint(address,uint256)", to, amount)
        );
        require(success, "Trait mint failed");
    }

    /**
     * @dev Calls burn() on a trait token contract to deduct tokens from a TBA.
     *      This contract must hold BURNER_ROLE on the trait token contract.
     */
    function _burnTrait(
        address traitToken,
        address from,
        uint256 amount
    ) internal {
        (bool success, ) = traitToken.call(
            abi.encodeWithSignature("burn(address,uint256)", from, amount)
        );
        require(success, "Trait burn failed");
    }

    /**
     * @notice Helper to check if an address is an approved merchant.
     */
    function isApprovedMerchant(address account) public view returns (bool) {
        return characterNFT.hasRole(MERCHANT_ROLE, account);
    }

    /**
     * @notice Slashing mechanism to punish buyers for rejected/spam offers.
     * @dev Restricted to the server operator.
     */
    function slashReputation(address buyer, uint256 penalty) external {
        require(msg.sender == serverOperator, "Not Authorized");
        IReputationToken(reputationToken).burn(buyer, penalty);
    }

    uint256[50] private __gap;
}
