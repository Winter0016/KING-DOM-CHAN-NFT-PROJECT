// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/Marketplace.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

contract UpgradeMarketplaceV2 is Script {
    function run() external {
        address proxyAddress = 0xB0f804C37Dc18B9838E146F8e409A17fd7840437;

        vm.startBroadcast();

        // 1. Deploy new implementation
        Marketplace newImpl = new Marketplace();

        // 2. Upgrade the proxy to the new implementation
        Marketplace proxy = Marketplace(proxyAddress);
        proxy.upgradeToAndCall(address(newImpl), "");

        vm.stopBroadcast();
    }
}
