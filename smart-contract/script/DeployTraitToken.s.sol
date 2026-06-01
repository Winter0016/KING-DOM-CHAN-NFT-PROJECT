// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";

import {StrengthToken} from "../src/tokens/TraitToken.sol";
import {AgilityToken} from "../src/tokens/TraitToken.sol";
import {IntelligenceToken} from "../src/tokens/TraitToken.sol";

contract DeployTraitToken is Script {
    function run() external {
        vm.startBroadcast();
        StrengthToken strengthToken = new StrengthToken();
        AgilityToken agilityToken = new AgilityToken();
        IntelligenceToken intelligenceToken = new IntelligenceToken();
        vm.stopBroadcast();
        console.log("StrengthToken deployed to:", address(strengthToken));
        console.log("AgilityToken deployed to:", address(agilityToken));
        console.log(
            "IntelligenceToken deployed to:",
            address(intelligenceToken)
        );
    }
}
