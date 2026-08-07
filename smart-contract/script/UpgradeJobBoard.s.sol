// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/JobBoard.sol";

contract UpgradeJobBoard is Script {
    function run() external {
        // The JobBoard Proxy Address provided by the user
        address proxyAddress = 0x9Ee18ed7a4816Bfcdd29f7E7685E258b842daF44;

        vm.startBroadcast();

        // 1. Deploy new implementation logic
        JobBoard newImpl = new JobBoard();

        // 2. Point the proxy to the new implementation
        JobBoard proxy = JobBoard(proxyAddress);
        proxy.upgradeToAndCall(address(newImpl), "");

        vm.stopBroadcast();
    }
}
