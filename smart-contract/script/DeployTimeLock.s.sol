// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/KingdomTimeLock.sol";

contract DeployTimeLock is Script {
    function run() external returns (KingdomTimeLock timelock) {
        vm.startBroadcast();

        address deployer = msg.sender;

        // 2 days delay = 172800 seconds
        uint256 minDelay = 172800; 
        
        address[] memory proposers = new address[](1);
        proposers[0] = deployer; 

        address[] memory executors = new address[](1);
        executors[0] = address(0); 

        timelock = new KingdomTimeLock(
            minDelay,
            proposers,
            executors,
            deployer
        );

        console2.log("KingdomTimeLock deployed at:", address(timelock));

        vm.stopBroadcast();
    }
}
