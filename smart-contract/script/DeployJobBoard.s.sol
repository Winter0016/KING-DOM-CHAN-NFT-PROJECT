// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/JobBoard.sol";
import "../src/tokens/ReputationToken.sol";
import "../src/tokens/GroschenToken.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

contract DeployJobBoard is Script {
    function run() external returns (JobBoard jobBoard) {
        address groschenToken = 0x82D3a892559962322B514fB576DF5f1102138307;
        address reputationTokenAddress = 0x00f6F2458D38f2d91A1E2c7d3e3EF07BB4206829;

        vm.startBroadcast();

        // 1. Deploy Implementation
        JobBoard impl = new JobBoard();
        console2.log("JobBoard Implementation deployed at:", address(impl));

        // 2. Encode initialization parameters
        bytes memory initData = abi.encodeWithSelector(
            JobBoard.initialize.selector,
            groschenToken,
            reputationTokenAddress,
            msg.sender
        );

        // 3. Deploy ERC1967 Proxy pointing to implementation
        ERC1967Proxy proxy = new ERC1967Proxy(address(impl), initData);
        jobBoard = JobBoard(address(proxy));
        console2.log("JobBoard Proxy (active address) deployed at:", address(jobBoard));

        // Grant JobBoard Proxy MINTER_ROLE on ReputationToken
        ReputationToken repToken = ReputationToken(reputationTokenAddress);
        repToken.grantRole(repToken.MINTER_ROLE(), address(jobBoard));
        console2.log("Granted JobBoard Proxy MINTER_ROLE on ReputationToken");

        // Grant JobBoard Proxy MINTER_ROLE and BURNER_ROLE on GroschenToken
        GroschenToken groschen = GroschenToken(groschenToken);
        groschen.grantRole(groschen.MINTER_ROLE(), address(jobBoard));
        groschen.grantRole(groschen.BURNER_ROLE(), address(jobBoard));
        console2.log("Granted JobBoard Proxy MINTER_ROLE and BURNER_ROLE on GroschenToken");

        vm.stopBroadcast();
    }
}
