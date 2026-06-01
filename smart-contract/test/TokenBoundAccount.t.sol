// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/WarriorNFT.sol";
import "../src/TokenBoundAccount.sol";
import "../src/ERC6551Registry.sol";

contract TokenBoundAccountTest is Test {
    WarriorNFT public nft;
    TokenBoundAccount public implementation;
    ERC6551Registry public registry;

    address public alice = address(0xA11CE);
    address public bob = address(0xB0B);

    function setUp() public {
        nft = new WarriorNFT();
        implementation = new TokenBoundAccount();
        registry = new ERC6551Registry();
        
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
    }

    function testTokenBoundAccountFlow() public {
        // 1. Mint Warrior #1 to Alice
        vm.prank(alice);
        uint256 tokenId = nft.mint(alice);
        assertEq(nft.ownerOf(tokenId), alice);

        // 2. Deploy TBA for Warrior #1
        address tbaAddress = registry.createAccount(
            address(implementation),
            bytes32(0), // salt
            block.chainid,
            address(nft),
            tokenId
        );

        TokenBoundAccount tba = TokenBoundAccount(payable(tbaAddress));

        // Check if token details matched
        (uint256 fetchedChainId, address fetchedContract, uint256 fetchedTokenId) = tba.token();
        assertEq(fetchedChainId, block.chainid);
        assertEq(fetchedContract, address(nft));
        assertEq(fetchedTokenId, tokenId);

        // Verify owner is Alice
        assertEq(tba.owner(), alice);

        // 3. Send 10 ETH into the TBA
        vm.deal(tbaAddress, 10 ether);
        assertEq(tbaAddress.balance, 10 ether);

        // 4. Alice executes a call to send 5 ETH to Bob
        uint256 bobBalanceBefore = bob.balance;
        vm.prank(alice);
        tba.executeCall(bob, 5 ether, "");
        
        assertEq(tbaAddress.balance, 5 ether);
        assertEq(bob.balance, bobBalanceBefore + 5 ether);

        // 5. Bob tries to execute call (Should revert)
        vm.expectRevert(TokenBoundAccount.NotAuthorized.selector);
        vm.prank(bob);
        tba.executeCall(alice, 1 ether, "");

        // 6. Alice transfers the NFT to Bob
        vm.prank(alice);
        nft.transferFrom(alice, bob, tokenId);

        // Verify TBA owner is now Bob automatically
        assertEq(tba.owner(), bob);

        // 7. Bob now executes the call to drain the rest of the ETH
        uint256 bobBalanceBefore2 = bob.balance;
        vm.prank(bob);
        tba.executeCall(bob, 5 ether, "");

        assertEq(tbaAddress.balance, 0);
        assertEq(bob.balance, bobBalanceBefore2 + 5 ether);
    }
}
