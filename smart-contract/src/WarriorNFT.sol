// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract WarriorNFT is ERC721, Ownable {
    uint256 public currentTokenId;

    constructor() ERC721("Warrior", "WAR") Ownable(msg.sender) {}

    function mint(address to) external returns (uint256) {
        currentTokenId++;
        _mint(to, currentTokenId);
        return currentTokenId;
    }
}
