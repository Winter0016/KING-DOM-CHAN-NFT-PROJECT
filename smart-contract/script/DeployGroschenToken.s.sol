// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/tokens/GroschenToken.sol";

contract DeployGroschenToken is Script {
    function run() external returns (GroschenToken) {
        vm.startBroadcast();
        GroschenToken token = new GroschenToken();
        vm.stopBroadcast();
        return token;
    }
}
