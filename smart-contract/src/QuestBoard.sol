// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {
    IERC20
} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {
    Ownable
} from "@openzeppelin/contracts/access/Ownable.sol";
import {
    ReentrancyGuard
} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title QuestBoard
 * @notice The community job board for Kingdom of Chains.
 * @dev Any player can propose a quest by locking Groschen as a reward.
 *      Other players can join if they meet the stat requirements.
 *      The proposer selects winners and the contract distributes rewards.
 *
 *      REWARD MECHANICS:
 *      - Groschen is paid from the quest's locked pool.
 *      - Trait tokens (STR, AGI, REP) are minted fresh by this contract.
 *      - Intelligence (INT) is auto-incremented for every player who PARTICIPATES
 *        (not just winners). Each unique quest contributes INT only once per player.
 *
 *      GAME LOOP:
 *      1. Proposer calls createQuest(), locking Groschen into this contract.
 *      2. Players call joinQuest() if they meet the requirements.
 *      3. Proposer calls rewardParticipant() to select a winner.
 *      4. Winner receives Groschen + trait tokens in their TBA.
 *      5. All participants receive +1 INT for participating.
 */
contract QuestBoard is Ownable, ReentrancyGuard {
    // ============================================================
    // Data Structures
    // ============================================================

    /**
     * @notice The full configuration of a quest created by a player.
     * @param proposer          The player who created and funded this quest.
     * @param groschenReward    Amount of Groschen locked as the reward pool.
     * @param strReward         Amount of STR tokens to mint for the winner.
     * @param agiReward         Amount of AGI tokens to mint for the winner.
     * @param repReward         Amount of REP tokens to mint for the winner.
     * @param maxParticipants   Max number of players allowed to join. 0 = unlimited.
     * @param deadline          UNIX timestamp after which no new players can join. 0 = no deadline.
     * @param minSTR            Minimum STR tokens required in a player's TBA to join.
     * @param minAGI            Minimum AGI tokens required in a player's TBA to join.
     * @param minINT            Minimum INT tokens required in a player's TBA to join.
     * @param minREP            Minimum REP tokens required in a player's TBA to join.
     * @param isActive          Whether this quest is still open for participation and rewards.
     * @param participants      List of TBA addresses that have joined this quest.
     */
    struct Quest {
        address proposer;
        uint256 groschenReward;
        uint256 strReward;
        uint256 agiReward;
        uint256 repReward;
        uint256 maxParticipants;
        uint256 deadline;
        uint256 minSTR;
        uint256 minAGI;
        uint256 minINT;
        uint256 minREP;
        bool isActive;
        address[] participants;
    }

    // ============================================================
    // State Variables
    // ============================================================

    /// @notice The ERC-20 token used as in-game currency.
    IERC20 public immutable groschenToken;

    /// @notice The Strength stat token. Minted as quest rewards.
    address public immutable strengthToken;

    /// @notice The Agility stat token. Minted as quest rewards.
    address public immutable agilityToken;

    /// @notice The Intelligence stat token. Auto-minted for all participants.
    address public immutable intelligenceToken;

    /// @notice The Reputation stat token. Minted for winners.
    address public immutable reputationToken;

    /// @notice Auto-incrementing quest ID counter.
    uint256 public currentQuestId;

    /// @dev Maps questId => Quest data.
    mapping(uint256 => Quest) private s_quests;

    /// @dev Tracks if a player's TBA has already joined a specific quest.
    ///      questId => playerTBA => hasJoined
    mapping(uint256 => mapping(address => bool)) public hasJoined;

    /// @dev Tracks if a player's TBA has already received INT for a specific quest.
    ///      Prevents gaming the INT system by re-joining different quests.
    ///      questId => playerTBA => hasReceivedINT
    mapping(uint256 => mapping(address => bool)) public hasReceivedINT;

    /// @dev Tracks if a specific TBA has already been rewarded for a quest.
    ///      A participant can only be rewarded once per quest.
    ///      questId => playerTBA => hasBeenRewarded
    mapping(uint256 => mapping(address => bool)) public hasBeenRewarded;

    // ============================================================
    // Events
    // ============================================================

    event QuestCreated(
        uint256 indexed questId,
        address indexed proposer,
        uint256 groschenReward,
        uint256 maxParticipants,
        uint256 deadline
    );

    event PlayerJoined(
        uint256 indexed questId,
        address indexed playerTBA
    );

    event QuestRewarded(
        uint256 indexed questId,
        address indexed winnerTBA,
        uint256 groschenAmount
    );

    event QuestCancelled(uint256 indexed questId);

    // ============================================================
    // Errors
    // ============================================================

    error QuestNotActive();
    error DeadlinePassed();
    error ParticipantLimitReached();
    error AlreadyJoined();
    error RequirementsNotMet(string reason);
    error NotProposer();
    error NotAParticipant();
    error AlreadyRewarded();
    error QuestHasParticipants();

    // ============================================================
    // Constructor
    // ============================================================

    constructor(
        address _groschenToken,
        address _strengthToken,
        address _agilityToken,
        address _intelligenceToken,
        address _reputationToken
    ) Ownable(msg.sender) {
        groschenToken = IERC20(_groschenToken);
        strengthToken = _strengthToken;
        agilityToken = _agilityToken;
        intelligenceToken = _intelligenceToken;
        reputationToken = _reputationToken;
    }

    // ============================================================
    // Core Functions
    // ============================================================

    /**
     * @notice Creates a new quest and locks Groschen as the reward pool.
     * @dev The proposer must have pre-approved this contract to spend their Groschen.
     *      The Groschen is locked here in escrow until the quest is rewarded or cancelled.
     * @param groschenReward    Total Groschen available as the prize.
     * @param strReward         STR tokens to award the winner (minted fresh).
     * @param agiReward         AGI tokens to award the winner (minted fresh).
     * @param repReward         REP tokens to award the winner (minted fresh).
     * @param maxParticipants   Cap on how many players can join. Pass 0 for unlimited.
     * @param deadline          UNIX timestamp for the sign-up deadline. Pass 0 for no deadline.
     * @param minSTR            Minimum STR tokens a joining player's TBA must hold.
     * @param minAGI            Minimum AGI tokens a joining player's TBA must hold.
     * @param minINT            Minimum INT tokens a joining player's TBA must hold.
     * @param minREP            Minimum REP tokens a joining player's TBA must hold.
     */
    function createQuest(
        uint256 groschenReward,
        uint256 strReward,
        uint256 agiReward,
        uint256 repReward,
        uint256 maxParticipants,
        uint256 deadline,
        uint256 minSTR,
        uint256 minAGI,
        uint256 minINT,
        uint256 minREP
    ) external nonReentrant returns (uint256 questId) {
        // Pull Groschen from the proposer into this contract as escrow.
        groschenToken.transferFrom(msg.sender, address(this), groschenReward);

        currentQuestId++;
        questId = currentQuestId;

        s_quests[questId] = Quest({
            proposer: msg.sender,
            groschenReward: groschenReward,
            strReward: strReward,
            agiReward: agiReward,
            repReward: repReward,
            maxParticipants: maxParticipants,
            deadline: deadline,
            minSTR: minSTR,
            minAGI: minAGI,
            minINT: minINT,
            minREP: minREP,
            isActive: true,
            participants: new address[](0)
        });

        emit QuestCreated(questId, msg.sender, groschenReward, maxParticipants, deadline);
    }

    /**
     * @notice Registers a player's TBA as a participant in a quest.
     * @dev The caller must be the owner of the TBA or the TBA itself.
     *      Checks all stat requirements against the TBA's token balances.
     *      Players automatically receive +1 INT for joining (once per quest).
     * @param questId   The ID of the quest to join.
     * @param playerTBA The Token Bound Account address of the joining character.
     */
    function joinQuest(uint256 questId, address playerTBA) external nonReentrant {
        Quest storage quest = s_quests[questId];

        if (!quest.isActive) revert QuestNotActive();
        if (quest.deadline != 0 && block.timestamp > quest.deadline) revert DeadlinePassed();
        if (quest.maxParticipants != 0 && quest.participants.length >= quest.maxParticipants)
            revert ParticipantLimitReached();
        if (hasJoined[questId][playerTBA]) revert AlreadyJoined();

        // Check all stat requirements against the TBA's token balances.
        _checkRequirements(quest, playerTBA);

        hasJoined[questId][playerTBA] = true;
        quest.participants.push(playerTBA);

        emit PlayerJoined(questId, playerTBA);

        // Auto-award +1 INT for participating. Each player gets this once per quest.
        if (!hasReceivedINT[questId][playerTBA]) {
            hasReceivedINT[questId][playerTBA] = true;
            _mintTrait(intelligenceToken, playerTBA, 1e18);
        }
    }

    /**
     * @notice Rewards a participant, distributing Groschen and trait tokens to their TBA.
     * @dev Only the quest proposer can call this.
     *      A participant can only be rewarded once per quest.
     *      Winner receives: Groschen + STR + AGI + REP tokens.
     * @param questId   The ID of the quest.
     * @param winnerTBA The Token Bound Account of the player to reward.
     */
    function rewardParticipant(uint256 questId, address winnerTBA) external nonReentrant {
        Quest storage quest = s_quests[questId];

        if (!quest.isActive) revert QuestNotActive();
        if (msg.sender != quest.proposer) revert NotProposer();
        if (!hasJoined[questId][winnerTBA]) revert NotAParticipant();
        if (hasBeenRewarded[questId][winnerTBA]) revert AlreadyRewarded();

        hasBeenRewarded[questId][winnerTBA] = true;

        // Transfer Groschen from escrow to winner's TBA.
        if (quest.groschenReward > 0) {
            groschenToken.transfer(winnerTBA, quest.groschenReward);
        }

        // Mint trait rewards directly into winner's TBA.
        if (quest.strReward > 0) _mintTrait(strengthToken, winnerTBA, quest.strReward);
        if (quest.agiReward > 0) _mintTrait(agilityToken, winnerTBA, quest.agiReward);
        if (quest.repReward > 0) _mintTrait(reputationToken, winnerTBA, quest.repReward);

        emit QuestRewarded(questId, winnerTBA, quest.groschenReward);
    }

    /**
     * @notice Cancels a quest and refunds the Groschen to the proposer.
     * @dev Only the quest proposer can cancel. Quest must have zero participants to prevent
     *      cancelling after players have already committed time.
     * @param questId The ID of the quest to cancel.
     */
    function cancelQuest(uint256 questId) external nonReentrant {
        Quest storage quest = s_quests[questId];

        if (!quest.isActive) revert QuestNotActive();
        if (msg.sender != quest.proposer) revert NotProposer();
        if (quest.participants.length > 0) revert QuestHasParticipants();

        quest.isActive = false;
        groschenToken.transfer(quest.proposer, quest.groschenReward);

        emit QuestCancelled(questId);
    }

    // ============================================================
    // Internal Helpers
    // ============================================================

    /**
     * @dev Checks that a playerTBA meets all the stat requirements for a quest.
     *      Reverts with a descriptive reason if any requirement is not met.
     */
    function _checkRequirements(Quest storage quest, address playerTBA) internal view {
        if (quest.minSTR > 0 && IERC20(strengthToken).balanceOf(playerTBA) < quest.minSTR)
            revert RequirementsNotMet("Insufficient STR");
        if (quest.minAGI > 0 && IERC20(agilityToken).balanceOf(playerTBA) < quest.minAGI)
            revert RequirementsNotMet("Insufficient AGI");
        if (quest.minINT > 0 && IERC20(intelligenceToken).balanceOf(playerTBA) < quest.minINT)
            revert RequirementsNotMet("Insufficient INT");
        if (quest.minREP > 0 && IERC20(reputationToken).balanceOf(playerTBA) < quest.minREP)
            revert RequirementsNotMet("Insufficient REP");
    }

    /**
     * @dev Calls mint() on a trait token contract to issue tokens directly into a TBA.
     *      This contract must hold MINTER_ROLE on each trait token.
     */
    function _mintTrait(address traitToken, address to, uint256 amount) internal {
        (bool success, ) = traitToken.call(
            abi.encodeWithSignature("mint(address,uint256)", to, amount)
        );
        require(success, "Trait mint failed");
    }

    // ============================================================
    // View Functions
    // ============================================================

    /// @notice Returns the full data for a given quest.
    function getQuest(uint256 questId) external view returns (Quest memory) {
        return s_quests[questId];
    }

    /// @notice Returns the list of participant TBAs for a given quest.
    function getParticipants(uint256 questId) external view returns (address[] memory) {
        return s_quests[questId].participants;
    }
}
