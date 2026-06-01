// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/ERC6551Registry.sol";

contract DeployERC6551Registry is Script {
    function run() external returns (ERC6551Registry) {
        vm.startBroadcast();
        ERC6551Registry registry = new ERC6551Registry();
        vm.stopBroadcast();
        return registry;
    }
}
