// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/EquipmentNFT.sol";

contract DeployEquipmentNFT is Script {
    function run() external returns (EquipmentNFT equipmentNFT) {
        vm.startBroadcast();
        equipmentNFT = new EquipmentNFT();
        vm.stopBroadcast();
    }
}
