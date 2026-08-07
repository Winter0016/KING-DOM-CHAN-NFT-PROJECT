// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {
    ReentrancyGuard
} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Multicall} from "@openzeppelin/contracts/utils/Multicall.sol";
import {
    Initializable
} from "openzeppelin-contracts-upgradeable/contracts/proxy/utils/Initializable.sol";
import {
    UUPSUpgradeable
} from "openzeppelin-contracts-upgradeable/contracts/proxy/utils/UUPSUpgradeable.sol";
import {
    OwnableUpgradeable
} from "openzeppelin-contracts-upgradeable/contracts/access/OwnableUpgradeable.sol";
import {Context} from "@openzeppelin/contracts/utils/Context.sol";
import {
    ContextUpgradeable
} from "openzeppelin-contracts-upgradeable/contracts/utils/ContextUpgradeable.sol";

interface IGroschenToken is IERC20 {
    function mint(address to, uint256 amount) external;
    function burn(address from, uint256 amount) external;
}

interface IReputationToken {
    function mint(address to, uint256 amount) external;
}

/**
 * @title JobBoard
 * @notice Implements an on-chain RPG employment board with real-time salary streaming.
 * @dev Hirers lock Groschen salary rewards by burning them from their wallet and minting
 *      them into this contract as physical escrow. Employees (TBAs) pull-stream their
 *      Groschen salary from the contract's balance and receive Reputation tokens.
 *      Supports generic transaction batching via OpenZeppelin's Multicall.
 */
contract JobBoard is
    Initializable,
    UUPSUpgradeable,
    OwnableUpgradeable,
    ReentrancyGuard,
    Multicall
{
    struct Job {
        address creator;
        uint256 groschenPerSecond;
        uint256 repPerSecond;
        uint256 remainingEscrow;
        uint256 activeEmployeeCount;
        bool isActive;
    }

    IGroschenToken public groschenToken;
    IReputationToken public reputationToken;
    uint256 public currentJobId;

    mapping(uint256 => Job) private s_jobs;

    // Deprecated: employeeTBA => isEmployed (global check to prevent double employment). Kept for upgrade storage slot alignment.
    mapping(address => bool) private __deprecated_isEmployed;

    // jobId => employeeTBA => lastClaimedTime
    mapping(uint256 => mapping(address => uint256)) public lastClaimedTime;

    // jobId => employeeTBA => isEmployeeOfJob
    mapping(uint256 => mapping(address => bool)) public isEmployeeOfJob;

    // jobId => hirerAddress => isAuthorizedHirer
    mapping(uint256 => mapping(address => bool)) public isJobHirer;

    event JobCreated(
        uint256 indexed jobId,
        address indexed creator,
        uint256 groschenPerSecond,
        uint256 repPerSecond,
        uint256 initialDeposit,
        string draftId
    );
    event EscrowDeposited(uint256 indexed jobId, uint256 amount);
    event EmployeeHired(uint256 indexed jobId, address indexed employeeTBA);
    event SalaryClaimed(
        uint256 indexed jobId,
        address indexed employeeTBA,
        uint256 groschenAmount,
        uint256 repAmount,
        uint256 timeElapsed
    );
    event EmployeeRemoved(
        uint256 indexed jobId,
        address indexed employeeTBA,
        uint256 finalGroschenPay,
        uint256 finalRepPay
    );
    event JobClosed(uint256 indexed jobId, uint256 refundedEscrow);
    event HirerAdded(uint256 indexed jobId, address indexed newHirer);
    event HirerRevoked(uint256 indexed jobId, address indexed revokedHirer);

    error JobNotActive();
    error NotHirer();
    error NotEmployee();
    error AlreadyEmployed();
    error JobAlreadyFilled();
    error EmployeeNotOnJob();
    error ActiveEmployeesExist();
    error InsufficientEscrow();
    error NotCreator();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        address _groschenToken,
        address _reputationToken,
        address initialOwner
    ) public initializer {
        __Ownable_init(initialOwner);
        groschenToken = IGroschenToken(_groschenToken);
        reputationToken = IReputationToken(_reputationToken);
    }

    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyOwner {}

    function _msgSender()
        internal
        view
        override(Context, ContextUpgradeable)
        returns (address)
    {
        return super._msgSender();
    }

    function _msgData()
        internal
        view
        override(Context, ContextUpgradeable)
        returns (bytes calldata)
    {
        return super._msgData();
    }

    function _contextSuffixLength()
        internal
        view
        override(Context, ContextUpgradeable)
        returns (uint256)
    {
        return super._contextSuffixLength();
    }

    /**
     * @notice Creates a new job, burning Groschen from the creator and minting them to this contract as escrow.
     */
    function createJob(
        uint256 groschenPerSecond,
        uint256 repPerSecond,
        uint256 initialDeposit,
        string calldata draftId
    ) external nonReentrant returns (uint256 jobId) {
        if (initialDeposit > 0) {
            groschenToken.burn(msg.sender, initialDeposit);
            groschenToken.mint(address(this), initialDeposit);
        }

        currentJobId++;
        jobId = currentJobId;

        s_jobs[jobId] = Job({
            creator: msg.sender,
            groschenPerSecond: groschenPerSecond,
            repPerSecond: repPerSecond,
            remainingEscrow: initialDeposit,
            activeEmployeeCount: 0,
            isActive: true
        });

        isJobHirer[jobId][msg.sender] = true;

        emit JobCreated(
            jobId,
            msg.sender,
            groschenPerSecond,
            repPerSecond,
            initialDeposit,
            draftId
        );
    }

    /**
     * @notice Adds a new manager/hirer for the job. Only callable by the creator.
     */
    function addHirer(uint256 jobId, address newHirer) external {
        Job storage job = s_jobs[jobId];
        if (msg.sender != job.creator) revert NotCreator();
        isJobHirer[jobId][newHirer] = true;
        emit HirerAdded(jobId, newHirer);
    }

    /**
     * @notice Revokes manager/hirer privileges for the job. Only callable by the creator.
     */
    function revokeHirer(uint256 jobId, address hirerToRemove) external {
        Job storage job = s_jobs[jobId];
        if (msg.sender != job.creator) revert NotCreator();
        require(hirerToRemove != job.creator, "Cannot revoke the creator");
        isJobHirer[jobId][hirerToRemove] = false;
        emit HirerRevoked(jobId, hirerToRemove);
    }

    /**
     * @notice Hirer deposits more Groschen into the job salary pool (burns from wallet, mints to contract).
     */
    function depositEscrow(
        uint256 jobId,
        uint256 amount
    ) external nonReentrant {
        Job storage job = s_jobs[jobId];
        if (!job.isActive) revert JobNotActive();
        if (!isJobHirer[jobId][msg.sender]) revert NotHirer();

        groschenToken.burn(msg.sender, amount);
        groschenToken.mint(address(this), amount);
        job.remainingEscrow += amount;

        emit EscrowDeposited(jobId, amount);
    }

    /**
     * @notice Hires a candidate TBA for the job.
     */
    function hireEmployee(
        uint256 jobId,
        address employeeTBA
    ) external nonReentrant {
        Job storage job = s_jobs[jobId];
        if (!job.isActive) revert JobNotActive();
        if (!isJobHirer[jobId][msg.sender]) revert NotHirer();
        if (isEmployeeOfJob[jobId][employeeTBA]) revert JobAlreadyFilled();

        isEmployeeOfJob[jobId][employeeTBA] = true;
        lastClaimedTime[jobId][employeeTBA] = block.timestamp;
        job.activeEmployeeCount++;

        emit EmployeeHired(jobId, employeeTBA);
    }

    /**
     * @notice Claims streamed salary and stats since the last claim block.
     *         Reverts if the job escrow has insufficient funds.
     */
    function claimSalary(uint256 jobId) public nonReentrant {
        _claimSalary(jobId, msg.sender);
    }

    /**
     * @notice Claims streamed salary and stats for multiple jobs in a single transaction.
     */
    function claimAllSalaries(uint256[] calldata jobIds) external nonReentrant {
        for (uint256 i = 0; i < jobIds.length; i++) {
            _claimSalary(jobIds[i], msg.sender);
        }
    }

    function _claimSalary(uint256 jobId, address employee) internal {
        Job storage job = s_jobs[jobId];
        if (!job.isActive) revert JobNotActive();
        if (!isEmployeeOfJob[jobId][employee]) revert NotEmployee();

        (
            uint256 groschenPayout,
            uint256 repPayout,
            uint256 timeElapsed
        ) = _calculatePayout(jobId, employee);

        if (groschenPayout > job.remainingEscrow) revert InsufficientEscrow();

        lastClaimedTime[jobId][employee] = block.timestamp;

        if (groschenPayout > 0) {
            job.remainingEscrow -= groschenPayout;
            groschenToken.transfer(employee, groschenPayout);
        }

        if (repPayout > 0) {
            reputationToken.mint(employee, repPayout);
        }

        emit SalaryClaimed(
            jobId,
            employee,
            groschenPayout,
            repPayout,
            timeElapsed
        );
    }

    /**
     * @notice Removes the employee, settling final outstanding stream balances.
     *         Reverts if the job escrow has insufficient funds to settle the final stream.
     */
    function removeEmployee(
        uint256 jobId,
        address employee
    ) external nonReentrant {
        Job storage job = s_jobs[jobId];
        if (!job.isActive) revert JobNotActive();
        if (!isJobHirer[jobId][msg.sender]) revert NotHirer();
        if (!isEmployeeOfJob[jobId][employee]) revert EmployeeNotOnJob();

        // 1. Calculate final payout
        (uint256 groschenPayout, uint256 repPayout, ) = _calculatePayout(
            jobId,
            employee
        );

        if (groschenPayout > job.remainingEscrow) revert InsufficientEscrow();

        // 2. Clear employment status
        isEmployeeOfJob[jobId][employee] = false;
        lastClaimedTime[jobId][employee] = 0;
        job.activeEmployeeCount--;

        // 3. Payout outstanding balance
        if (groschenPayout > 0) {
            job.remainingEscrow -= groschenPayout;
            groschenToken.transfer(employee, groschenPayout);
        }
        if (repPayout > 0) {
            reputationToken.mint(employee, repPayout);
        }

        emit EmployeeRemoved(jobId, employee, groschenPayout, repPayout);
    }

    /**
     * @notice Closes the job listing and refunds any remaining escrow to the creator from the contract's balance.
     *         Requires all active employees to have been settled/removed first. Only callable by the creator.
     */
    function closeJob(uint256 jobId) external nonReentrant {
        Job storage job = s_jobs[jobId];
        if (!job.isActive) revert JobNotActive();
        if (msg.sender != job.creator) revert NotCreator();
        if (job.activeEmployeeCount > 0) revert ActiveEmployeesExist();

        uint256 refund = job.remainingEscrow;
        job.remainingEscrow = 0;
        job.isActive = false;

        if (refund > 0) {
            groschenToken.transfer(job.creator, refund);
        }

        emit JobClosed(jobId, refund);
    }

    /**
     * @notice Returns the full data for a given job.
     */
    function getJob(uint256 jobId) external view returns (Job memory) {
        return s_jobs[jobId];
    }

    /**
     * @dev Helper to calculate streaming payout.
     */
    function _calculatePayout(
        uint256 jobId,
        address employee
    )
        internal
        view
        returns (uint256 groschenPayout, uint256 repPayout, uint256 timeElapsed)
    {
        Job memory job = s_jobs[jobId];
        uint256 employeeLastClaim = lastClaimedTime[jobId][employee];
        if (employeeLastClaim == 0) {
            return (0, 0, 0);
        }

        timeElapsed = block.timestamp - employeeLastClaim;
        groschenPayout = timeElapsed * job.groschenPerSecond;
        repPayout = timeElapsed * job.repPerSecond;
    }
    function version() public view virtual returns (string memory) {
        return "2.1.2";
    }
}
