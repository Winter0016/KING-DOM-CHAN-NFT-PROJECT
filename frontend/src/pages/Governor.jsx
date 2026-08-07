import React, { useState } from 'react';
import { useAccount, useChainId, useReadContract, useReadContracts, useWriteContract, usePublicClient, useBlockNumber } from 'wagmi';
import { isAddress, encodeFunctionData, parseEther, decodeErrorResult, keccak256, toHex } from 'viem';
import { ADDRESSES } from '../constants/addresses';
import { governorABI, reputationTokenABI, characterNFTABI, kingdomTimeLockABI } from '../constants/abis';
import { useDecimal } from '../context/DecimalContext';



export default function Governor({ activeCharacter = null }) {
  const { isConnected, address } = useAccount();
  const { formatValue } = useDecimal();
  const chainId = useChainId();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const { data: currentBlock } = useBlockNumber({
    chainId: chainId === 421614 ? 11155111 : chainId,
    watch: true
  });

  const governorAddress = ADDRESSES[chainId]?.KINGDOM_GOVERNOR;
  const reputationTokenAddress = ADDRESSES[chainId]?.REPUTATION_TOKEN;

  const [mockDelegateAddress, setMockDelegateAddress] = useState('');

  // 1. Fetch Proposal Threshold
  const { data: proposalThresholdRaw } = useReadContract({
    address: governorAddress,
    abi: governorABI,
    functionName: 'proposalThreshold',
    query: {
      enabled: !!governorAddress,
    }
  });

  // 2. Fetch Quorum Numerator
  const { data: quorumNumeratorRaw } = useReadContract({
    address: governorAddress,
    abi: governorABI,
    functionName: 'quorumNumerator',
    query: {
      enabled: !!governorAddress,
    }
  });

  // 3. Fetch Quorum Denominator
  const { data: quorumDenominatorRaw } = useReadContract({
    address: governorAddress,
    abi: governorABI,
    functionName: 'quorumDenominator',
    query: {
      enabled: !!governorAddress,
    }
  });

  // 4. Fetch Total Supply (Total Voting Power) of REP
  const { data: totalSupplyRaw } = useReadContract({
    address: reputationTokenAddress,
    abi: reputationTokenABI,
    functionName: 'totalSupply',
    query: {
      enabled: !!reputationTokenAddress,
    }
  });

  // 5. Fetch Active Character's TBA Reputation Balance
  const activeTBA = activeCharacter?.tbaAddress;
  const { data: tbaReputationBalanceRaw } = useReadContract({
    address: reputationTokenAddress,
    abi: reputationTokenABI,
    functionName: 'balanceOf',
    args: activeTBA ? [activeTBA] : undefined,
    query: {
      enabled: !!reputationTokenAddress && !!activeTBA,
    }
  });

  // 6. Fetch Active Character's TBA Current Delegate
  const { data: currentDelegateRaw } = useReadContract({
    address: reputationTokenAddress,
    abi: reputationTokenABI,
    functionName: 'delegates',
    args: activeTBA ? [activeTBA] : undefined,
    query: {
      enabled: !!reputationTokenAddress && !!activeTBA,
    }
  });

  const activeDelegate = mockDelegateAddress || currentDelegateRaw || '';

  // 7. Fetch Delegatee's Checkpoints Count
  const { data: numCheckpoints, refetch: refetchNumCheckpoints } = useReadContract({
    address: reputationTokenAddress,
    abi: reputationTokenABI,
    functionName: 'numCheckpoints',
    args: activeDelegate && activeDelegate !== '0x0000000000000000000000000000000000000000' ? [activeDelegate] : undefined,
    query: {
      enabled: !!reputationTokenAddress && !!activeDelegate && activeDelegate !== '0x0000000000000000000000000000000000000000',
    }
  });

  // 8. Fetch Delegatee's Latest Checkpoint
  const { data: latestCheckpoint, refetch: refetchLatestCheckpoint } = useReadContract({
    address: reputationTokenAddress,
    abi: reputationTokenABI,
    functionName: 'checkpoints',
    args: activeDelegate && activeDelegate !== '0x0000000000000000000000000000000000000000' && numCheckpoints && numCheckpoints > 0
      ? [activeDelegate, numCheckpoints - 1]
      : undefined,
    query: {
      enabled: !!reputationTokenAddress && !!activeDelegate && activeDelegate !== '0x0000000000000000000000000000000000000000' && !!numCheckpoints && numCheckpoints > 0,
    }
  });

  // 9. Fetch Voting Delay
  const { data: votingDelayRaw } = useReadContract({
    address: governorAddress,
    abi: governorABI,
    functionName: 'votingDelay',
    query: {
      enabled: !!governorAddress,
    }
  });

  // 10. Fetch Voting Period
  const { data: votingPeriodRaw } = useReadContract({
    address: governorAddress,
    abi: governorABI,
    functionName: 'votingPeriod',
    query: {
      enabled: !!governorAddress,
    }
  });

  // 11. Fetch Timelock Address from Governor
  const { data: timelockAddressRaw } = useReadContract({
    address: governorAddress,
    abi: governorABI,
    functionName: 'timelock',
    query: {
      enabled: !!governorAddress,
    }
  });

  // 12. Fetch minDelay from Timelock
  const { data: minDelayRaw } = useReadContract({
    address: timelockAddressRaw,
    abi: kingdomTimeLockABI,
    functionName: 'getMinDelay',
    query: {
      enabled: !!timelockAddressRaw,
    }
  });

  // Formatting variables
  const totalVotingPower = totalSupplyRaw ? Number(formatValue(totalSupplyRaw)) : 0;
  const proposalThresholdVotes = proposalThresholdRaw ? Number(formatValue(proposalThresholdRaw)) : 0;
  const proposalThresholdPercent = totalVotingPower > 0
    ? ((proposalThresholdVotes / totalVotingPower) * 100).toFixed(1)
    : "1.0";

  const quorumPercent = (quorumNumeratorRaw && quorumDenominatorRaw)
    ? (Number(quorumNumeratorRaw) / Number(quorumDenominatorRaw)) * 100
    : 4;
  const quorumVotes = (totalVotingPower * quorumPercent) / 100;

  const repBalance = tbaReputationBalanceRaw ? formatValue(tbaReputationBalanceRaw) : "0";

  const lastDelegationBlock = latestCheckpoint
    ? latestCheckpoint._key ? latestCheckpoint._key.toString() : latestCheckpoint[0]?.toString() || 'None'
    : 'None (No Checkpoints)';

  const getBlockTime = () => {
    return (chainId === 421614 || chainId === 11155111) ? 12 : 2;
  };

  // Helper to convert blocks to human-readable time estimate
  const formatBlocksToTime = (blocks) => {
    if (blocks === undefined || blocks === null) return 'Loading...';
    const blocksNum = Number(blocks);
    if (blocksNum === 0) return '0 blocks (instant)';

    const blockTime = getBlockTime();
    const totalSeconds = blocksNum * blockTime;
    if (totalSeconds < 60) {
      return `${blocksNum} block${blocksNum > 1 ? 's' : ''} (~${totalSeconds}s)`;
    }
    const totalMinutes = totalSeconds / 60;
    if (totalMinutes < 60) {
      return `${blocksNum.toLocaleString()} block${blocksNum > 1 ? 's' : ''} (~${totalMinutes.toFixed(0)}m)`;
    }
    const totalHours = totalMinutes / 60;
    if (totalHours < 24) {
      return `${blocksNum.toLocaleString()} block${blocksNum > 1 ? 's' : ''} (~${totalHours.toFixed(1)}h)`;
    }
    const totalDays = totalHours / 24;
    return `${blocksNum.toLocaleString()} block${blocksNum > 1 ? 's' : ''} (~${totalDays.toFixed(1)}d)`;
  };

  const votingDelayFormatted = formatBlocksToTime(votingDelayRaw);
  const votingPeriodFormatted = formatBlocksToTime(votingPeriodRaw);

  const formatSecondsToTime = (seconds) => {
    if (seconds === undefined || seconds === null) return 'Loading...';
    const secNum = Number(seconds);
    if (secNum === 0) return '0s (instant)';
    if (secNum < 60) return `${secNum}s`;
    const min = secNum / 60;
    if (min < 60) return `~${min.toFixed(0)}m`;
    const hours = min / 60;
    if (hours < 24) return `~${hours.toFixed(1)}h`;
    const days = hours / 24;
    return `~${days.toFixed(1)}d (${secNum.toLocaleString()}s)`;
  };
  const minDelayFormatted = formatSecondsToTime(minDelayRaw);

  // Form States for Delegation (Live transaction updates currentDelegate state on success)
  const [delegateeAddress, setDelegateeAddress] = useState('');
  const [isDelegating, setIsDelegating] = useState(false);
  const [delegationStatus, setDelegationStatus] = useState(''); // success, error, etc.

  // Proposal Modal States
  const [showProposalModal, setShowProposalModal] = useState(false);
  const [proposalTitle, setProposalTitle] = useState('');
  const [proposalDescription, setProposalDescription] = useState('');
  const [proposalActionType, setProposalActionType] = useState('grantRole'); // grantRole, revokeRole, setSetting, customSpell

  // Upgrade/Downgrade Player Status params
  const [proposalTargetAddress, setProposalTargetAddress] = useState('');
  const [proposalTargetRole, setProposalTargetRole] = useState(''); // dynamically set to role hash
  const [availableRoles, setAvailableRoles] = useState([]);

  // Adjust Governance params
  const [proposalSettingName, setProposalSettingName] = useState('votingDelay'); // votingDelay, votingPeriod, proposalThreshold
  const [proposalSettingValue, setProposalSettingValue] = useState('');

  // Custom Spell params
  const [proposalCustomTarget, setProposalCustomTarget] = useState('');
  const [proposalCustomValue, setProposalCustomValue] = useState('0');
  const [proposalCustomCalldata, setProposalCustomCalldata] = useState('0x');
  const [proposalNewDelay, setProposalNewDelay] = useState('');

  // Submit Feedback status
  const [proposalSubmitStatus, setProposalSubmitStatus] = useState('');
  const [isSubmittingProposal, setIsSubmittingProposal] = useState(false);

  // Ledger and Details states
  const [dbProposals, setDbProposals] = useState([]);

  const fetchProposals = async () => {
    try {
      const res = await fetch('http://localhost:5000/api/proposals');
      if (res.ok) {
        const data = await res.json();
        setDbProposals(data);
      }
    } catch (err) {
      console.error("❌ Failed to fetch proposals from DB:", err);
    }
  };

  React.useEffect(() => {
    fetchProposals();
  }, [chainId]);

  const contractsQuery = (dbProposals || []).flatMap(p => [
    {
      address: governorAddress,
      abi: governorABI,
      functionName: 'state',
      args: [BigInt(p.proposalId)],
    },
    {
      address: governorAddress,
      abi: governorABI,
      functionName: 'proposalVotes',
      args: [BigInt(p.proposalId)],
    },
    {
      address: governorAddress,
      abi: governorABI,
      functionName: 'proposalEta',
      args: [BigInt(p.proposalId)],
    }
  ]);

  const { data: batchResults, refetch: refetchStates } = useReadContracts({
    contracts: contractsQuery,
    query: {
      enabled: (dbProposals || []).length > 0 && !!governorAddress,
      allowFailure: true
    }
  });

  const proposals = React.useMemo(() => {
    return (dbProposals || []).map((p, idx) => {
      const stateIndex = 3 * idx;
      const votesIndex = 3 * idx + 1;
      const etaIndex = 3 * idx + 2;

      let onChainState = 0;
      const stateRes = batchResults?.[stateIndex];
      if (stateRes && stateRes.status === 'success' && stateRes.result !== undefined) {
        onChainState = Number(stateRes.result);
      }

      let forVotes = 0n;
      let againstVotes = 0n;
      let abstainVotes = 0n;

      const votesRes = batchResults?.[votesIndex];
      if (votesRes && votesRes.status === 'success' && Array.isArray(votesRes.result)) {
        againstVotes = votesRes.result[0];
        forVotes = votesRes.result[1];
        abstainVotes = votesRes.result[2];
      }

      let etaVal = 0;
      const etaRes = batchResults?.[etaIndex];
      if (etaRes && etaRes.status === 'success' && etaRes.result !== undefined) {
        etaVal = Number(etaRes.result);
      }

      return {
        ...p,
        state: onChainState,
        forVotes: Number(formatValue(forVotes)),
        againstVotes: Number(formatValue(againstVotes)),
        abstainVotes: Number(formatValue(abstainVotes)),
        rawForVotes: forVotes,
        rawAgainstVotes: againstVotes,
        rawAbstainVotes: abstainVotes,
        eta: etaVal
      };
    });
  }, [dbProposals, batchResults]);
  const [selectedProposal, setSelectedProposal] = useState(null);
  const proposal = proposals.find(p => p.proposalId === selectedProposal?.proposalId) || selectedProposal;
  const exactProposalDesc = proposal?.rawDescription || ((proposal?.title && proposal?.description) ? `${proposal.title}\n\n${proposal.description}` : (proposal?.description || ''));
  const computedDescHash = proposal ? keccak256(toHex(exactProposalDesc)) : '';
  const [voteStatus, setVoteStatus] = useState('');
  const [isVoting, setIsVoting] = useState(false);
  const [voteReason, setVoteReason] = useState('');
  const [queueStatus, setQueueStatus] = useState('');
  const [isQueueing, setIsQueueing] = useState(false);
  const [executeStatus, setExecuteStatus] = useState('');
  const [isExecuting, setIsExecuting] = useState(false);

  const parseViemError = (err) => {
    if (!err) return 'Unknown error';

    // 1. Check for gas pricing errors
    const checkMsg = (str) => {
      if (!str) return false;
      const s = str.toLowerCase();
      return s.includes('json-rpc') || s.includes('rpc') || s.includes('gas') || s.includes('fee') || s.includes('underpriced');
    };

    const messages = [
      err.message,
      err.details,
      err.shortMessage,
      err.cause?.message,
      err.cause?.shortMessage,
      err.cause ? String(err.cause) : null
    ];

    if (messages.some(checkMsg)) {
      return "Gas Pricing Error: Please manually increase the 'Max Base Fee' in your wallet (e.g. MetaMask Advanced Gas settings).";
    }

    // 2. Try extracting custom revert hex
    let rawHex = null;
    if (err.walk) {
      const walked = err.walk(e => typeof e.data === 'string' || (e.data && typeof e.data.data === 'string'));
      if (walked) rawHex = typeof walked.data === 'string' ? walked.data : walked.data?.data;
    }
    if (!rawHex && typeof err.cause?.data === 'string') rawHex = err.cause.data;
    if (!rawHex && typeof err.cause?.data?.data === 'string') rawHex = err.cause.data.data;
    if (!rawHex && typeof err.data === 'string') rawHex = err.data;

    // 3. Try to decode the custom revert hex using our ABIs (Governor, Token & Timelock custom errors)
    if (typeof rawHex === 'string' && rawHex.startsWith('0x')) {
      try {
        const combinedAbi = [...governorABI, ...reputationTokenABI, ...kingdomTimeLockABI];
        const decoded = decodeErrorResult({
          abi: combinedAbi,
          data: rawHex
        });
        const errorName = decoded.errorName || 'CustomError';
        const errorArgs = decoded.args ? decoded.args.map(a => a.toString()).join(', ') : '';
        return `Reverted: ${errorName}(${errorArgs})`;
      } catch (decodeErr) {
        console.error("Failed to decode custom error:", decodeErr);
      }
    }

    // 4. Default fallbacks
    let baseReason = err.metaMessages?.[0] || err.details || (err.cause && err.cause.reason) || err.shortMessage || err.message || String(err);
    if (err.cause?.message && baseReason !== err.cause.shortMessage && baseReason !== err.cause.message) {
      baseReason = `${baseReason} (Cause: ${err.cause.shortMessage || err.cause.message})`;
    }
    return baseReason;
  };

  const formatProposalId = (idStr) => {
    if (idStr === undefined || idStr === null) return '';
    const str = String(idStr);
    if (str.length <= 12) return str;
    return `${str.slice(0, 6)}...${str.slice(-4)}`;
  };

  const translateStateEnum = (stateVal) => {
    switch (stateVal) {
      case 0: return { label: 'Pending', color: 'text-amber-600 bg-amber-50 border-amber-300' };
      case 1: return { label: 'Active', color: 'text-emerald-700 bg-emerald-50 border-emerald-300 animate-pulse' };
      case 2: return { label: 'Canceled', color: 'text-zinc-500 bg-zinc-50 border-zinc-200' };
      case 3: return { label: 'Defeated', color: 'text-rose-700 bg-rose-50 border-rose-200' };
      case 4: return { label: 'Succeeded', color: 'text-blue-700 bg-blue-50 border-blue-200' };
      case 5: return { label: 'Queued', color: 'text-cyan-700 bg-cyan-50 border-cyan-200' };
      case 6: return { label: 'Expired', color: 'text-stone-500 bg-stone-50 border-stone-200' };
      case 7: return { label: 'Executed', color: 'text-purple-700 bg-purple-50 border-purple-200' };
      default: return { label: 'Unknown', color: 'text-zinc-400 bg-zinc-50 border-zinc-100' };
    }
  };

  const getEstimatedDateTime = (targetBlock) => {
    if (!currentBlock || !targetBlock) return '';
    const curr = Number(currentBlock);
    const target = Number(targetBlock);
    if (isNaN(curr) || isNaN(target)) return '';

    const blockTime = getBlockTime();
    const diff = target - curr;
    const estimatedTimestamp = Date.now() + diff * blockTime * 1000;
    if (isNaN(estimatedTimestamp)) return '';

    const date = new Date(estimatedTimestamp);
    if (isNaN(date.getTime())) return '';

    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatBlocksToTimeSimple = (blocksNum) => {
    if (blocksNum === undefined || blocksNum === null || isNaN(blocksNum)) return '';
    const blockTime = getBlockTime();
    const totalSeconds = blocksNum * blockTime;
    if (isNaN(totalSeconds)) return '';

    if (totalSeconds < 60) {
      return `${totalSeconds.toFixed(0)}s`;
    }
    const totalMinutes = totalSeconds / 60;
    if (totalMinutes < 60) {
      return `${totalMinutes.toFixed(0)}m`;
    }
    const totalHours = totalMinutes / 60;
    if (totalHours < 24) {
      return `${totalHours.toFixed(1)}h`;
    }
    const totalDays = totalHours / 24;
    return `${totalDays.toFixed(1)}d`;
  };

  const getProposalTimeline = (proposal) => {
    if (!currentBlock || !proposal) return 'Loading blocks...';

    const curr = Number(currentBlock);
    const start = Number(proposal.voteStart);
    const end = Number(proposal.voteEnd);

    if (isNaN(curr) || isNaN(start) || isNaN(end)) {
      return 'Invalid timeline';
    }

    if (curr < start) {
      const diff = start - curr;
      const timeStr = formatBlocksToTimeSimple(diff);
      return `Starts in ~${timeStr} (${getEstimatedDateTime(start)})`;
    } else if (curr >= start && curr <= end) {
      const diff = end - curr;
      const timeStr = formatBlocksToTimeSimple(diff);
      return `Ends in ~${timeStr} (${getEstimatedDateTime(end)})`;
    } else {
      return `Ended at block ${end.toLocaleString()}`;
    }
  };

  const getProposalTitle = (description) => {
    if (!description) return 'Untitled Proposal';
    const firstLine = description.split('\n')[0].trim();
    if (firstLine && firstLine.length < 60) {
      return firstLine;
    }
    const words = description.trim().split(/\s+/);
    return words.slice(0, 6).join(' ') + (words.length > 6 ? '...' : '');
  };

  const getProposalBody = (description) => {
    if (!description) return '';
    const lines = description.split('\n');
    if (lines.length > 1 && lines[0].trim().length < 60) {
      return lines.slice(1).join('\n').trim();
    }
    return description;
  };

  const processedProposals = React.useMemo(() => {
    if (!currentBlock) return proposals;
    const curr = Number(currentBlock);

    return proposals.map(p => {
      if (p.proposalId === '1') {
        return {
          ...p,
          voteStart: curr - 10,
          voteEnd: curr + 2400, // 2400 blocks left (~3.3 hours)
        };
      }
      return p;
    });
  }, [proposals, currentBlock]);

  React.useEffect(() => {
    setMockDelegateAddress(''); // reset local override
  }, [activeTBA]);

  React.useEffect(() => {
    fetch('http://localhost:5000/api/roles')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) {
          setAvailableRoles(data);
          if (data.length > 0) {
            setProposalTargetRole(data[0].hash);
          }
        }
      })
      .catch(err => console.error("Failed to fetch roles:", err));
  }, []);



  const tbaABI = [
    {
      inputs: [
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "data", type: "bytes" }
      ],
      name: "executeCall",
      outputs: [{ name: "result", type: "bytes" }],
      stateMutability: "payable",
      type: "function"
    }
  ];

  const executeThroughTba = async (targetContract, abi, functionName, args) => {
    if (!activeTBA) throw new Error("No active character selected.");
    if (!targetContract) throw new Error("Target contract address not found.");

    const calldata = encodeFunctionData({
      abi,
      functionName,
      args
    });

    if (publicClient) {
      await publicClient.simulateContract({
        address: activeTBA,
        abi: tbaABI,
        functionName: 'executeCall',
        args: [targetContract, 0n, calldata],
        account: address
      });
    }

    const hash = await writeContractAsync({
      address: activeTBA,
      abi: tbaABI,
      functionName: 'executeCall',
      args: [targetContract, 0n, calldata]
    });

    return hash;
  };

  const handleDelegate = async (e) => {
    e.preventDefault();
    if (!isConnected || !address) {
      setDelegationStatus('Please connect your wallet.');
      return;
    }
    if (!activeTBA) {
      setDelegationStatus('Please select a character first.');
      return;
    }
    if (!delegateeAddress) {
      setDelegationStatus('Please provide a valid address.');
      return;
    }
    if (!isAddress(delegateeAddress)) {
      setDelegationStatus('Invalid Ethereum address format.');
      return;
    }

    setIsDelegating(true);
    setDelegationStatus('');

    try {
      // 1. Simulate and execute via TBA
      setDelegationStatus('Waiting for wallet confirmation...');
      const tx = await executeThroughTba(reputationTokenAddress, reputationTokenABI, 'delegate', [delegateeAddress]);

      // 4. Await transaction receipt
      setDelegationStatus('Waiting for block confirmation...');
      const receipt = await publicClient.waitForTransactionReceipt({ hash: tx });

      const delegationBlock = receipt.blockNumber.toString();

      // Refetch the on-chain checkpoint data to update UI instantly
      await refetchNumCheckpoints();
      await refetchLatestCheckpoint();

      setMockDelegateAddress(delegateeAddress);
      setDelegationStatus(`Successfully delegated! Active from Block #${delegationBlock}`);
      setDelegateeAddress('');
    } catch (err) {
      console.error("Delegation error:", err);
      setDelegationStatus(`Delegation failed: ${parseViemError(err)}`);
    } finally {
      setIsDelegating(false);
    }
  };

  const handleVote = async (support) => {
    if (!isConnected || !address) {
      setVoteStatus('Please connect your wallet.');
      return;
    }
    if (!governorAddress) {
      setVoteStatus('Governor contract address not resolved for this network.');
      return;
    }
    if (!selectedProposal) return;

    setIsVoting(true);
    const voteTypeStr = support === 1 ? 'FOR' : support === 0 ? 'AGAINST' : 'ABSTAIN';
    setVoteStatus(`Confirming vote ${voteTypeStr} in your wallet...`);

    try {
      let txHash = '';

      setVoteStatus(`Confirming vote ${voteTypeStr} in your wallet...`);
      txHash = await executeThroughTba(governorAddress, governorABI, 'castVote', [BigInt(selectedProposal.proposalId), support]);

      setVoteStatus(`Vote transaction submitted! Hash: ${txHash.slice(0, 10)}... waiting for confirmation.`);

      if (publicClient) {
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
        if (receipt.status === 'success') {
          setVoteStatus('Vote cast successfully on-chain!');
          if (refetchStates) refetchStates();
          fetchProposals();
        } else {
          throw new Error('Vote transaction failed.');
        }
      } else {
        setVoteStatus('Vote transaction submitted successfully!');
      }
    } catch (err) {
      console.error("❌ Vote Error:", err);
      setVoteStatus(`Vote failed: ${parseViemError(err)}`);
    } finally {
      setIsVoting(false);
    }
  };

  const handleQueue = async () => {
    if (!isConnected || !address) {
      setQueueStatus('Please connect your wallet.');
      return;
    }
    if (!governorAddress) {
      setQueueStatus('Governor contract address not resolved for this network.');
      return;
    }
    if (!proposal) return;

    setIsQueueing(true);
    setQueueStatus('Simulating queue transaction...');

    try {
      const targets = proposal.targets || [];
      const values = (proposal.values || []).map(v => BigInt(v));
      const calldatas = proposal.calldatas || [];
      const exactDesc = proposal.rawDescription || ((proposal.title && proposal.description) ? `${proposal.title}\n\n${proposal.description}` : (proposal.description || ''));
      const descriptionHash = keccak256(toHex(exactDesc));

      setQueueStatus('Confirming queue transaction in your wallet...');
      const txHash = await executeThroughTba(governorAddress, governorABI, 'queue', [targets, values, calldatas, descriptionHash]);

      setQueueStatus(`Queue transaction submitted! Hash: ${txHash.slice(0, 10)}... waiting for confirmation.`);

      if (publicClient) {
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
        if (receipt.status === 'success') {
          setQueueStatus('Proposal successfully queued!');
          if (refetchStates) refetchStates();
          fetchProposals();
        } else {
          throw new Error('Queue transaction failed.');
        }
      } else {
        setQueueStatus('Queue transaction submitted successfully!');
      }
    } catch (err) {
      console.error("❌ Queue Error:", err);
      setQueueStatus(`Queue failed: ${parseViemError(err)}`);
    } finally {
      setIsQueueing(false);
    }
  };

  const handleExecute = async () => {
    if (!isConnected || !address) {
      setExecuteStatus('Please connect your wallet.');
      return;
    }
    if (!governorAddress) {
      setExecuteStatus('Governor contract address not resolved for this network.');
      return;
    }
    if (!proposal) return;

    setIsExecuting(true);
    setExecuteStatus('Simulating execute transaction...');

    try {
      const targets = proposal.targets || [];
      const values = (proposal.values || []).map(v => BigInt(v));
      const calldatas = proposal.calldatas || [];
      const exactDesc = proposal.rawDescription || ((proposal.title && proposal.description) ? `${proposal.title}\n\n${proposal.description}` : (proposal.description || ''));
      const descriptionHash = keccak256(toHex(exactDesc));

      setExecuteStatus('Confirming execute transaction in your wallet...');
      const txHash = await executeThroughTba(governorAddress, governorABI, 'execute', [targets, values, calldatas, descriptionHash]);

      setExecuteStatus(`Execute transaction submitted! Hash: ${txHash.slice(0, 10)}... waiting for confirmation.`);

      if (publicClient) {
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
        if (receipt.status === 'success') {
          setExecuteStatus('Proposal successfully executed!');
          if (refetchStates) refetchStates();
          fetchProposals();
        } else {
          throw new Error('Execute transaction failed.');
        }
      } else {
        setExecuteStatus('Execute transaction submitted successfully!');
      }
    } catch (err) {
      console.error("❌ Execute Error:", err);
      setExecuteStatus(`Execute failed: ${parseViemError(err)}`);
    } finally {
      setIsExecuting(false);
    }
  };

  const handlePropose = async (e) => {
    e.preventDefault();
    if (!proposalTitle || !proposalDescription) {
      alert('Please provide a title and description.');
      return;
    }
    if (!governorAddress) {
      alert('Governor contract address not resolved for this network.');
      return;
    }

    setIsSubmittingProposal(true);
    setProposalSubmitStatus('Preparing on-chain proposal transaction...');

    try {
      let targets = [];
      let values = [];
      let calldatas = [];

      if (proposalActionType === 'grantRole') {
        if (!isAddress(proposalTargetAddress)) {
          throw new Error('Invalid player address format.');
        }
        if (!proposalTargetRole) {
          throw new Error('Please select a role.');
        }

        const characterNftAddress = ADDRESSES[chainId]?.CHARACTER_NFT;
        if (!characterNftAddress) {
          throw new Error('CharacterNFT address not found for this network.');
        }

        targets = [characterNftAddress];
        values = [0n];
        calldatas = [
          encodeFunctionData({
            abi: characterNFTABI,
            functionName: 'grantRole',
            args: [proposalTargetRole, proposalTargetAddress]
          })
        ];
      } else if (proposalActionType === 'revokeRole') {
        if (!isAddress(proposalTargetAddress)) {
          throw new Error('Invalid player address format.');
        }
        if (!proposalTargetRole) {
          throw new Error('Please select a role.');
        }

        const characterNftAddress = ADDRESSES[chainId]?.CHARACTER_NFT;
        if (!characterNftAddress) {
          throw new Error('CharacterNFT address not found for this network.');
        }

        targets = [characterNftAddress];
        values = [0n];
        calldatas = [
          encodeFunctionData({
            abi: characterNFTABI,
            functionName: 'revokeRole',
            args: [proposalTargetRole, proposalTargetAddress]
          })
        ];
      } else if (proposalActionType === 'setSetting') {
        if (!proposalSettingValue || isNaN(proposalSettingValue)) {
          throw new Error('Please enter a valid numeric value.');
        }

        targets = [governorAddress];
        values = [0n];

        let functionName = '';
        if (proposalSettingName === 'votingDelay') {
          functionName = 'setVotingDelay';
        } else if (proposalSettingName === 'votingPeriod') {
          functionName = 'setVotingPeriod';
        } else if (proposalSettingName === 'proposalThreshold') {
          functionName = 'setProposalThreshold';
        } else {
          throw new Error('Unknown governance setting.');
        }

        const valueToSend = functionName === 'setProposalThreshold'
          ? parseEther(proposalSettingValue.toString())
          : BigInt(Math.ceil(Number(proposalSettingValue) / getBlockTime()));

        calldatas = [
          encodeFunctionData({
            abi: governorABI,
            functionName,
            args: [valueToSend]
          })
        ];
      } else if (proposalActionType === 'customSpell') {
        if (!isAddress(proposalCustomTarget)) {
          throw new Error('Invalid target contract address.');
        }

        let calldataHex = proposalCustomCalldata.trim();
        if (!calldataHex.startsWith('0x')) {
          calldataHex = '0x' + calldataHex;
        }

        targets = [proposalCustomTarget];
        values = [parseEther(proposalCustomValue || '0')];
        calldatas = [calldataHex];
      } else if (proposalActionType === 'updateDelay') {
        if (!proposalNewDelay || isNaN(proposalNewDelay)) {
          throw new Error('Please enter a valid numeric delay in seconds.');
        }
        if (!timelockAddressRaw) {
          throw new Error('Timelock address not loaded yet. Please try again.');
        }

        targets = [timelockAddressRaw];
        values = [0n];
        calldatas = [
          encodeFunctionData({
            abi: kingdomTimeLockABI,
            functionName: 'updateDelay',
            args: [BigInt(proposalNewDelay)]
          })
        ];
      }

      const fullDescription = `${proposalTitle}\n\n${proposalDescription}`;

      setProposalSubmitStatus('Confirming transaction in your wallet...');
      const txHash = await executeThroughTba(governorAddress, governorABI, 'propose', [targets, values, calldatas, fullDescription]);

      setProposalSubmitStatus(`Transaction submitted! Hash: ${txHash.slice(0, 10)}... waiting for confirmation.`);

      if (publicClient) {
        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
        if (receipt.status === 'success') {
          setProposalSubmitStatus('Proposal created successfully on-chain!');
          setTimeout(() => {
            setShowProposalModal(false);
            setProposalTitle('');
            setProposalDescription('');
            setProposalSubmitStatus('');
            fetchProposals();
          }, 2000);
        } else {
          throw new Error('On-chain transaction execution failed.');
        }
      } else {
        setTimeout(() => {
          setShowProposalModal(false);
          setProposalTitle('');
          setProposalDescription('');
          setProposalSubmitStatus('');
        }, 3000);
      }
    } catch (err) {
      console.error("❌ Propose Transaction Error:", err);
      setProposalSubmitStatus('');
      alert(`❌ Failed to propose: ${parseViemError(err)}`);
    } finally {
      setIsSubmittingProposal(false);
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto w-full flex flex-col lg:flex-row-reverse gap-4 lg:gap-6 lg:h-full">
      {/* Right Column - Voter Profile & DAO Parameters */}
      <div className="w-full lg:w-1/4 bg-parchment text-wood p-4 lg:p-6 shadow-xl border-4 border-leather flex flex-col h-fit lg:h-full overflow-y-auto custom-scrollbar relative shrink-0">

        {/* Section 1: Connected Profile */}
        <div className="text-center mb-4 border-b-2 border-leather pb-3">
          <div className="w-20 h-20 bg-wood mx-auto mb-2 border-4 border-leather shadow-inner flex items-center justify-center text-4xl shrink-0">
            ⚖️
          </div>
          <h2 className="font-serif text-xl lg:text-2xl font-bold uppercase tracking-wider text-wood">
            Council Chamber
          </h2>
          <span className="text-[10px] uppercase font-bold tracking-widest text-gold bg-wood px-2 py-0.5 mt-1 inline-block border border-leather/30">
            Voter Registry
          </span>
        </div>

        {/* Section 2: DAO Global Stats */}
        <div className="mb-5 bg-wood/5 p-3 border border-leather/20 rounded shadow-sm">
          <h3 className="font-serif text-xs lg:text-sm font-bold uppercase tracking-wider text-wood border-b border-leather/30 pb-1 mb-2">
            🏛️ DAO Parameters
          </h3>
          <div className="space-y-1.5 font-sans text-sm">
            <div className="flex justify-between items-center">
              <span className="text-wood/75">Total Voting Power:</span>
              <span className="font-bold text-wood">{totalVotingPower} REP</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-wood/75">Proposal Threshold:</span>
              <span className="font-bold text-wood">{proposalThresholdPercent}% ({proposalThresholdVotes} REP)</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-wood/75">Voting Quorum:</span>
              <span className="font-bold text-wood">{quorumPercent}% ({quorumVotes} REP)</span>
            </div>
            <div className="flex justify-between items-center border-t border-leather/10 pt-1.5 mt-1.5">
              <span className="text-wood/75">Current Block:</span>
              <span className="font-bold text-wood font-mono">
                {currentBlock ? Number(currentBlock).toLocaleString() : 'Loading...'}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-wood/75">Current Time:</span>
              <span className="font-bold text-wood font-mono text-[11px]">
                {new Date().toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
            </div>
            <div className="flex justify-between items-center border-t border-leather/10 pt-1.5 mt-1.5">
              <span className="text-wood/75">Voting Delay:</span>
              <span className="font-bold text-wood">{votingDelayFormatted}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-wood/75">Voting Period:</span>
              <span className="font-bold text-wood">{votingPeriodFormatted}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-wood/75">Queue Delay (Timelock):</span>
              <span className="font-bold text-wood">{minDelayFormatted}</span>
            </div>
          </div>
        </div>

        {/* Section 3: Voter Reputation and Delegation Stats */}
        <div className="mb-5 bg-wood/5 p-3 border border-leather/20 rounded shadow-sm">
          <h3 className="font-serif text-xs lg:text-sm font-bold uppercase tracking-wider text-wood border-b border-leather/30 pb-1 mb-2">
            👤 Voter Details
          </h3>
          <div className="space-y-2 font-sans text-sm">
            {/* Active Character TBA Info */}
            <div className="border-b border-leather/10 pb-2">
              <label className="uppercase font-bold tracking-wider text-wood/50 block mb-0.5">Active User: {activeCharacter?.onChainName || 'None Selected'}</label>
              <div className="font-mono bg-wood/10 px-2 py-1 border border-leather/15  flex justify-between items-center">
                <span>
                  {isConnected && activeCharacter?.tbaAddress
                    ? `${activeCharacter.tbaAddress.substring(0, 6)}...${activeCharacter.tbaAddress.substring(38)}`
                    : "No Character Selected"
                  }
                </span>
                {isConnected && activeCharacter?.tbaAddress && (
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(activeCharacter.tbaAddress);
                      alert("TBA Address Copied!");
                    }}
                    className="text-wood hover:text-gold transition-colors cursor-pointer"
                    title="Copy TBA Address"
                  >
                    📋
                  </button>
                )}
              </div>
              <div className="flex justify-between items-center mt-1.5">
                <span className="text-wood/75">TBA Reputation Balance:</span>
                <span className="font-bold text-wood">
                  {isConnected && activeCharacter
                    ? `${repBalance} REP`
                    : "0 REP"
                  }
                </span>
              </div>
            </div>

            {/* Current Delegate Address Info */}
            <div className="border-b border-leather/10 pb-2 text-sm">
              <label className="uppercase font-bold tracking-wider text-wood/50 block mb-0.5">Current Delegate Address</label>
              <div className="font-mono bg-wood/10 px-2 py-1 border border-leather/15  flex justify-between items-center">
                <span>
                  {isConnected && activeDelegate
                    ? `${activeDelegate.substring(0, 6)}...${activeDelegate.substring(38)}`
                    : (isConnected ? "None (Self-Delegation Needed)" : "Not Connected")
                  }
                </span>
                {isConnected && activeDelegate && (
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(activeDelegate);
                      alert("Delegate Address Copied!");
                    }}
                    className="text-wood hover:text-gold transition-colors cursor-pointer"
                    title="Copy Delegate Address"
                  >
                    📋
                  </button>
                )}
              </div>
            </div>

            {/* Delegation Snapshot Block Info */}
            <div className="text-sm">
              <label className="uppercase font-bold tracking-wider text-wood/50 block mb-0.5">Delegation Snapshot Block</label>
              <div className="font-mono bg-wood/10 px-2 py-1 border border-leather/15  flex justify-between items-center">
                <span>
                  {isConnected && activeCharacter
                    ? lastDelegationBlock
                    : "Not Connected"
                  }
                </span>
              </div>
            </div>

            {/* Create Proposal Button */}
            <div className="pt-2.5 border-t border-leather/10 mt-2.5">
              <button
                type="button"
                onClick={() => setShowProposalModal(true)}
                disabled={!isConnected || !activeCharacter}
                className="w-full bg-leather hover:bg-leather/90 text-parchment py-1.5 font-serif font-bold text-xs tracking-wider uppercase border border-gold/30 shadow transition-colors cursor-pointer disabled:opacity-50"
              >
                📜 Create Proposal
              </button>
            </div>
          </div>
        </div>

        {/* Section 4: Interactive Delegation Form */}
        <div className="mt-auto bg-wood/10 p-3 border-2 border-leather/40">
          <h3 className="font-serif text-sm lg:text-sm font-bold uppercase tracking-wider text-wood mb-1">
            📜 Delegate Votes
          </h3>
          <p className="text-sm text-wood/70 leading-relaxed mb-3">
            To activate or transfer your character's voting weight, delegate Reputation tokens to your EOA or a trustee.
          </p>

          <form onSubmit={handleDelegate} className="space-y-3">
            <div>
              <input
                type="text"
                value={delegateeAddress}
                onChange={(e) => setDelegateeAddress(e.target.value)}
                placeholder="Paste EOA or TBA address..."
                className="w-full bg-parchment text-wood py-1.5 px-2 border-2 border-leather font-sans text-xs focus:outline-none focus:border-gold placeholder:text-wood/40"
                disabled={isDelegating || !isConnected}
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (activeTBA) {
                    setDelegateeAddress(activeTBA);
                  } else {
                    setDelegationStatus('Please select an active character/TBA first.');
                  }
                }}
                disabled={isDelegating || !isConnected || !activeTBA}
                className="flex-1 bg-wood/10 hover:bg-wood/20 text-wood py-1.5 font-sans font-bold text-[10px] tracking-wider uppercase border border-leather/30 transition-colors rounded-none cursor-pointer disabled:opacity-50"
              >
                Self (TBA)
              </button>
              <button
                type="submit"
                disabled={isDelegating || !isConnected}
                className="flex-1 bg-gold text-wood hover:bg-leather hover:text-parchment py-1.5 font-sans font-bold text-[10px] tracking-wider uppercase border border-leather transition-colors rounded-none shadow-md cursor-pointer disabled:opacity-50"
              >
                {isDelegating ? "Delegating..." : "Delegate"}
              </button>
            </div>
          </form>

          {delegationStatus && (
            <div className={`mt-3 text-[11px] font-sans p-2 border ${delegationStatus.includes('Successfully')
              ? 'bg-green-100 border-green-500 text-green-800'
              : 'bg-red-100 border-red-500 text-red-800'
              }`}>
              {delegationStatus}
            </div>
          )}
        </div>
      </div>

      {/* Middle Column - Council Assembly Hall / Proposal Ledger */}
      <div className="w-full lg:w-2/4 bg-parchment text-wood p-4 lg:p-6 shadow-xl border-4 border-leather flex flex-col relative h-[600px] lg:h-full min-h-0 overflow-y-auto custom-scrollbar">

        {/* Column Header */}
        <div className="border-b-2 border-leather pb-3 mb-4 flex justify-between items-center relative shrink-0">
          <div>
            <h2 className="font-serif text-xl lg:text-2xl font-bold uppercase tracking-wider text-wood">
              Assembly Ledger
            </h2>
            <p className="text-[10px] uppercase font-bold tracking-widest text-gold mt-1">
              Active Governance & Charters
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="bg-leather text-parchment font-mono text-xs px-2.5 py-1 border border-gold/30 uppercase tracking-wider">
              {proposals.length} Proposals
            </span>
            <button
              onClick={() => {
                fetchProposals();
                if (refetchStates) refetchStates();
              }}
              className="bg-leather text-parchment hover:text-gold hover:border-gold/60 p-1.5 border border-gold/30 transition-all cursor-pointer flex items-center justify-center hover:scale-105 active:scale-95 group"
              title="Reload Proposals"
            >
              <svg className="w-3.5 h-3.5 transition-transform duration-500 group-hover:rotate-180" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <path d="M23 4v6h-6" />
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
              </svg>
            </button>
          </div>
        </div>

        {/* Proposals List */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-4 custom-scrollbar">
          {processedProposals.map((proposal) => {
            const stateInfo = translateStateEnum(proposal.state);
            const totalVotes = proposal.forVotes + proposal.againstVotes + proposal.abstainVotes;
            const forPct = totalVotes > 0 ? (proposal.forVotes / totalVotes) * 100 : 0;
            const againstPct = totalVotes > 0 ? (proposal.againstVotes / totalVotes) * 100 : 0;
            const abstainPct = totalVotes > 0 ? (proposal.abstainVotes / totalVotes) * 100 : 0;

            const isSelected = selectedProposal?.proposalId === proposal.proposalId;

            return (
              <div
                key={proposal.proposalId}
                onClick={() => {
                  setSelectedProposal(proposal);
                  setVoteStatus('');
                  setVoteReason('');
                }}
                className={`p-4 border-2 shadow transition-all cursor-pointer relative ${isSelected
                  ? 'border-gold bg-wood/5 translate-x-1'
                  : 'border-leather/30 hover:border-leather bg-wood/0 hover:bg-wood/5'
                  }`}
              >
                {/* Title & Badge */}
                <div className="flex justify-between items-start gap-4 mb-2">
                  <h3 className="font-serif font-bold text-base lg:text-lg text-wood hover:text-gold transition-colors leading-snug">
                    #{formatProposalId(proposal.proposalId)}: {getProposalTitle(proposal.description)}
                  </h3>
                  <span className={`text-[11px] uppercase font-bold tracking-widest px-2 py-0.5 border ${stateInfo.color} shrink-0`}>
                    {stateInfo.label}
                  </span>
                </div>

                {/* Brief description snippet */}
                <p className="font-sans text-sm text-wood/70 line-clamp-2 leading-relaxed mb-3">
                  {getProposalBody(proposal.description)}
                </p>

                {/* Vote Segmented Tally Bar */}
                <div className="space-y-1 mb-3">
                  <div className="flex justify-between font-mono text-xs text-wood/65">
                    <span>Votes Tally: {totalVotes} REP</span>
                    <span>For: {forPct.toFixed(0)}% | Against: {againstPct.toFixed(0)}%</span>
                  </div>
                  <div className="w-full h-2 bg-wood/10 rounded flex overflow-hidden border border-leather/10 shadow-inner">
                    {totalVotes > 0 ? (
                      <>
                        {forPct > 0 && (
                          <div style={{ width: `${forPct}%` }} className="h-full bg-emerald-600/80 transition-all duration-500" title={`For: ${formatValue(proposal.rawForVotes)} REP`}></div>
                        )}
                        {againstPct > 0 && (
                          <div style={{ width: `${againstPct}%` }} className="h-full bg-rose-600/80 transition-all duration-500" title={`Against: ${formatValue(proposal.rawAgainstVotes)} REP`}></div>
                        )}
                        {abstainPct > 0 && (
                          <div style={{ width: `${abstainPct}%` }} className="h-full bg-zinc-400/80 transition-all duration-500" title={`Abstain: ${formatValue(proposal.rawAbstainVotes)} REP`}></div>
                        )}
                      </>
                    ) : (
                      <div className="w-full h-full bg-wood/15"></div>
                    )}
                  </div>
                </div>

                {/* Proposal Footer (Proposer & Deadline) */}
                <div className="flex flex-col gap-1 text-xs text-wood/65 font-serif border-t border-leather/10 pt-2 mt-1 shrink-0">
                  <div className="flex justify-between items-center">
                    <span>Proposed by: {proposal.proposer.substring(0, 6)}...{proposal.proposer.substring(38)}</span>
                    <span>End Block: <span className="font-mono font-bold text-wood">{proposal.voteEnd.toLocaleString()}</span></span>
                  </div>
                  <div className="flex justify-between items-center text-xs text-leather font-semibold">
                    <span>Timeline:</span>
                    <span>{getProposalTimeline(proposal)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Left Column - Empty or Active Proposal Inspection */}
      <div className="w-full lg:w-1/4 bg-[#1a1814] text-parchment p-5 shadow-xl border-4 border-leather flex flex-col h-fit lg:h-full min-h-[300px] relative shrink-0 overflow-y-auto custom-scrollbar">

        {!selectedProposal ? (
          <div className="flex-1 flex flex-col justify-center items-center text-center opacity-40 py-8">
            <div className="text-4xl mb-3">🛡️</div>
            <h3 className="font-serif text-sm font-bold uppercase tracking-wider mb-1 text-gold">Charter Details</h3>
            <p className="font-serif italic text-[11px] leading-relaxed text-parchment/70 max-w-[200px]">
              No proposal selected. Reviewing the details of a proposal will expose on-chain operations here.
            </p>
          </div>
        ) : (
          <div className="flex flex-col h-full space-y-4 text-xs">
            {/* Header with Close */}
            <div className="border-b border-leather/40 pb-2 flex justify-between items-center shrink-0">
              <div className="flex items-center gap-1">
                <h3 className="font-serif text-base font-bold uppercase tracking-wider text-gold">
                  🛡️ Proposal #{formatProposalId(proposal.proposalId)}
                </h3>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(proposal.proposalId);
                    alert("Proposal ID copied!");
                  }}
                  className="text-gold/60 hover:text-gold transition-colors cursor-pointer text-xs ml-1"
                  title="Copy Full Proposal ID"
                >
                  📋
                </button>
              </div>
              <button
                onClick={() => setSelectedProposal(null)}
                className="text-parchment/60 hover:text-gold transition-colors font-sans text-xs cursor-pointer border border-leather/30 px-1 bg-wood/20"
              >
                ✕ Close
              </button>
            </div>

            {/* Title & Badge */}
            <div className="shrink-0">
              <h2 className="font-serif font-bold text-base text-parchment mb-2 leading-tight">
                {proposal.title || getProposalTitle(proposal.description)}
              </h2>
              {(() => {
                const s = translateStateEnum(proposal.state);
                return (
                  <span className={`text-[11px] uppercase font-bold tracking-widest px-2 py-0.5 border ${s.color} inline-block`}>
                    {s.label}
                  </span>
                );
              })()}
            </div>

            {/* Details List */}
            <div className="space-y-3 font-serif text-xs text-parchment/80 border-b border-leather/30 pb-3 shrink-0">
              <div>
                <span className="text-gold/50 block uppercase text-[10px] tracking-wider mb-0.5">Proposer Address</span>
                <div className="font-mono bg-wood/20 p-1.5 border border-leather/30 flex justify-between items-center text-xs truncate">
                  <span>{proposal.proposer}</span>
                </div>
              </div>

              <div>
                <span className="text-gold/50 block uppercase text-[10px] tracking-wider mb-0.5">Voting Schedule</span>
                <div className="bg-wood/20 p-2 border border-leather/30 space-y-1 font-sans text-xs text-parchment/90">
                  <div className="flex justify-between">
                    <span>Start Block:</span>
                    <span>{proposal.voteStart ? proposal.voteStart.toLocaleString() : 'Loading...'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>End Block:</span>
                    <span>{proposal.voteEnd ? proposal.voteEnd.toLocaleString() : 'Loading...'}</span>
                  </div>
                  <div className="flex justify-between border-t border-leather/10 pt-1 mt-1">
                    <span>Timeline:</span>
                    <span className="font-bold text-amber-400">{getProposalTimeline(proposal)}</span>
                  </div>
                </div>
              </div>

              <div>
                <span className="text-gold/50 block uppercase text-[10px] tracking-wider mb-0.5">Execution Details</span>
                <div className="bg-wood/20 p-2 border border-leather/30 space-y-1 font-sans text-xs text-parchment/90">
                  <div className="flex justify-between items-center">
                    <span>Target contract:</span>
                    <div className="flex items-center gap-1 font-mono text-gold text-xs">
                      <span>
                        {proposal.targets && proposal.targets.length > 0
                          ? `${proposal.targets[0].substring(0, 10)}...`
                          : 'None'}
                      </span>
                      {proposal.targets && proposal.targets.length > 0 && (
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(proposal.targets[0]);
                            alert("Target contract address copied!");
                          }}
                          className="text-gold/60 hover:text-gold transition-colors cursor-pointer text-[10px]"
                          title="Copy Target Address"
                        >
                          📋
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-between">
                    <span>ETH Value:</span>
                    <span>
                      {proposal.values && proposal.values.length > 0
                        ? `${proposal.values[0]} WEI`
                        : '0 WEI'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span>Calldata Payload:</span>
                    <div className="flex items-center gap-1 font-mono text-xs text-parchment/60">
                      <span>
                        {proposal.calldatas && proposal.calldatas.length > 0
                          ? `${proposal.calldatas[0].substring(0, 14)}...`
                          : '0x'}
                      </span>
                      {proposal.calldatas && proposal.calldatas.length > 0 && (
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(proposal.calldatas[0]);
                            alert("Calldata payload copied!");
                          }}
                          className="text-parchment/40 hover:text-parchment transition-colors cursor-pointer text-[10px]"
                          title="Copy Full Calldata Hex"
                        >
                          📋
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Full description */}
            <div className="font-serif text-sm leading-relaxed text-parchment/90 max-h-[160px] overflow-y-auto custom-scrollbar border-b border-leather/30 pb-3 shrink-0">
              <span className="text-gold/50 block uppercase text-[10px] tracking-wider mb-1">Proposal description</span>
              <p className="whitespace-pre-line italic text-parchment/75 bg-wood/5 p-2 border border-leather/10">
                {proposal.description || getProposalBody(proposal.description)}
              </p>
              <div className="mt-2 p-1.5 bg-wood/10 border border-gold/30 text-[9px] font-mono break-all text-gold/80">
                <span className="text-gold/50 uppercase block mb-0.5 font-sans tracking-wider">Frontend Passing to Queue:</span>
                <div><span className="text-gold/50">Targets:</span> {JSON.stringify(proposal.targets)}</div>
                <div><span className="text-gold/50">Values:</span> {JSON.stringify(proposal.values)}</div>
                <div><span className="text-gold/50">Calldatas:</span> {JSON.stringify(proposal.calldatas)}</div>
                <div><span className="text-gold/50">DescHash:</span> {computedDescHash}</div>
              </div>
            </div>

            {/* Voting Details & Form */}
            <div className="space-y-3 pt-1">
              <span className="text-gold block uppercase text-md uppercase tracking-wider">Council Tallies</span>
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center bg-wood/10 p-2 border border-leather/10 rounded">
                  <span className="text-emerald-500 font-serif">For:</span>
                  <span className="font-bold text-sm">{formatValue(proposal.rawForVotes)}</span>
                </div>
                <div className="flex justify-between items-center bg-wood/10 p-2 border border-leather/10 rounded mt-1">
                  <span className="text-red-500 font-serif">Against:</span>
                  <span className="font-bold text-sm">{formatValue(proposal.rawAgainstVotes)}</span>
                </div>
                <div className="flex justify-between items-center bg-wood/10 p-2 border border-leather/10 rounded mt-1">
                  <span className="text-gray-400 font-serif">Abstain:</span>
                  <span className="font-bold text-sm">{formatValue(proposal.rawAbstainVotes)}</span>
                </div>
              </div>

              {/* Voting Action Form (Only if active, which is state === 1) */}
              {proposal.state === 1 ? (
                <div className="bg-wood/20 border border-leather/30 p-2.5 space-y-3 mt-1.5">
                  <h4 className="font-sans text-md text-gold uppercase tracking-wide border-b border-leather/20 pb-1 font-bold">
                    🗳️ Cast Council Vote
                  </h4>

                  {voteStatus && (
                    <div className={`p-1.5 border text-center font-sans text-[10px] break-all ${voteStatus.includes('successfully')
                      ? 'bg-emerald-950/30 border-emerald-800/40 text-emerald-400'
                      : 'bg-wood/10 border-leather/20 text-parchment/80'
                      }`}>
                      {voteStatus}
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5 pt-0.5">
                    <div className="flex gap-1.5">
                      <button
                        onClick={() => handleVote(1)}
                        disabled={isVoting || !isConnected}
                        className="flex-1 bg-emerald-800/20 hover:bg-emerald-800/45 text-emerald-400 border border-emerald-600/30 py-1.5 font-serif font-bold uppercase tracking-wider text-[10px] transition-all cursor-pointer disabled:opacity-50"
                      >
                        For
                      </button>
                      <button
                        onClick={() => handleVote(0)}
                        disabled={isVoting || !isConnected}
                        className="flex-1 bg-rose-800/20 hover:bg-rose-800/45 text-rose-400 border border-rose-600/30 py-1.5 font-serif font-bold uppercase tracking-wider text-[10px] transition-all cursor-pointer disabled:opacity-50"
                      >
                        Against
                      </button>
                    </div>
                    <button
                      onClick={() => handleVote(2)}
                      disabled={isVoting || !isConnected}
                      className="w-full bg-zinc-800/30 hover:bg-zinc-800/50 text-zinc-400 border border-zinc-700/30 py-1.5 font-serif font-bold uppercase tracking-wider text-[10px] transition-all cursor-pointer disabled:opacity-50"
                    >
                      Abstain
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 mt-1.5">
                  <div className="bg-wood/10 border border-leather/25 p-2.5 text-center font-serif text-[11px] text-parchment/65 italic leading-relaxed">
                    🛡️ Voting has ended or is not active. This charter is closed to further council debate.
                  </div>

                  {/* Queue Action (Only if Succeeded, state === 4) */}
                  {proposal.state === 4 && (
                    <div className="bg-wood/20 border border-leather/30 p-2.5 space-y-3">
                      <h4 className="font-serif text-[10px] text-gold uppercase tracking-wide border-b border-leather/20 pb-1 font-bold">
                        ⏳ Queue in Timelock
                      </h4>
                      <p className="text-[10px] text-parchment/70 leading-relaxed font-sans">
                        This proposal succeeded! It must be queued in the Timelock controller to trigger the safety delay before execution.
                      </p>
                      {queueStatus && (
                        <div className={`p-1.5 border text-center font-sans text-[10px] break-all ${queueStatus.includes('successfully')
                          ? 'bg-emerald-950/30 border-emerald-800/40 text-emerald-400'
                          : 'bg-wood/10 border-leather/20 text-parchment/80'
                          }`}>
                          {queueStatus}
                        </div>
                      )}
                      <button
                        onClick={handleQueue}
                        disabled={isQueueing || !isConnected}
                        className="w-full bg-gold/20 hover:bg-gold/45 text-gold border border-gold/40 py-1.5 font-serif font-bold uppercase tracking-wider text-[10px] transition-all cursor-pointer disabled:opacity-50"
                      >
                        {isQueueing ? 'Queueing Proposal...' : 'Queue Proposal'}
                      </button>
                    </div>
                  )}

                  {/* Execute Action (Only if Queued, state === 5) */}
                  {proposal.state === 5 && (() => {
                    const timeRemaining = proposal.eta - Math.floor(Date.now() / 1000);
                    const isDelayActive = timeRemaining > 0;
                    return (
                      <div className="bg-wood/20 border border-leather/30 p-2.5 space-y-3">
                        <h4 className="font-serif text-[10px] text-gold uppercase tracking-wide border-b border-leather/20 pb-1 font-bold">
                          ⚡ Execute Proposal
                        </h4>
                        <div className="text-[10px] space-y-1">
                          <p className="text-parchment/70 leading-relaxed font-sans">
                            This proposal is queued! If the Timelock execution delay has elapsed, anyone can trigger its final execution on-chain.
                          </p>
                          <div className="font-mono text-[9px] mt-1">
                            {isDelayActive ? (
                              <span className="text-amber-500 font-bold">⏳ Timelock active (Executable in: {formatSecondsToTime(timeRemaining)})</span>
                            ) : (
                              <span className="text-emerald-400 font-bold">✅ Timelock delay expired (Ready to Execute)</span>
                            )}
                          </div>
                        </div>
                        {executeStatus && (
                          <div className={`p-1.5 border text-center font-sans text-[10px] break-all ${executeStatus.includes('successfully')
                            ? 'bg-emerald-950/30 border-emerald-800/40 text-emerald-400'
                            : 'bg-wood/10 border-leather/20 text-parchment/80'
                            }`}>
                            {executeStatus}
                          </div>
                        )}
                        <button
                          onClick={handleExecute}
                          disabled={isExecuting || !isConnected || isDelayActive}
                          className="w-full bg-emerald-800/20 hover:bg-emerald-800/45 text-emerald-400 border border-emerald-600/30 py-1.5 font-serif font-bold uppercase tracking-wider text-[10px] transition-all cursor-pointer disabled:opacity-50"
                        >
                          {isExecuting ? 'Executing Proposal...' : 'Execute Proposal'}
                        </button>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

          </div>
        )}
      </div>

      {/* Proposal Modal Overlay */}
      {showProposalModal && (
        <div className="fixed inset-0 bg-[#0c0a08]/90 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-parchment text-wood p-5 w-full max-w-lg border-4 border-double border-leather rounded shadow-2xl font-serif relative max-h-[90vh] overflow-y-auto custom-scrollbar">

            {/* Corner decorations */}
            <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-gold"></div>
            <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-gold"></div>
            <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-gold"></div>
            <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-gold"></div>

            {/* Modal Title */}
            <div className="text-center font-bold text-xl lg:text-2xl tracking-widest text-leather uppercase border-b-2 border-leather pb-1.5 mb-4">
              📜 Draft Proposal
            </div>

            {/* Form */}
            <form onSubmit={handlePropose} className="space-y-4 text-xs lg:text-sm">

              {/* Proposal Header Details */}
              <div>
                <label className="block text-[10px] uppercase font-bold tracking-wider text-wood/60 mb-1">Proposal Title</label>
                <input
                  type="text"
                  value={proposalTitle}
                  onChange={(e) => setProposalTitle(e.target.value)}
                  placeholder="e.g. Expand Merchant Guild Privileges..."
                  className="w-full bg-wood/5 border border-leather/30 px-3 py-2 text-wood focus:outline-none focus:border-gold font-sans placeholder:text-wood/40 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] uppercase font-bold tracking-wider text-wood/60 mb-1">Proposal Description</label>
                <textarea
                  rows="3"
                  value={proposalDescription}
                  onChange={(e) => setProposalDescription(e.target.value)}
                  placeholder="Provide background context and reasoning for this proposal..."
                  className="w-full bg-wood/5 border border-leather/30 px-3 py-2 text-wood focus:outline-none focus:border-gold font-sans placeholder:text-wood/40 text-xs"
                  required
                />
              </div>

              {/* Action Selector */}
              <div>
                <label className="block text-[10px] uppercase font-bold tracking-wider text-wood/60 mb-1">Target Action type</label>
                <select
                  value={proposalActionType}
                  onChange={(e) => setProposalActionType(e.target.value)}
                  className="w-full bg-wood/5 border border-leather/30 px-3 py-2 text-wood focus:outline-none focus:border-gold font-sans text-xs"
                >
                  <option value="grantRole">Upgrade Player Status (Grant Role)</option>
                  <option value="revokeRole">Downgrade Player Status (Revoke Role)</option>
                  <option value="setSetting">Adjust Governance Settings (Voting parameters)</option>
                  <option value="updateDelay">Update Min Delay (Timelock parameter)</option>
                  <option value="customSpell">Cast Custom Spell (Generic contract call)</option>
                </select>
              </div>

              {/* Dynamic form inputs based on action selected */}
              {proposalActionType === 'grantRole' && (
                <div className="bg-wood/5 border border-leather/10 p-3 rounded space-y-3">
                  <h4 className="font-bold text-[10px] text-leather uppercase tracking-wide">Grant Role Configuration</h4>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wide text-wood/50 mb-0.5">Player Address (TBA or EOA)</label>
                    <input
                      type="text"
                      value={proposalTargetAddress}
                      onChange={(e) => setProposalTargetAddress(e.target.value)}
                      placeholder="0x..."
                      className="w-full bg-wood/10 border border-leather/25 px-2 py-1.5 font-mono focus:outline-none focus:border-gold text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wide text-wood/50 mb-0.5">Role Type</label>
                    <select
                      value={proposalTargetRole}
                      onChange={(e) => setProposalTargetRole(e.target.value)}
                      className="w-full bg-wood/10 border border-leather/25 px-2 py-1.5 focus:outline-none focus:border-gold text-xs font-sans"
                    >
                      {availableRoles.length > 0 ? (
                        availableRoles.map(role => (
                          <option key={role.hash} value={role.hash}>{role.name}</option>
                        ))
                      ) : (
                        <>
                          <option value="0x2ef6a927a7c88b0a9bd654bfe6a4f72f098f72f3c">Nobles (Guardian status)</option>
                          <option value="0x4e6b940fd38f04962e96e3f162add428e7eb5daa">Merchants (Tax-free shop discount)</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>
              )}

              {proposalActionType === 'revokeRole' && (
                <div className="bg-wood/5 border border-leather/10 p-3 rounded space-y-3">
                  <h4 className="font-bold text-[10px] text-leather uppercase tracking-wide">Revoke Role Configuration</h4>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wide text-wood/50 mb-0.5">Player Address (TBA or EOA)</label>
                    <input
                      type="text"
                      value={proposalTargetAddress}
                      onChange={(e) => setProposalTargetAddress(e.target.value)}
                      placeholder="0x..."
                      className="w-full bg-wood/10 border border-leather/25 px-2 py-1.5 font-mono focus:outline-none focus:border-gold text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wide text-wood/50 mb-0.5">Role Type</label>
                    <select
                      value={proposalTargetRole}
                      onChange={(e) => setProposalTargetRole(e.target.value)}
                      className="w-full bg-wood/10 border border-leather/25 px-2 py-1.5 focus:outline-none focus:border-gold text-xs font-sans"
                    >
                      {availableRoles.length > 0 ? (
                        availableRoles.map(role => (
                          <option key={role.hash} value={role.hash}>{role.name}</option>
                        ))
                      ) : (
                        <>
                          <option value="0x2ef6a927a7c88b0a9bd654bfe6a4f72f098f72f3c">Nobles (Guardian status)</option>
                          <option value="0x4e6b940fd38f04962e96e3f162add428e7eb5daa">Merchants (Tax-free guild privileges)</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>
              )}

              {proposalActionType === 'setSetting' && (
                <div className="bg-wood/5 border border-leather/10 p-3 rounded space-y-3">
                  <h4 className="font-bold text-[10px] text-leather uppercase tracking-wide">Governance Configuration</h4>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wide text-wood/50 mb-0.5">Governance parameter</label>
                    <select
                      value={proposalSettingName}
                      onChange={(e) => setProposalSettingName(e.target.value)}
                      className="w-full bg-wood/10 border border-leather/25 px-2 py-1.5 focus:outline-none focus:border-gold text-xs"
                    >
                      <option value="votingDelay">Voting Delay (Seconds)</option>
                      <option value="votingPeriod">Voting Period (Seconds)</option>
                      <option value="proposalThreshold">Proposal Threshold (REP tokens)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wide text-wood/50 mb-0.5">
                      {proposalSettingName === 'proposalThreshold' ? 'New Value (REP tokens)' : 'New Value (Seconds)'}
                    </label>
                    <input
                      type="number"
                      value={proposalSettingValue}
                      onChange={(e) => setProposalSettingValue(e.target.value)}
                      placeholder="Enter amount..."
                      className="w-full bg-wood/10 border border-leather/25 px-2 py-1.5 focus:outline-none focus:border-gold text-xs"
                      min="0"
                    />
                    {proposalSettingName !== 'proposalThreshold' && proposalSettingValue && (
                      <span className="text-[9px] text-wood/60 mt-1 block">
                        Estimated: {Math.ceil(Number(proposalSettingValue) / getBlockTime()).toLocaleString()} blocks (based on ~{getBlockTime()}s block time)
                      </span>
                    )}
                  </div>
                </div>
              )}

              {proposalActionType === 'customSpell' && (
                <div className="bg-wood/5 border border-leather/10 p-3 rounded space-y-3">
                  <h4 className="font-bold text-[10px] text-leather uppercase tracking-wide">Generic Call details</h4>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wide text-wood/50 mb-0.5">Target Contract Address</label>
                    <input
                      type="text"
                      value={proposalCustomTarget}
                      onChange={(e) => setProposalCustomTarget(e.target.value)}
                      placeholder="0x..."
                      className="w-full bg-wood/10 border border-leather/25 px-2 py-1.5 font-mono focus:outline-none focus:border-gold text-xs"
                    />
                  </div>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="block text-[9px] uppercase tracking-wide text-wood/50 mb-0.5">Value (ETH)</label>
                      <input
                        type="text"
                        value={proposalCustomValue}
                        onChange={(e) => setProposalCustomValue(e.target.value)}
                        className="w-full bg-wood/10 border border-leather/25 px-2 py-1.5 focus:outline-none focus:border-gold text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wide text-wood/50 mb-0.5">Calldata Hex</label>
                    <textarea
                      rows="2"
                      value={proposalCustomCalldata}
                      onChange={(e) => setProposalCustomCalldata(e.target.value)}
                      placeholder="0x..."
                      className="w-full bg-wood/10 border border-leather/25 px-2 py-1.5 font-mono focus:outline-none focus:border-gold text-xs"
                    />
                  </div>
                </div>
              )}

              {proposalActionType === 'updateDelay' && (
                <div className="bg-wood/5 border border-leather/10 p-3 rounded space-y-3">
                  <h4 className="font-bold text-[10px] text-leather uppercase tracking-wide font-serif">Update Min Delay Configuration</h4>
                  <div>
                    <label className="block text-[9px] uppercase tracking-wide text-wood/50 mb-0.5">New Delay (Seconds)</label>
                    <input
                      type="number"
                      value={proposalNewDelay}
                      onChange={(e) => setProposalNewDelay(e.target.value)}
                      placeholder="e.g. 172800"
                      className="w-full bg-wood/10 border border-leather/25 px-2 py-1.5 focus:outline-none focus:border-gold text-xs"
                      min="0"
                    />
                  </div>
                </div>
              )}

              {/* Status Message */}
              {proposalSubmitStatus && (
                <div className={`p-2 border text-center font-sans text-xs ${proposalSubmitStatus.includes('successfully')
                  ? 'bg-gold/10 border-gold/40 text-leather font-semibold'
                  : proposalSubmitStatus.includes('failed') || proposalSubmitStatus.includes('Please')
                    ? 'bg-red-500/15 border-red-500/30 text-red-700'
                    : 'bg-wood/5 border-leather/20 text-wood/80'
                  }`}>
                  {proposalSubmitStatus}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowProposalModal(false)}
                  disabled={isSubmittingProposal}
                  className="flex-1 bg-wood/10 hover:bg-wood/20 text-wood py-2 font-serif font-bold uppercase border border-leather/30 transition-colors cursor-pointer disabled:opacity-50 text-xs"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingProposal}
                  className="flex-1 bg-leather hover:bg-leather/90 text-parchment py-2 font-serif font-bold uppercase border border-gold/30 transition-colors shadow-md cursor-pointer disabled:opacity-50 text-xs"
                >
                  Submit Proposal
                </button>
              </div>

            </form>
          </div>
        </div>
      )}
    </div>
  );
}
