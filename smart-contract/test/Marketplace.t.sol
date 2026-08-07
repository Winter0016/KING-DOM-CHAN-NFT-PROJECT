// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/Marketplace.sol";
import "../src/EquipmentNFT.sol";
import "../src/KingdomTimeLock.sol";
import "../src/tokens/ReputationToken.sol";
import "../src/tokens/GroschenToken.sol";
import "../src/CharacterNFT.sol";
import "../src/ERC6551Registry.sol";
import "../src/TokenBoundAccount.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

contract MarketplaceTest is Test {
    Marketplace public marketplace;
    EquipmentNFT public equipmentNFT;
    ReputationToken public reputationToken;
    KingdomTimeLock public timelock;
    GroschenToken public groschenToken;
    CharacterNFT public characterNFT;
    ERC6551Registry public registry;
    TokenBoundAccount public tbaImplementation;

    // Test keys/addresses
    uint256 public merchantKey = 0x1111;
    uint256 public buyerKey = 0x2222;
    uint256 public operatorKey = 0x3333;

    address public merchant;
    address public buyer;
    address public operator;

    uint256 public merchantTokenId;
    uint256 public buyerTokenId;

    address public merchantTBA;
    address public buyerTBA;

    function setUp() public {
        merchant = vm.addr(merchantKey);
        buyer = vm.addr(buyerKey);
        operator = vm.addr(operatorKey);

        vm.label(merchant, "Merchant EOA");
        vm.label(buyer, "Buyer EOA");
        vm.label(operator, "Server Operator");

        // 1. Deploy CharacterNFT dependencies
        registry = new ERC6551Registry();
        tbaImplementation = new TokenBoundAccount();
        characterNFT = new CharacterNFT(
            address(registry),
            address(tbaImplementation)
        );

        // 2. Deploy other dependencies
        groschenToken = new GroschenToken();
        equipmentNFT = new EquipmentNFT();
        reputationToken = new ReputationToken();

        // 3. Deploy TimeLock (delay = 2 days)
        address[] memory proposers = new address[](1);
        proposers[0] = address(this);
        address[] memory executors = new address[](1);
        executors[0] = address(0);
        timelock = new KingdomTimeLock(
            172800,
            proposers,
            executors,
            address(this)
        );

        // 4. Deploy Marketplace Implementation & Proxy
        Marketplace marketplaceImpl = new Marketplace();
        bytes memory initData = abi.encodeWithSelector(
            Marketplace.initialize.selector,
            address(equipmentNFT),
            address(groschenToken),
            address(reputationToken),
            address(characterNFT),
            address(timelock)
        );
        ERC1967Proxy proxy = new ERC1967Proxy(
            address(marketplaceImpl),
            initData
        );
        marketplace = Marketplace(address(proxy));

        // 5. Setup Roles
        equipmentNFT.grantRole(
            equipmentNFT.MINTER_ROLE(),
            address(marketplace)
        );
        reputationToken.grantRole(
            reputationToken.MINTER_ROLE(),
            address(marketplace)
        );
        reputationToken.grantRole(
            reputationToken.BURNER_ROLE(),
            address(marketplace)
        );
        groschenToken.grantRole(groschenToken.MINTER_ROLE(), address(this));
        groschenToken.grantRole(
            groschenToken.MINTER_ROLE(),
            address(marketplace)
        );
        groschenToken.grantRole(
            groschenToken.BURNER_ROLE(),
            address(marketplace)
        );

        // 6. Set custom server operator address
        marketplace.setServerOperator(operator);

        // 7. Mint Characters to Merchant and Buyer
        vm.startPrank(merchant);
        (merchantTokenId, merchantTBA) = characterNFT.mint("Vincent Merchant");
        vm.stopPrank();

        vm.startPrank(buyer);
        (buyerTokenId, buyerTBA) = characterNFT.mint("Geralt Buyer");
        vm.stopPrank();

        // Grant MERCHANT_ROLE to the Merchant TBA
        characterNFT.grantRole(keccak256("MERCHANT_ROLE"), merchantTBA);

        // 8. Mint Groschen tokens directly into the Buyer's EOA and TBA for purchases
        groschenToken.mint(buyerTBA, 1000 ether);
        groschenToken.mint(buyer, 1000 ether);

        // Buyer approves Marketplace to spend Groschen from EOA and TBA
        vm.startPrank(buyer);
        groschenToken.approve(address(marketplace), type(uint256).max);

        // Under ERC6551, the TBA executes calls. We prank as the buyer EOA to instruct the TBA
        TokenBoundAccount(payable(buyerTBA)).executeCall(
            address(groschenToken),
            0,
            abi.encodeCall(
                groschenToken.approve,
                (address(marketplace), type(uint256).max)
            )
        );
        vm.stopPrank();
    }

    // Helper: Compute EIP-712 Domain Separator
    function getDomainSeparator() internal view returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    keccak256(
                        "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                    ),
                    keccak256(bytes("KingdomMarketplace")),
                    keccak256(bytes("1")),
                    block.chainid,
                    address(marketplace)
                )
            );
    }

    // Helper: Sign EIP-712 Listing Struct
    function signListing(
        Marketplace.Listing memory listing,
        uint256 privateKey
    ) internal view returns (bytes memory) {
        bytes32 structHash = marketplace.hashListing(listing);
        bytes32 digest = keccak256(
            abi.encodePacked("\x19\x01", getDomainSeparator(), structHash)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(privateKey, digest);
        return abi.encodePacked(r, s, v);
    }

    // Helper: Sign EIP-712 CheckoutVoucher Struct
    function signVoucher(
        Marketplace.CheckoutVoucher memory voucher,
        uint256 privateKey
    ) internal view returns (bytes memory) {
        bytes32 structHash = marketplace.hashVoucher(voucher);
        bytes32 digest = keccak256(
            abi.encodePacked("\x19\x01", getDomainSeparator(), structHash)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(privateKey, digest);
        return abi.encodePacked(r, s, v);
    }

    function testFulfillListing() public {
        Marketplace.Listing memory listing = Marketplace.Listing({
            sellerTBA: merchant, // seller EOA
            sellerTokenId: merchantTokenId,
            tokenURI: "ipfs://test-equipment-uri",
            price: 100 ether,
            amount: 5,
            haggleRepBonus: 0,
            haggleRepPenalty: 0,
            nonce: 42,
            deadline: block.timestamp + 3600
        });

        bytes memory signature = signListing(listing, merchantKey);

        // Setup the checkout voucher
        Marketplace.CheckoutVoucher memory voucher = Marketplace
            .CheckoutVoucher({
                buyer: buyerTBA,
                listingHash: marketplace.hashListing(listing),
                quantity: 1,
                minReputation: 0,
                nonce: 1,
                deadline: block.timestamp + 3600
            });

        bytes memory operatorSignature = signVoucher(voucher, operatorKey);

        // Buyer purchases 1 item directly from EOA
        vm.startPrank(buyer);
        marketplace.fulfillListingWithVoucher(
            listing,
            signature,
            voucher,
            operatorSignature,
            buyerTokenId
        );
        vm.stopPrank();

        // Verify state updates
        assertEq(
            groschenToken.balanceOf(buyer),
            900 ether,
            "Groschen should be deducted"
        );
        assertEq(
            groschenToken.balanceOf(merchant),
            100 ether,
            "Groschen should be received by merchant"
        );
        assertEq(
            equipmentNFT.balanceOf(buyerTBA),
            1,
            "Buyer TBA should own the newly lazy-minted Equipment NFT"
        );
        assertEq(
            equipmentNFT.tokenURI(1),
            "ipfs://test-equipment-uri",
            "Token URI should match"
        );
    }

    // Helper: Sign EIP-712 Offer Struct
    function signOffer(
        Marketplace.Offer memory offer,
        uint256 privateKey
    ) internal view returns (bytes memory) {
        bytes32 structHash = marketplace.hashOffer(offer);
        bytes32 digest = keccak256(
            abi.encodePacked("\x19\x01", getDomainSeparator(), structHash)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(privateKey, digest);
        return abi.encodePacked(r, s, v);
    }

    function testFulfillOffer() public {
        // Setup a listing signed by Vincent Merchant EOA (merchantKey)
        Marketplace.Listing memory listing = Marketplace.Listing({
            sellerTBA: merchant, // seller EOA
            sellerTokenId: merchantTokenId,
            tokenURI: "ipfs://haggled-item-uri",
            price: 200 ether,
            amount: 1,
            haggleRepBonus: 10e18,
            haggleRepPenalty: 5e18,
            nonce: 101,
            deadline: block.timestamp + 3600
        });

        bytes32 listingHash = marketplace.hashListing(listing);

        // Mint a trade item to the Buyer TBA first
        vm.startPrank(address(marketplace));
        uint256 tradeTokenId = equipmentNFT.mint(
            buyerTBA,
            "ipfs://trade-item-uri"
        );
        vm.stopPrank();

        assertEq(equipmentNFT.ownerOf(tradeTokenId), buyerTBA);

        // Buyer TBA sets approval for the Marketplace to move the trade item
        vm.startPrank(buyer);
        TokenBoundAccount(payable(buyerTBA)).executeCall(
            address(equipmentNFT),
            0,
            abi.encodeCall(
                equipmentNFT.setApprovalForAll,
                (address(marketplace), true)
            )
        );
        vm.stopPrank();

        // Create the Offer struct
        Marketplace.TradeItem[] memory tradeItems = new Marketplace.TradeItem[](
            1
        );
        tradeItems[0] = Marketplace.TradeItem({tokenId: tradeTokenId});

        Marketplace.Offer memory offer = Marketplace.Offer({
            buyerTBA: buyerTBA,
            listingHash: listingHash,
            quantity: 1,
            offeredGroschen: 50 ether, // Bidding 50 groschen + the trade item
            items: tradeItems,
            nonce: 999,
            deadline: block.timestamp + 3600
        });

        // Sign the Offer with the Buyer EOA's private key (buyerKey)
        bytes memory buyerSignature = signOffer(offer, buyerKey);

        // Sign the Offer with the Server Operator Key (operatorKey)
        bytes memory operatorSignature = signOffer(offer, operatorKey);

        // Merchant EOA executes fulfillOffer
        vm.startPrank(merchant);
        marketplace.fulfillOffer(
            listing,
            offer,
            buyerSignature,
            operatorSignature,
            buyerTokenId
        );
        vm.stopPrank();

        // Verify assets swapped correctly
        // Groschen transfers:
        // Initial buyer TBA groschen = 1000 ether. Offered = 50 ether. Remaining = 950 ether.
        assertEq(
            groschenToken.balanceOf(buyerTBA),
            950 ether,
            "Buyer Groschen should be deducted"
        );
        // Merchant EOA should receive the 50 ether directly
        assertEq(
            groschenToken.balanceOf(merchant),
            50 ether,
            "Merchant EOA should receive Groschen"
        );

        // Trade item transfers:
        // Traded item (tradeTokenId) should be owned by Merchant TBA
        assertEq(
            equipmentNFT.ownerOf(tradeTokenId),
            merchantTBA,
            "Merchant TBA should now own the trade item"
        );

        // Minted listed item:
        // Buyer TBA should own the new lazy-minted item (tokenId = 2, because tokenId 1 was minted in the setup/earlier)
        assertEq(
            equipmentNFT.ownerOf(2),
            buyerTBA,
            "Buyer TBA should own JIT minted item"
        );
        assertEq(equipmentNFT.tokenURI(2), "ipfs://haggled-item-uri");

        // Reputation bonus:
        // Buyer TBA should receive the 10 rep token bonus
        assertEq(
            reputationToken.balanceOf(buyerTBA),
            10e18,
            "Buyer should receive reputation bonus"
        );
    }
}
