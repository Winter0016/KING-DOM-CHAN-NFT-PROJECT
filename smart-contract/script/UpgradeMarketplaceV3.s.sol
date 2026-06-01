// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/Marketplace.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

contract UpgradeMarketplaceV3 is Script {
    function run() external {
        address proxyAddress = 0x5dfEbc82bD394ea27a24F9d33632E049fbBf5A0B;
        
        vm.startBroadcast();
        
        // 1. Deploy new implementation
        Marketplace newImpl = new Marketplace();
        
        // 2. Upgrade the proxy to the new implementation
        Marketplace proxy = Marketplace(proxyAddress);
        proxy.upgradeToAndCall(address(newImpl), "");
        
        vm.stopBroadcast();
    }
}
