// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/Marketplace.sol";
import "../src/EquipmentNFT.sol";
import "../src/tokens/ReputationToken.sol";
import "../src/tokens/GroschenToken.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

contract DeployMarketplace is Script {
    function run() external returns (Marketplace marketplaceProxy) {
        // sepolia-eth
        // address characterNFTAddress = 0xE05BA81c137E1e907987a7827F6A3ca8A8aFEeCE;
        // address groschenTokenAddress = 0x3f2d431bbEeea1F29ac1a532d44368f6bF053279;
        // address equipmentNFTAddress = 0x1F7892899237BC94d40DD37c738770F1c379aef6;
        // address reputationTokenAddress = 0x487E589BFF7e55D4aC7dA6E5f510e2F5F912EEf6;
        // address timelockAddress = 0x532b5577Da6722A6a7C7b7e24333B57a5B078dca;

        //arbitrum-eth
        address characterNFTAddress = 0x0E1942515B03DeaA8af6D8Fa791F9f70B993E4eB;
        address groschenTokenAddress = 0x82D3a892559962322B514fB576DF5f1102138307;
        address equipmentNFTAddress = 0x3f2d431bbEeea1F29ac1a532d44368f6bF053279;
        address reputationTokenAddress = 0x00f6F2458D38f2d91A1E2c7d3e3EF07BB4206829;
        address timelockAddress = 0xc8A71493d52FC11A1f83FeF6328A0825BC7CE3Fb;

        // Enforce that all pre-deployed contract addresses are provided
        require(
            characterNFTAddress != address(0),
            "Error: CHARACTER_NFT_ADDRESS not set"
        );
        require(
            groschenTokenAddress != address(0),
            "Error: GROSCHEN_TOKEN_ADDRESS not set"
        );
        require(
            equipmentNFTAddress != address(0),
            "Error: EQUIPMENT_NFT_ADDRESS not set"
        );
        require(
            reputationTokenAddress != address(0),
            "Error: REPUTATION_TOKEN_ADDRESS not set"
        );
        require(
            timelockAddress != address(0),
            "Error: TIMELOCK_ADDRESS not set"
        );

        vm.startBroadcast();

        // 1. Deploy Marketplace Implementation
        Marketplace marketplaceImpl = new Marketplace();

        // 2. Encode initialization data for Marketplace proxy
        bytes memory initData = abi.encodeWithSelector(
            Marketplace.initialize.selector,
            equipmentNFTAddress,
            groschenTokenAddress,
            reputationTokenAddress,
            characterNFTAddress,
            timelockAddress
        );

        // 3. Deploy Marketplace UUPS Proxy
        ERC1967Proxy proxy = new ERC1967Proxy(
            address(marketplaceImpl),
            initData
        );
        marketplaceProxy = Marketplace(address(proxy));

        // 4. Grant roles to Marketplace Proxy on pre-deployed contracts

        // EquipmentNFT roles
        EquipmentNFT equipmentNFT = EquipmentNFT(equipmentNFTAddress);
        equipmentNFT.grantRole(
            equipmentNFT.MINTER_ROLE(),
            address(marketplaceProxy)
        );
        equipmentNFT.grantRole(
            equipmentNFT.BURNER_ROLE(),
            address(marketplaceProxy)
        );

        // GroschenToken roles
        GroschenToken grochentoken = GroschenToken(groschenTokenAddress);
        grochentoken.grantRole(
            grochentoken.MINTER_ROLE(),
            address(marketplaceProxy)
        );
        grochentoken.grantRole(
            grochentoken.BURNER_ROLE(),
            address(marketplaceProxy)
        );

        // ReputationToken roles
        ReputationToken reputationToken = ReputationToken(
            reputationTokenAddress
        );
        reputationToken.grantRole(
            reputationToken.MINTER_ROLE(),
            address(marketplaceProxy)
        );
        reputationToken.grantRole(
            reputationToken.BURNER_ROLE(),
            address(marketplaceProxy)
        );

        vm.stopBroadcast();
    }
}
