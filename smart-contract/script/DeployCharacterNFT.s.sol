// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/CharacterNFT.sol";
import "../src/TokenBoundAccount.sol";
import "../src/ERC6551Registry.sol";

contract DeployCharacterNFT is Script {
    function run() external returns (CharacterNFT, ERC6551Registry, TokenBoundAccount) {
        vm.startBroadcast();
        
        // 1. Deploy the Registry (Required for CharacterNFT)
        ERC6551Registry registry = new ERC6551Registry();
        
        // 2. Deploy the TBA Implementation (Required for CharacterNFT)
        TokenBoundAccount tbaImplementation = new TokenBoundAccount();
        
        // 3. Deploy CharacterNFT
        CharacterNFT characterNFT = new CharacterNFT(address(registry), address(tbaImplementation));
        
        vm.stopBroadcast();
        
        return (characterNFT, registry, tbaImplementation);
    }
}
