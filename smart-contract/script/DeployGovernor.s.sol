// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/KingdomGovernor.sol";
import "@openzeppelin/contracts/governance/utils/IVotes.sol";
import "@openzeppelin/contracts/governance/TimelockController.sol";

contract DeployGovernor is Script {
    function run() external returns (KingdomGovernor governor) {
        // Read address from env or default to Arbitrum Sepolia ReputationToken
        address reputationToken = 0x00f6F2458D38f2d91A1E2c7d3e3EF07BB4206829;
        address timelock = 0xc8A71493d52FC11A1f83FeF6328A0825BC7CE3Fb;

        if (timelock == address(0)) {
            revert(
                "Error: TIMELOCK_ADDRESS env variable must be set! Run with: export TIMELOCK_ADDRESS=<address>"
            );
        }

        vm.startBroadcast();

        address deployer = msg.sender; // msg.sender is the initial guardian

        governor = new KingdomGovernor(
            IVotes(reputationToken),
            TimelockController(payable(timelock)),
            deployer
        );

        console2.log("KingdomGovernor deployed at:", address(governor));

        vm.stopBroadcast();
    }
}
