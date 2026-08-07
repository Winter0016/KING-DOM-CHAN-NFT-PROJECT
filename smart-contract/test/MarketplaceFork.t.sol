// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/Marketplace.sol";
import "../src/TokenBoundAccount.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

interface ICharacterNFT {
    function tokenBoundAccount(uint256 tokenId) external view returns (address);
    function currentTokenId() external view returns (uint256);
    function ownerOf(uint256 tokenId) external view returns (address);
    function transferFrom(address from, address to, uint256 tokenId) external;
    function owner() external view returns (address);
    function grantRole(bytes32 role, address account) external;
    function hasRole(
        bytes32 role,
        address account
    ) external view returns (bool);
}

contract MarketplaceForkTest is Test {
    address constant MARKETPLACE = 0xB0f804C37Dc18B9838E146F8e409A17fd7840437;
    address constant GROSCHEN_TOKEN =
        0x82D3a892559962322B514fB576DF5f1102138307;
    address constant REPUTATION_TOKEN =
        0x00f6F2458D38f2d91A1E2c7d3e3EF07BB4206829;
    address constant CHARACTER_NFT = 0x0E1942515B03DeaA8af6D8Fa791F9f70B993E4eB;
    address constant TIMELOCK = 0xc8A71493d52FC11A1f83FeF6328A0825BC7CE3Fb;

    address constant BUYER_TBA = 0xc7B72F78D99D5e67C16f83AC87E3A6CB0Fe2a721;
    address constant BUYER_EOA = 0xe1F02E0453f0c89AB3f01C1224f1E75520e7b689;

    // Server operator private key (wallet: 0xe1F02E0453f0c89AB3f01C1224f1E75520e7b689)
    uint256 constant OPERATOR_PK =
        0xfff7fe8b33e5abc99efb9fca8c35863f4a409294c864285050a97664e62d841d;

    Marketplace public marketplace;
    TokenBoundAccount public buyerTBA;
    ICharacterNFT public characterNFT;
    uint256 public buyerTokenId;

    function setUp() public {
        marketplace = Marketplace(payable(MARKETPLACE));
        buyerTBA = TokenBoundAccount(payable(BUYER_TBA));
        characterNFT = ICharacterNFT(CHARACTER_NFT);

        // Find tokenId for BUYER_TBA by iterating all minted characters
        uint256 total = characterNFT.currentTokenId();
        for (uint256 i = 1; i <= total; i++) {
            if (characterNFT.tokenBoundAccount(i) == BUYER_TBA) {
                buyerTokenId = i;
                break;
            }
        }
        require(buyerTokenId != 0, "buyerTokenId not found for BUYER_TBA");
        console.log("buyerTokenId:", buyerTokenId);
        console.log("serverOperator live:", marketplace.serverOperator());
    }

    // Mirrors backend's operatorAccount.signTypedData().
    function _signVoucher(
        Marketplace.CheckoutVoucher memory voucher
    ) internal view returns (bytes memory) {
        bytes32 domainSep = keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256(bytes("KingdomMarketplace")),
                keccak256(bytes("1")),
                block.chainid,
                MARKETPLACE
            )
        );
        bytes32 digest = keccak256(
            abi.encodePacked(
                "\x19\x01",
                domainSep,
                marketplace.hashVoucher(voucher)
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(OPERATOR_PK, digest);
        return abi.encodePacked(r, s, v);
    }

    function testFulfillListingWithVoucher() public {
        // Listing — amount must be originalAmount (3), not the decremented DB value
        Marketplace.Listing memory listing = Marketplace.Listing({
            sellerTBA: 0x399D2Dac34b5F0028637c71C0A66FdEbE822dbf6,
            sellerTokenId: 2,
            tokenURI: "https://moccasin-major-pig-829.mypinata.cloud/ipfs/bafkreigcsbuontoayujqnggkmabhpzhsfikwjhcpbahykuhs5hakeuw36e",
            price: 4200000000000000000000,
            amount: 3,
            haggleRepBonus: 0,
            haggleRepPenalty: 0,
            nonce: 1780383357706,
            deadline: 115792089237316195423570985008687907853269984665640564039457584007913129639935
        });

        bytes
            memory merchantSig = hex"74b842ee77e940fd38c1ea2b981c4167705bbb71c0e3702b77224511912f22ea31b8bf759715eb818ae97b2388172f55b8d24d7ee447b292f28217095c5271e01b";

        // Ensure listing.sellerTBA has the MERCHANT_ROLE on CharacterNFT
        if (!characterNFT.hasRole(keccak256("MERCHANT_ROLE"), listing.sellerTBA)) {
            address nftOwner = characterNFT.owner();
            vm.prank(nftOwner);
            characterNFT.grantRole(keccak256("MERCHANT_ROLE"), listing.sellerTBA);
        }

        Marketplace.CheckoutVoucher memory voucher = Marketplace
            .CheckoutVoucher({
                buyer: BUYER_TBA,
                listingHash: marketplace.hashListing(listing),
                quantity: 1,
                minReputation: 300000000000000000000,
                nonce: 999888777,
                deadline: block.timestamp + 600
            });

        bytes memory operatorSig = _signVoucher(voucher);

        // Real call flow: BUYER_EOA -> TBA.executeCall -> Marketplace
        vm.startPrank(BUYER_EOA);

        address equipmentNFTAddress = address(marketplace.equipmentNFT());
        uint256 balanceBefore = IERC721(equipmentNFTAddress).balanceOf(
            BUYER_TBA
        );

        buyerTBA.executeCall(
            MARKETPLACE,
            0,
            abi.encodeCall(
                marketplace.fulfillListingWithVoucher,
                (listing, merchantSig, voucher, operatorSig, buyerTokenId)
            )
        );

        vm.stopPrank();

        uint256 balanceAfter = IERC721(equipmentNFTAddress).balanceOf(
            BUYER_TBA
        );
        assertEq(
            balanceAfter,
            balanceBefore + voucher.quantity,
            "Buyer TBA should receive the minted equipment NFT"
        );

        console.log("SUCCESS");
    }
}
