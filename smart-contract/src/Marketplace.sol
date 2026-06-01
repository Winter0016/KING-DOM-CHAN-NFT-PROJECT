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
            "Listing(address seller,uint256 sellerTokenId,string tokenURI,uint256 price,uint256 amount,uint256 haggleRepBonus,uint256 haggleRepPenalty,uint256 nonce,uint256 deadline)"
        );

    bytes32 public constant TRADE_ITEM_TYPEHASH =
        keccak256("TradeItem(uint256 tokenId)");

    bytes32 public constant OFFER_TYPEHASH =
        keccak256(
            "Offer(address buyerTBA,bytes32 listingHash,uint256 offeredGroschen,TradeItem[] items,uint256 nonce,uint256 deadline)TradeItem(uint256 tokenId)"
        );

    bytes32 public constant VOUCHER_TYPEHASH =
        keccak256(
            "CheckoutVoucher(address buyer,bytes32 listingHash,uint256 quantity,uint256 minReputation,uint256 nonce,uint256 deadline)"
        );

    struct Listing {
        address seller;
        uint256 sellerTokenId;
        string tokenURI;
        uint256 price;
        uint256 amount; // Total stock amount allowed to be minted/purchased
        uint256 haggleRepBonus;
        uint256 haggleRepPenalty;
        uint256 nonce;
        uint256 deadline;
    }

    struct TradeItem {
        uint256 tokenId;
    }

    struct Offer {
        address buyerTBA;
        bytes32 listingHash;
        uint256 offeredGroschen;
        TradeItem[] items;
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
        address indexed seller
    );
    event MerchantBondLocked(uint256 indexed tokenId, uint256 amount);
    event MerchantBondReturned(uint256 indexed tokenId, uint256 amount);
    event MerchantBondSlashed(uint256 indexed tokenId, uint256 amount);
    event OfferFulfilled(
        bytes32 indexed listingHash,
        bytes32 indexed offerHash,
        address buyerTBA,
        address seller
    );
    event OfferRejected(
        bytes32 indexed listingHash,
        bytes32 indexed offerHash,
        address buyerTBA
    );

    event ListingCancelled(bytes32 indexed listingHash);
    event OfferCancelled(bytes32 indexed offerHash);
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
        return "1.2";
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
            characterNFT.tokenBoundAccount(tokenId) == msg.sender,
            "Caller is not the character's TBA"
        );
        if (merchantBond[tokenId] > 0) revert BondAlreadyLocked();
        groschenToken.transferFrom(
            msg.sender,
            address(this),
            MERCHANT_BOND_AMOUNT
        );
        merchantBond[tokenId] = MERCHANT_BOND_AMOUNT;
        emit MerchantBondLocked(tokenId, MERCHANT_BOND_AMOUNT);
    }

    /**
     * @notice Returns the bond to a rejected merchant applicant.
     * @param tokenId The ID of the character reclaiming the bond.
     */
    function reclaimBond(uint256 tokenId) external nonReentrant {
        require(
            characterNFT.tokenBoundAccount(tokenId) == msg.sender,
            "Caller is not the character's TBA"
        );
        if (characterNFT.hasRole(MERCHANT_ROLE, msg.sender))
            revert("Active merchants cannot reclaim bond");

        uint256 bond = merchantBond[tokenId];
        if (bond == 0) revert NoBondFound();
        merchantBond[tokenId] = 0;
        groschenToken.transfer(msg.sender, bond);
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
        groschenToken.transfer(address(0xdead), bond);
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
                    listing.seller,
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
     * @dev Internal helper to hash a single TradeItem struct.
     */
    function hashTradeItem(
        TradeItem memory item
    ) internal pure returns (bytes32) {
        return keccak256(abi.encode(TRADE_ITEM_TYPEHASH, item.tokenId));
    }

    /**
     * @notice Computes the EIP-712 typed data hash for an Offer struct.
     * @param offer The off-chain offer struct signed by the buyer.
     * @return The bytes32 hash of the offer.
     */
    function hashOffer(Offer memory offer) public pure returns (bytes32) {
        bytes32[] memory itemHashes = new bytes32[](offer.items.length);
        for (uint256 i = 0; i < offer.items.length; i++) {
            itemHashes[i] = hashTradeItem(offer.items[i]);
        }

        bytes32 itemsHash;
        assembly {
            // Hash the concatenated bytes32 array per EIP-712 standard for arrays
            itemsHash := keccak256(
                add(itemHashes, 32),
                mul(mload(itemHashes), 32)
            )
        }

        return
            keccak256(
                abi.encode(
                    OFFER_TYPEHASH,
                    offer.buyerTBA,
                    offer.listingHash,
                    offer.offeredGroschen,
                    itemsHash,
                    offer.nonce,
                    offer.deadline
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
     * @notice Instantly purchase an item at the full asking price.
     * @dev The buyer submits the merchant's signature to execute the trade on-chain.
     * @param listing   The full details of the merchant's off-chain listing.
     * @param signature The EIP-712 signature generated by the merchant.
     */

    function fulfillListing(
        Listing calldata listing,
        bytes calldata signature,
        uint256 buyerTokenId
    ) external nonReentrant {
        require(
            characterNFT.tokenBoundAccount(buyerTokenId) == msg.sender,
            "Caller is not a valid Character TBA"
        );
        bytes32 listingHash = hashListing(listing);
        if (isFulfilledOrCancelled[listingHash]) revert SignatureAlreadyUsed();
        if (amountSold[listingHash] >= listing.amount)
            revert SignatureAlreadyUsed();
        if (block.timestamp > listing.deadline) revert DeadlinePassed();

        bytes32 digest = _hashTypedDataV4(listingHash);
        bool isValid = SignatureChecker.isValidSignatureNow(
            listing.seller,
            digest,
            signature
        );
        if (!isValid) revert InvalidSignature();
        require(
            characterNFT.tokenBoundAccount(listing.sellerTokenId) ==
                listing.seller,
            "Listing seller is not the character's TBA"
        );
        require(
            characterNFT.hasRole(MERCHANT_ROLE, listing.seller),
            "Character is not a merchant"
        );

        amountSold[listingHash]++;
        if (amountSold[listingHash] >= listing.amount) {
            isFulfilledOrCancelled[listingHash] = true;
        }

        // Pull Groschen to Seller's TBA
        address sellerTBA = characterNFT.tokenBoundAccount(
            listing.sellerTokenId
        );
        groschenToken.transferFrom(msg.sender, sellerTBA, listing.price);

        // Lazy Mint the Item directly to Buyer
        _mintEquipment(msg.sender, listing);

        emit ListingFulfilled(listingHash, msg.sender, listing.seller);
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
            characterNFT.tokenBoundAccount(buyerTokenId) == msg.sender,
            "Caller is not a valid Character TBA"
        );
        require(
            voucher.buyer == msg.sender,
            "Voucher buyer does not match msg.sender"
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

        // Check total stock availability
        if (amountSold[listingHash] + voucher.quantity > listing.amount)
            revert SignatureAlreadyUsed();
        if (block.timestamp > listing.deadline) revert DeadlinePassed();

        // Verify buyer meets the minimum reputation required by the voucher
        if (voucher.minReputation > 0) {
            require(
                IERC20(reputationToken).balanceOf(msg.sender) >=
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
        bytes32 merchantDigest = _hashTypedDataV4(listingHash);
        bool isValidMerchant = SignatureChecker.isValidSignatureNow(
            listing.seller,
            merchantDigest,
            merchantSignature
        );
        if (!isValidMerchant) revert InvalidSignature();

        require(
            characterNFT.tokenBoundAccount(listing.sellerTokenId) ==
                listing.seller,
            "Listing seller is not the character's TBA"
        );
        require(
            characterNFT.hasRole(MERCHANT_ROLE, listing.seller),
            "Character is not a merchant"
        );

        // Consume the voucher ticket nonce
        isVoucherNonceUsed[voucher.nonce] = true;

        // Update the sold count
        amountSold[listingHash] += voucher.quantity;
        if (amountSold[listingHash] >= listing.amount) {
            isFulfilledOrCancelled[listingHash] = true;
        }

        // Pull Groschen to Seller's TBA (price * quantity)
        address sellerTBA = characterNFT.tokenBoundAccount(
            listing.sellerTokenId
        );
        groschenToken.transferFrom(
            msg.sender,
            sellerTBA,
            listing.price * voucher.quantity
        );

        // Lazy Mint the Item(s) directly to Buyer in a loop
        for (uint256 i = 0; i < voucher.quantity; i++) {
            _mintEquipment(msg.sender, listing);
        }

        emit ListingFulfilled(listingHash, msg.sender, listing.seller);
    }

    /**
     * @notice A Merchant accepts an off-chain offer from a buyer.
     * @dev Executes the buyer's calldata (transferring trade items to the seller).
    /**
     * @notice A Merchant accepts an off-chain offer from a buyer.
     * @dev Executes the buyer's calldata (transferring trade items to the seller).
     *      Buyer's TBA must have approved this Marketplace to spend their tokens.
     * @param listing        The original listing data to prove the offer's listingHash is valid.
     * @param offer          The full details of the buyer's off-chain offer.
     * @param buyerSignature The EIP-712 signature generated by the buyer.
     */
    function fulfillOffer(
        Listing calldata listing,
        Offer calldata offer,
        bytes calldata buyerSignature,
        uint256 buyerTokenId
    ) external nonReentrant {
        if (msg.sender != listing.seller) revert NotSeller();
        require(
            characterNFT.tokenBoundAccount(listing.sellerTokenId) == msg.sender,
            "Caller is not the character's TBA"
        );
        require(
            characterNFT.tokenBoundAccount(buyerTokenId) == offer.buyerTBA,
            "Buyer TBA is invalid"
        );
        require(
            characterNFT.hasRole(MERCHANT_ROLE, listing.seller),
            "Character is not a merchant"
        );

        bytes32 listingHash = hashListing(listing);
        if (offer.listingHash != listingHash) revert HashMismatch();

        bytes32 offerHash = hashOffer(offer);
        if (isFulfilledOrCancelled[offerHash]) revert SignatureAlreadyUsed();
        // Fulfilling an offer inherently fulfills the listing as well
        if (isFulfilledOrCancelled[listingHash]) revert SignatureAlreadyUsed();
        if (block.timestamp > offer.deadline) revert DeadlinePassed();

        bytes32 digest = _hashTypedDataV4(offerHash);
        // Supports ERC-1271 (TBA smart contract signatures) and EOAs
        bool isValid = SignatureChecker.isValidSignatureNow(
            offer.buyerTBA,
            digest,
            buyerSignature
        );
        if (!isValid) revert InvalidSignature();

        isFulfilledOrCancelled[offerHash] = true;
        isFulfilledOrCancelled[listingHash] = true;

        address sellerTBA = characterNFT.tokenBoundAccount(
            listing.sellerTokenId
        );

        // 1. Transfer Groschen
        if (offer.offeredGroschen > 0) {
            groschenToken.transferFrom(
                offer.buyerTBA,
                sellerTBA,
                offer.offeredGroschen
            );
        }

        // 2. Execute Safe Item Transfers
        for (uint256 i = 0; i < offer.items.length; i++) {
            equipmentNFT.transferFrom(
                offer.buyerTBA,
                sellerTBA,
                offer.items[i].tokenId
            );
        }

        // 3. Lazy Mint item to buyer
        _mintEquipment(offer.buyerTBA, listing);

        // 4. REP Bonuses
        if (listing.haggleRepBonus > 0) {
            _mintTrait(reputationToken, offer.buyerTBA, listing.haggleRepBonus);
            _mintTrait(reputationToken, listing.seller, listing.haggleRepBonus);
        }

        emit OfferFulfilled(
            listingHash,
            offerHash,
            offer.buyerTBA,
            listing.seller
        );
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
        if (msg.sender != listing.seller) revert NotSeller();
        bytes32 listingHash = hashListing(listing);
        isFulfilledOrCancelled[listingHash] = true;
        emit ListingCancelled(listingHash);
    }

    /**
     * @notice Invalidates an offer signature on-chain so a merchant cannot accept it later.
     * @dev Only the buyer who made the offer can cancel it.
     * @param offer The offer data to invalidate.
     */
    function cancelOffer(Offer calldata offer) external {
        if (msg.sender != offer.buyerTBA) revert NotOfferOwner();
        bytes32 offerHash = hashOffer(offer);
        isFulfilledOrCancelled[offerHash] = true;
        emit OfferCancelled(offerHash);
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
