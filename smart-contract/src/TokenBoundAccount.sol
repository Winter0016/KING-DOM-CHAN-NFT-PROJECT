// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC1271} from "@openzeppelin/contracts/interfaces/IERC1271.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {IERC6551Account} from "./interfaces/IERC6551Account.sol";

contract TokenBoundAccount is IERC165, IERC1271, IERC6551Account {
    /**
     * @notice The current nonce of the wallet. Increments on every transaction.
     * @dev Used to prevent replay attacks when executing signed off-chain messages.
     */
    uint256 public state;
    
    error NotAuthorized();

    receive() external payable {}

    /**
     * @notice Allows the owner of the NFT to execute arbitrary transactions from this wallet.
     * @dev This is how the wallet sends ETH, buys items, or interacts with other contracts.
     */
    function executeCall(
        address to,
        uint256 value,
        bytes calldata data
    ) external payable returns (bytes memory result) {
        if (msg.sender != owner()) {
            revert NotAuthorized();
        }

        state++;

        bool success;
        (success, result) = to.call{value: value}(data);
        
        if (!success) {
            assembly {
                revert(add(result, 32), mload(result))
            }
        }
        
        emit TransactionExecuted(to, value, data);
    }

    /**
     * @notice Identifies which exact NFT owns this wallet.
     * @dev This function reads the glued-on data from the tail end of the proxy bytecode.
     */
    function token()
        public
        view
        returns (
            uint256 chainId,
            address tokenContract,
            uint256 tokenId
        )
    {
        // For EIP-6551, the parameters are appended to the deployment bytecode by the Registry.
        // We read them from the tail of the bytecode.
        bytes memory footer = new bytes(0x60);
        
        assembly {
            // copy 0x60 bytes from the end of the contract bytecode
            extcodecopy(address(), add(footer, 0x20), 0x4d, 0x60)
        }

        return abi.decode(footer, (uint256, address, uint256));
    }

    /**
     * @notice Checks the blockchain to find the current owner of the parent NFT.
     * @dev If the NFT is transferred, this function automatically returns the new owner's address.
     */
    function owner() public view returns (address) {
        (uint256 chainId, address tokenContract, uint256 tokenId) = token();
        if (chainId != block.chainid) return address(0);
        return IERC721(tokenContract).ownerOf(tokenId);
    }

    function nonce() external view returns (uint256) {
        return state;
    }

    function supportsInterface(bytes4 interfaceId) public pure returns (bool) {
        return (interfaceId == type(IERC165).interfaceId ||
            interfaceId == type(IERC6551Account).interfaceId ||
            interfaceId == type(IERC1271).interfaceId);
    }

    function isValidSignature(bytes32 hash, bytes calldata signature)
        external
        view
        returns (bytes4 magicValue)
    {
        bool isValid = SignatureChecker.isValidSignatureNow(owner(), hash, signature);
        
        if (isValid) {
            return IERC1271.isValidSignature.selector;
        }

        return 0xffffffff;
    }
}
