// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/tokens/ReputationToken.sol";

contract DeployReputationToken is Script {
    function run() external returns (ReputationToken reputationToken) {
        vm.startBroadcast();
        reputationToken = new ReputationToken();
        vm.stopBroadcast();
    }
}
