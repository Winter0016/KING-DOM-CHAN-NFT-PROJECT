// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/CharacterNFT.sol";
import "../src/ERC6551Registry.sol";
import "../src/TokenBoundAccount.sol";

contract CharacterNFTTest is Test {
    CharacterNFT public characterNFT;
    ERC6551Registry public registry;
    TokenBoundAccount public tbaImplementation;

    address public player = address(0x123);
    address public governor = address(0x456);

    function setUp() public {
        registry = new ERC6551Registry();
        tbaImplementation = new TokenBoundAccount();
        characterNFT = new CharacterNFT(
            address(registry),
            address(tbaImplementation)
        );

        // Give the player some ETH for gas if needed
        vm.deal(player, 10 ether);
    }

    function testMintVincentAckerman() public {
        vm.startPrank(player);

        string memory characterName = "Vincent Ackerman";

        // Mint the character
        (uint256 tokenId, address tba) = characterNFT.mint(characterName);

        // 1. Check Ownership
        assertEq(
            characterNFT.ownerOf(tokenId),
            player,
            "Player should own the Character NFT"
        );

        // 2. Check CharacterData
        (
            string memory name
        ) = characterNFT.characters(tokenId);
        assertEq(
            name,
            characterName,
            "Character name should be Vincent Ackerman"
        );
        assertTrue(
            characterNFT.hasRoleByToken(tokenId, keccak256("CITIZEN_ROLE")),
            "Should have CITIZEN_ROLE"
        );

        // 3. Check TBA is stored in mapping
        assertEq(
            characterNFT.tokenBoundAccount(tokenId),
            tba,
            "TBA should be stored in mapping"
        );

        // 4. Verify TBA smart contract is actually deployed to the blockchain
        assertTrue(tba.code.length > 0, "TBA contract should be deployed");

        vm.stopPrank();
    }
}
