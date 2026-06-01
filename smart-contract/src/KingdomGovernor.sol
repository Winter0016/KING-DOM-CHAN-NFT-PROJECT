// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {
    Governor
} from "@openzeppelin/contracts/governance/Governor.sol";
import {
    GovernorCountingSimple
} from "@openzeppelin/contracts/governance/extensions/GovernorCountingSimple.sol";
import {
    GovernorSettings
} from "@openzeppelin/contracts/governance/extensions/GovernorSettings.sol";
import {
    GovernorTimelockControl
} from "@openzeppelin/contracts/governance/extensions/GovernorTimelockControl.sol";
import {
    GovernorVotes
} from "@openzeppelin/contracts/governance/extensions/GovernorVotes.sol";
import {
    GovernorVotesQuorumFraction
} from "@openzeppelin/contracts/governance/extensions/GovernorVotesQuorumFraction.sol";
import {
    IVotes
} from "@openzeppelin/contracts/governance/utils/IVotes.sol";
import {
    TimelockController
} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {
    AccessControlEnumerable
} from "@openzeppelin/contracts/access/extensions/AccessControlEnumerable.sol";

/**
 * @title KingdomGovernor
 * @notice The on-chain "Bailiff Center" — the community law enforcement contract for Kingdom of Chains.
 * @dev All community decisions flow through this contract.
 *      Uses the industry-standard OpenZeppelin Governor pattern (same as Compound and Uniswap).
 *
 *      VOTING TOKEN: ReputationToken (ERC20Votes)
 *      Your REP balance = your voting power. The more respected you are, the more say you have.
 *
 *      WHAT THE COMMUNITY CAN VOTE ON:
 *      - Grant MERCHANT_ROLE to a player on the Marketplace contract.
 *      - Revoke MERCHANT_ROLE from a scamming merchant and slash their bond.
 *      - Change game parameters (e.g., alter haggle REP penalty values).
 *
 *      HOW A VOTE WORKS:
 *      1. Any player with >= 100 REP creates a proposal by calling `propose()`.
 *      2. A 1-block voting delay starts (snapshot of REP balances is locked in).
 *      3. A 3-day (~50400 blocks) voting window opens.
 *      4. Players vote YES (For), NO (Against), or ABSTAIN.
 *      5. If YES wins AND 4% quorum of total REP supply votes, the proposal passes.
 *      6. The passed proposal is queued in KingdomTimeLock for a 2-day safety delay.
 *      7. After the delay, anyone can execute the proposal on-chain.
 *
 *      GUARDIAN VETO:
 *      A small group of trusted Guardians can veto a malicious proposal by casting veto votes.
 *      If 66% of Guardians agree to veto, the proposal is cancelled before it can execute.
 *
 * NOTE ON INHERITANCE: Solidity uses "C3 Linearization" (Right-to-Left priority).
 * We place 'GovernorTimelockControl' on the right so it overrides the base 'Governor'
 * logic for specialized Timelock behavior (like the cancellation bridge).
 */
contract KingdomGovernor is
    Governor,
    GovernorSettings,
    GovernorCountingSimple,
    GovernorVotes,
    GovernorVotesQuorumFraction,
    GovernorTimelockControl,
    AccessControlEnumerable
{
    // ============================================================
    // Roles & Veto State
    // ============================================================

    /// @notice Trusted guardian role. Guardians can collectively veto a malicious proposal.
    bytes32 public constant GUARDIAN_ROLE = keccak256("GUARDIAN_ROLE");

    /// @dev Tracks which guardian has voted to veto a given proposal.
    mapping(uint256 => mapping(address => bool)) public guardianVetoed;

    /// @dev Tracks the total number of veto votes cast against a given proposal.
    mapping(uint256 => uint256) public vetoTally;

    /// @dev The percentage of guardians required to trigger a veto (default: 66%).
    uint256 private s_vetoThresholdPercentage = 66;

    // ============================================================
    // Events
    // ============================================================

    event VetoCast(
        uint256 indexed proposalId,
        address indexed guardian,
        uint256 currentTally,
        uint256 totalNeeded
    );

    event VetoThresholdUpdated(uint256 oldThreshold, uint256 newThreshold);

    // ============================================================
    // Constructor
    // ============================================================

    constructor(
        IVotes _reputationToken,
        TimelockController _timelock,
        address _initialGuardian
    )
        Governor("KingdomGovernor")
        GovernorSettings(
            1,      // votingDelay: 1 block before voting opens (snapshot is taken here)
            50400,  // votingPeriod: ~3 days in blocks (assuming ~5s block times)
            100e18  // proposalThreshold: must hold 100 REP tokens to create a proposal
        )
        GovernorVotes(_reputationToken)
        GovernorVotesQuorumFraction(4) // 4% of total REP supply must participate for quorum
        GovernorTimelockControl(_timelock)
    {
        _grantRole(DEFAULT_ADMIN_ROLE, _initialGuardian);
        _grantRole(GUARDIAN_ROLE, _initialGuardian);
    }

    // ============================================================
    // Overrides required by Solidity
    // ============================================================

    function votingDelay()
        public
        view
        override(Governor, GovernorSettings)
        returns (uint256)
    {
        return super.votingDelay();
    }

    function votingPeriod()
        public
        view
        override(Governor, GovernorSettings)
        returns (uint256)
    {
        return super.votingPeriod();
    }

    function quorum(
        uint256 blockNumber
    )
        public
        view
        override(Governor, GovernorVotesQuorumFraction)
        returns (uint256)
    {
        return super.quorum(blockNumber);
    }

    function state(
        uint256 proposalId
    )
        public
        view
        override(Governor, GovernorTimelockControl)
        returns (ProposalState)
    {
        return super.state(proposalId);
    }

    function proposalNeedsQueuing(
        uint256 proposalId
    ) public view override(Governor, GovernorTimelockControl) returns (bool) {
        return super.proposalNeedsQueuing(proposalId);
    }

    function proposalThreshold()
        public
        view
        override(Governor, GovernorSettings)
        returns (uint256)
    {
        return super.proposalThreshold();
    }

    function _queueOperations(
        uint256 proposalId,
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        bytes32 descriptionHash
    ) internal override(Governor, GovernorTimelockControl) returns (uint48) {
        return
            super._queueOperations(
                proposalId,
                targets,
                values,
                calldatas,
                descriptionHash
            );
    }

    function _executeOperations(
        uint256 proposalId,
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        bytes32 descriptionHash
    ) internal override(Governor, GovernorTimelockControl) {
        super._executeOperations(
            proposalId,
            targets,
            values,
            calldatas,
            descriptionHash
        );
    }

    /**
     * @dev Resolves inheritance ambiguity between Governor and GovernorTimelockControl.
     * Required by the Solidity compiler to satisfy the multiple inheritance "Diamond Problem".
     *
     * EXECUTION ORDER:
     * 1. This function triggers super._cancel.
     * 2. Because of C3 Linearization, it first enters GovernorTimelockControl._cancel.
     * 3. GovernorTimelockControl then calls its own super._cancel, which runs the base Governor code.
     * 4. After the base Governor updates the state, execution returns to GovernorTimelockControl
     *    to perform the final Timelock cancellation.
     */
    function _cancel(
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        bytes32 descriptionHash
    ) internal override(Governor, GovernorTimelockControl) returns (uint256) {
        return super._cancel(targets, values, calldatas, descriptionHash);
    }

    /**
     * @dev Resolves inheritance ambiguity between Governor and GovernorTimelockControl.
     * Directs execution authority to the linked KingdomTimeLock Controller.
     */
    function _executor()
        internal
        view
        override(Governor, GovernorTimelockControl)
        returns (address)
    {
        return super._executor();
    }

    /**
     * @dev Resolves inheritance ambiguity across all parent contracts.
     * Required by Solidity to correctly expose supported interface IDs for ERC165.
     */
    function supportsInterface(
        bytes4 interfaceId
    ) public view override(Governor, AccessControlEnumerable) returns (bool) {
        return super.supportsInterface(interfaceId);
    }

    // ============================================================
    // Guardian Veto System
    // ============================================================

    /**
     * @notice Allows a Guardian to cast a veto vote against a proposal.
     * @dev If 66% of all Guardians veto, the proposal is automatically cancelled.
     *      This is a safety valve against malicious community proposals.
     */
    function castVeto(
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        bytes32 descriptionHash
    ) public onlyRole(GUARDIAN_ROLE) {
        uint256 proposalId = getProposalId(
            targets,
            values,
            calldatas,
            descriptionHash
        );

        if (guardianVetoed[proposalId][msg.sender]) {
            revert("Guardian already vetoed");
        }

        guardianVetoed[proposalId][msg.sender] = true;
        vetoTally[proposalId]++;

        uint256 totalGuardians = getRoleMemberCount(GUARDIAN_ROLE);
        emit VetoCast(
            proposalId,
            msg.sender,
            vetoTally[proposalId],
            totalGuardians
        );

        // Trigger cancellation if the veto threshold has been met.
        // Uses integer math: tally * 100 >= total * percentage
        if (
            totalGuardians > 0 &&
            (vetoTally[proposalId] * 100) >=
            (totalGuardians * s_vetoThresholdPercentage)
        ) {
            _cancel(targets, values, calldatas, descriptionHash);
        }
    }

    /**
     * @notice Updates the percentage of guardians required to veto a proposal.
     * @dev Only callable by the DAO itself (routed through the TimeLock after a vote).
     */
    function updateVetoThreshold(uint256 newThreshold) external onlyGovernance {
        if (newThreshold == 0 || newThreshold > 100)
            revert("Invalid threshold");
        uint256 oldThreshold = s_vetoThresholdPercentage;
        s_vetoThresholdPercentage = newThreshold;
        emit VetoThresholdUpdated(oldThreshold, newThreshold);
    }

    /// @notice Returns the current veto threshold percentage.
    function getVetoThreshold() external view returns (uint256) {
        return s_vetoThresholdPercentage;
    }
}
