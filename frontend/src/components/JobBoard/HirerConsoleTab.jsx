import React, { useState, useEffect } from 'react';
import { useAccount, useChainId, useWriteContract, usePublicClient } from 'wagmi';
import { parseEther, decodeErrorResult, encodeFunctionData } from 'viem';
import { ADDRESSES } from '../../constants/addresses';
import { jobBoardABI } from '../../constants/abis';
import { useDecimal } from '../../context/DecimalContext';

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

export default function HirerConsoleTab({ activeCharacter }) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const { formatValue } = useDecimal();

  const jobBoardAddress = ADDRESSES[chainId]?.JOB_BOARD;

  // Helper to execute a JobBoard function through the active character's TBA
  const executeThroughTba = async (functionName, args) => {
    if (!activeCharacter) throw new Error("No active character selected.");
    if (!jobBoardAddress) throw new Error("JobBoard contract address not found.");

    const calldata = encodeFunctionData({
      abi: jobBoardABI,
      functionName,
      args
    });

    const tbaAddress = activeCharacter.tbaAddress;

    // Simulate first
    await publicClient.simulateContract({
      address: tbaAddress,
      abi: tbaABI,
      functionName: 'executeCall',
      args: [jobBoardAddress, 0n, calldata],
      account: address
    });

    // Write transaction
    const hash = await writeContractAsync({
      address: tbaAddress,
      abi: tbaABI,
      functionName: 'executeCall',
      args: [jobBoardAddress, 0n, calldata]
    });

    return hash;
  };

  const [myJobs, setMyJobs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [expandedJobId, setExpandedJobId] = useState(null);
  const [processingId, setProcessingId] = useState(null);

  // Form states
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [groschenPerDay, setGroschenPerDay] = useState('5.0');
  const [repPerDay, setRepPerDay] = useState('0.1');
  const [strPerDay, setStrPerDay] = useState('0.0');
  const [agiPerDay, setAgiPerDay] = useState('0.0');
  const [intPerDay, setIntPerDay] = useState('0.0');
  const [minSTR, setMinSTR] = useState('0');
  const [minAGI, setMinAGI] = useState('0');
  const [minINT, setMinINT] = useState('0');
  const [minREP, setMinREP] = useState('0');
  const [deposit, setDeposit] = useState('20.0');

  const fetchMyJobs = async () => {
    if (!address) return;
    try {
      setLoading(true);
      const queryParam = activeCharacter?.tbaAddress
        ? `creatorTba=${activeCharacter.tbaAddress}`
        : `creator=${address}`;

      const res = await fetch(`http://localhost:5000/api/jobs?${queryParam}`).then(r => r.json());
      const jobs = res.success ? res.jobs : [];
      const sorted = [...jobs].sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );
      setMyJobs(sorted);
    } catch (err) {
      console.error("Error fetching creator jobs:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (address) {
      fetchMyJobs();
    }
  }, [address, activeCharacter]);

  // Create DRAFT job off-chain
  const handleCreateDraft = async (e) => {
    e.preventDefault();
    if (!address) return alert("Please connect your wallet first.");
    if (!activeCharacter) return alert("❌ You must select/mint a character before creating job drafts.");

    // Validate non-negative numbers
    const numericFields = [
      { label: "Groschen Wage", val: groschenPerDay },
      { label: "Reputation Gain", val: repPerDay },
      { label: "Strength Gain", val: strPerDay },
      { label: "Agility Gain", val: agiPerDay },
      { label: "Intelligence Gain", val: intPerDay },
      { label: "STR requirement", val: minSTR },
      { label: "AGI requirement", val: minAGI },
      { label: "INT requirement", val: minINT },
      { label: "REP requirement", val: minREP }
    ];

    for (const field of numericFields) {
      const num = parseFloat(field.val || "0");
      if (isNaN(num)) {
        return alert(`❌ ${field.label} must be a valid number.`);
      }
      if (num < 0) {
        return alert(`❌ ${field.label} cannot be negative.`);
      }
    }

    // Helper to format/truncate decimals beyond 18 to avoid parseEther crashes
    const safeParseEther = (val) => {
      const str = String(val || "0").trim();
      const parts = str.split('.');
      if (parts[1] && parts[1].length > 18) {
        return parseEther(`${parts[0]}.${parts[1].slice(0, 18)}`);
      }
      return parseEther(str);
    };

    try {
      const payload = {
        creator: address.toLowerCase(),
        creatorTba: activeCharacter.tbaAddress.toLowerCase(),
        creatorName: activeCharacter.onChainName || activeCharacter.name,
        title,
        description,
        groschenPerDay: safeParseEther(groschenPerDay).toString(),
        repPerDay: safeParseEther(repPerDay).toString(),
        strPerDay: safeParseEther(strPerDay).toString(),
        agiPerDay: safeParseEther(agiPerDay).toString(),
        intPerDay: safeParseEther(intPerDay).toString(),
        minSTR: safeParseEther(minSTR).toString(),
        minAGI: safeParseEther(minAGI).toString(),
        minINT: safeParseEther(minINT).toString(),
        minREP: safeParseEther(minREP).toString()
      };

      const res = await fetch("http://localhost:5000/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).then(r => r.json());

      if (res.success) {
        alert(`Draft for "${title}" successfully registered in guild archives!`);
        setIsCreating(false);
        // Clear fields
        setTitle('');
        setDescription('');
        setGroschenPerDay('5.0');
        setRepPerDay('0.1');
        setStrPerDay('0.0');
        setAgiPerDay('0.0');
        setIntPerDay('0.0');
        setMinSTR('0');
        setMinAGI('0');
        setMinINT('0');
        setMinREP('0');
        setDeposit('20.0');

        fetchMyJobs();
      } else {
        alert(res.error || "Failed to create draft.");
      }
    } catch (err) {
      console.error(err);
      alert("Network error. Failed to create draft.");
    }
  };

  // Delete Job Listing off-chain (Drafts or Closed listings)
  const handleDeleteJob = async (job) => {
    const isClosed = job.status === 'CLOSED';
    const label = isClosed ? "closed listing" : "draft";
    if (!confirm(`Are you sure you want to delete the ${label} "${job.title}"?`)) return;
    try {
      const res = await fetch(`http://localhost:5000/api/jobs/${job._id}`, {
        method: "DELETE"
      }).then(r => r.json());

      if (res.success) {
        alert(`${isClosed ? "Listing" : "Draft"} deleted successfully.`);
        fetchMyJobs();
      } else {
        alert(res.error || `Failed to delete ${label}.`);
      }
    } catch (err) {
      console.error(err);
      alert(`Error contacting server to delete ${label}.`);
    }
  };

  // Parse Viem Error utility matching the Governor page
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

    // 3. Try to decode the custom revert hex using JobBoard ABI
    if (typeof rawHex === 'string' && rawHex.startsWith('0x')) {
      try {
        // Include common ERC20 and ERC6551 errors to decode revert conditions fully
        const combinedABI = [
          ...jobBoardABI,
          {
            type: 'error',
            name: 'ERC20InsufficientBalance',
            inputs: [
              { name: 'sender', type: 'address' },
              { name: 'balance', type: 'uint256' },
              { name: 'needed', type: 'uint256' }
            ]
          },
          {
            type: 'error',
            name: 'ERC20InsufficientAllowance',
            inputs: [
              { name: 'spender', type: 'address' },
              { name: 'currentAllowance', type: 'uint256' },
              { name: 'needed', type: 'uint256' }
            ]
          }
        ];

        const decoded = decodeErrorResult({
          abi: combinedABI,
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



  // Publish Draft On-Chain
  const handlePublishOnChain = async (job) => {
    if (!jobBoardAddress) return alert("JobBoard contract address not found for active chain.");
    if (!deposit || isNaN(deposit) || parseFloat(deposit) < 0) {
      return alert("❌ Funding Deposit must be a valid non-negative number.");
    }

    setProcessingId(`${job._id}-publish`);

    // Helper to format/truncate decimals beyond 18 to avoid parseEther crashes
    const safeParseEther = (val) => {
      const str = String(val || "0").trim();
      const parts = str.split('.');
      if (parts[1] && parts[1].length > 18) {
        return parseEther(`${parts[0]}.${parts[1].slice(0, 18)}`);
      }
      return parseEther(str);
    };

    try {
      const initialDepositWei = safeParseEther(deposit);
      const groschenPerSec = job.groschenPerDay
        ? (BigInt(job.groschenPerDay) / 86400n)
        : BigInt(job.groschenPerSecond || "0");
      const repPerSec = job.repPerDay
        ? (BigInt(job.repPerDay) / 86400n)
        : BigInt(job.repPerSecond || "0");

      const txHash = await executeThroughTba('createJob', [
        groschenPerSec,
        repPerSec,
        initialDepositWei,
        job._id
      ]);

      alert(`Job published successfully! Transaction Hash: ${txHash.slice(0, 10)}...`);

      await publicClient.waitForTransactionReceipt({ hash: txHash });
      setTimeout(fetchMyJobs, 2000);
    } catch (err) {
      console.error("Publishing error:", err);
      alert(`❌ Failed to publish job: ${parseViemError(err)}`);
    } finally {
      setProcessingId(null);
    }
  };

  // Deposit additional escrow
  const handleDepositEscrow = async (job) => {
    const amountStr = prompt("Enter additional Groschen amount to deposit into escrow:");
    if (!amountStr || isNaN(amountStr) || parseFloat(amountStr) <= 0) return;

    setProcessingId(`${job._id}-deposit`);
    try {
      const amountWei = parseEther(amountStr);

      const txHash = await executeThroughTba('depositEscrow', [
        BigInt(job.jobId),
        amountWei
      ]);

      alert(`Deposit transaction submitted! Hash: ${txHash.slice(0, 10)}...`);

      await publicClient.waitForTransactionReceipt({ hash: txHash });
      setTimeout(fetchMyJobs, 1500);
    } catch (err) {
      console.error(err);
      alert(`❌ Failed to deposit escrow: ${parseViemError(err)}`);
    } finally {
      setProcessingId(null);
    }
  };

  // Close Listing
  const handleCloseJob = async (job) => {
    if (!confirm("Are you sure you want to close this job? All active employees must be fired/settled first, and remaining escrow will be refunded to you.")) return;

    setProcessingId(`${job._id}-close`);
    try {
      const txHash = await executeThroughTba('closeJob', [
        BigInt(job.jobId)
      ]);

      alert(`Close transaction submitted! Hash: ${txHash.slice(0, 10)}...`);

      await publicClient.waitForTransactionReceipt({ hash: txHash });
      setTimeout(fetchMyJobs, 1500);
    } catch (err) {
      console.error(err);
      alert(`❌ Failed to close job: ${parseViemError(err)}`);
    } finally {
      setProcessingId(null);
    }
  };

  // Hire Applicant
  const handleHireApplicant = async (job, applicantTba) => {
    setProcessingId(`${job._id}-hire-${applicantTba}`);
    try {
      const txHash = await executeThroughTba('hireEmployee', [
        BigInt(job.jobId),
        applicantTba
      ]);

      alert(`Hiring transaction submitted! Hash: ${txHash.slice(0, 10)}...`);

      await publicClient.waitForTransactionReceipt({ hash: txHash });
      setTimeout(fetchMyJobs, 1500);
    } catch (err) {
      console.error(err);
      alert(`❌ Failed to hire applicant: ${parseViemError(err)}`);
    } finally {
      setProcessingId(null);
    }
  };

  // Reject Applicant (Off-chain)
  const handleRejectApplicant = async (job, applicantTba) => {
    if (!confirm("Reject this applicant?")) return;

    setProcessingId(`${job._id}-reject-${applicantTba}`);
    try {
      const res = await fetch(`http://localhost:5000/api/jobs/${job._id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicantTba, hirer: activeCharacter.tbaAddress })
      }).then(r => r.json());

      if (res.success) {
        alert("Applicant rejected.");
        fetchMyJobs();
      } else {
        alert(res.error || "Failed to reject applicant.");
      }
    } catch (err) {
      console.error(err);
      alert("Error contacting server to reject applicant.");
    } finally {
      setProcessingId(null);
    }
  };

  // Fire Employee
  const handleFireEmployee = async (job, employeeTba) => {
    if (!confirm("Fire this employee? This will settle their final outstanding stream balances.")) return;

    setProcessingId(`${job._id}-fire-${employeeTba}`);
    try {
      const txHash = await executeThroughTba('removeEmployee', [
        BigInt(job.jobId),
        employeeTba
      ]);

      alert(`Termination transaction submitted! Hash: ${txHash.slice(0, 10)}...`);

      await publicClient.waitForTransactionReceipt({ hash: txHash });
      setTimeout(fetchMyJobs, 1500);
    } catch (err) {
      console.error(err);
      alert(`❌ Failed to remove employee: ${parseViemError(err)}`);
    } finally {
      setProcessingId(null);
    }
  };

  // Toggle Recruiting (Pause/Resume applications)
  const handleToggleRecruiting = async (job) => {
    setProcessingId(`${job._id}-toggle`);
    try {
      const res = await fetch(`http://localhost:5000/api/jobs/${job._id}/toggle-recruiting`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hirer: activeCharacter.tbaAddress })
      }).then(r => r.json());

      if (res.success) {
        alert(`Recruitment ${res.job.recruiting ? 'Resumed' : 'Paused'}!`);
        fetchMyJobs();
      } else {
        alert(res.error || "Failed to toggle recruitment.");
      }
    } catch (err) {
      console.error(err);
      alert("Error contacting server to toggle recruitment.");
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto pr-1 custom-scrollbar">

      {!isCreating ? (
        <div className="flex flex-col flex-1 min-h-0 space-y-4">

          {/* Header Action Row */}
          <div className="flex justify-between items-center shrink-0">
            <h4 className="font-serif font-bold text-sm text-leather uppercase tracking-wide">
              Your Guild Contracts
            </h4>
            <button
              onClick={() => {
                if (!activeCharacter) {
                  return alert("❌ You must select/mint a character before creating job drafts.");
                }
                setIsCreating(true);
              }}
              className="bg-leather hover:bg-gold text-parchment hover:text-wood px-3.5 py-1.5 border border-leather hover:border-gold font-serif text-xs font-bold uppercase tracking-wider transition-all cursor-pointer shadow"
            >
              🔨 Create Job Draft
            </button>
          </div>

          {/* Listings */}
          <div className="flex-1 overflow-y-auto space-y-3">
            {loading && myJobs.length === 0 ? (
              <div className="text-center text-wood/40 italic py-12 text-xs">
                Retrieving guild scrolls...
              </div>
            ) : myJobs.length === 0 ? (
              <div className="text-center text-wood/40 italic py-12 text-xs">
                You have not created any job listings. Click the button above to post one!
              </div>
            ) : (
              myJobs.map((job) => {
                const isExpanded = expandedJobId === job._id;
                const dailyWage = formatValue(job.groschenPerDay);
                const dailyRep = formatValue(job.repPerDay);
                const remainingEscrow = formatValue(job.remainingEscrow);

                // Show daily training stats if positive
                const strGain = formatValue(job.strPerDay);
                const agiGain = formatValue(job.agiPerDay);
                const intGain = formatValue(job.intPerDay);

                return (
                  <div key={job._id} className="p-4 border border-leather/30 bg-wood/5 rounded">

                    {/* Collapsed Header */}
                    <div className="flex justify-between items-start">
                      <div>
                        <h5 className="font-bold text-md text-leather">
                          {job.title}
                        </h5>
                        <div className="text-[11px] font-sans uppercase tracking-widest text-leather/60 mt-1 flex flex-wrap items-center gap-3">
                          <span className="flex items-center gap-1" title="Payment Stream">
                            💰 {dailyWage} GRO/DAY
                          </span>
                          <span className="flex items-center gap-1" title="Reputation Gain">
                            🌟 {dailyRep} REP/DAY
                          </span>
                          {parseFloat(strGain) > 0 && (
                            <span className="flex items-center gap-1 text-red-700/80" title="Strength Gain">
                              ⚔️ {strGain} STR/DAY
                            </span>
                          )}
                          {parseFloat(agiGain) > 0 && (
                            <span className="flex items-center gap-1 text-green-700/80" title="Agility Gain">
                              🍃 {agiGain} AGI/DAY
                            </span>
                          )}
                          {parseFloat(intGain) > 0 && (
                            <span className="flex items-center gap-1 text-blue-700/80" title="Intelligence Gain">
                              🔮 {intGain} INT/DAY
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[9px] px-2 py-0.5 border rounded font-serif uppercase tracking-wider font-bold ${job.status === "ACTIVE"
                            ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                            : job.status === "CLOSED"
                              ? "bg-zinc-200 text-zinc-600 border-zinc-300"
                              : "bg-amber-100 text-amber-800 border-amber-300"
                            }`}
                        >
                          {job.status}
                        </span>
                        <button
                          onClick={() => setExpandedJobId(isExpanded ? null : job._id)}
                          className="text-[10px] text-leather hover:text-yellow-800 font-bold font-serif"
                        >
                          {isExpanded ? "[Hide]" : "[Manage]"}
                        </button>
                      </div>
                    </div>

                    {/* Expandable Details Container */}
                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-leather/15 space-y-3">
                        <p className="text-sm font-serifs text-wood/80 bg-wood/5 p-2 rounded">
                          "{job.description}"
                        </p>

                        <div className="flex gap-1.5 mt-2 flex-wrap items-center mb-3">
                          <span className="text-[11px] font-sans uppercase tracking-widest text-leather/50 mr-1">Requirements:</span>
                          {(parseFloat(job.minSTR) > 0 || parseFloat(job.minAGI) > 0 || parseFloat(job.minINT) > 0 || parseFloat(job.minREP) > 0) && (
                            <div className="flex flex-wrap gap-2">
                              {parseFloat(job.minSTR) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-red-50 text-red-700 px-1.5 py-0.5 border border-red-200/50">STR {formatValue(job.minSTR)}</span>}
                              {parseFloat(job.minAGI) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-green-50 text-green-700 px-1.5 py-0.5 border border-green-200/50">AGI {formatValue(job.minAGI)}</span>}
                              {parseFloat(job.minINT) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-blue-50 text-blue-700 px-1.5 py-0.5 border border-blue-200/50">INT {formatValue(job.minINT)}</span>}
                              {parseFloat(job.minREP) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-amber-50 text-amber-700 px-1.5 py-0.5 border border-amber-200/50">REP {formatValue(job.minREP)}</span>}
                            </div>
                          )}

                          {Number(job.minSTR) === 0 && Number(job.minAGI) === 0 && Number(job.minINT) === 0 && Number(job.minREP) === 0 && (
                            <span className="text-[11px] font-sans uppercase tracking-widest bg-wood/5 text-leather/40 px-1.5 py-0.5 border border-leather/10">No Stat Reqs</span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-4 text-xs">
                          <div>
                            <span className="text-wood/50 block text-[9px] uppercase tracking-wide">Locked Escrow</span>
                            <span className="font-mono font-bold text-yellow-800">{remainingEscrow} Groschen</span>
                          </div>
                          <div>
                            <span className="text-wood/50 block text-[9px] uppercase tracking-wide">Recruitment Status</span>
                            <span className="font-sans">
                              {job.status === 'ACTIVE'
                                ? (job.recruiting ? "🟢 Open for applications" : "🔴 Recruitment paused")
                                : job.status === 'DRAFT'
                                  ? "⏳ Pending publishing"
                                  : "❌ Contract closed"
                              }
                            </span>
                          </div>
                        </div>

                        {/* Draft Publishing Deposit configuration */}
                        {job.status === "DRAFT" && (
                          <div className="bg-wood/5 border border-leather/15 p-2.5 rounded text-xs">
                            <label className="text-[9px] uppercase font-bold text-wood/60 block mb-1">
                              Funding Deposit (Groschen)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={deposit}
                              onChange={(e) => setDeposit(e.target.value)}
                              className="w-full bg-parchment border border-leather/30 px-2 py-1 text-wood font-mono focus:outline-none focus:border-gold text-xs"
                            />
                            <p className="text-[9px] text-wood/40 mt-1">
                              Initial Groschen balance required to stream salaries.
                            </p>
                          </div>
                        )}

                        {/* Applicants & Active Employees */}
                        {job.status === "ACTIVE" && (
                          <div className="space-y-3 border-t border-leather/10 pt-3">
                            {/* Active Employees */}
                            <div>
                              <span className="font-sans font-bold text-xs text-leather uppercase tracking-wider block mb-1.5">
                                Active Employees ({job.activeEmployees?.length || 0})
                              </span>
                              {(!job.activeEmployees || job.activeEmployees.length === 0) ? (
                                <p className="text-xs text-wood/40 italic">No employees active.</p>
                              ) : (
                                <div className="space-y-1.5">
                                  {job.activeEmployees.map(emp => {
                                    const tba = typeof emp === 'string' ? emp : (emp.employeeTba || emp.tbaAddress);
                                    const name = typeof emp === 'string' ? "" : (emp.employeeName || emp.characterName);
                                    const displayLabel = name ? `${name} (${tba})` : tba;

                                    return (
                                      <div key={tba} className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 bg-wood/5 p-1.5 border border-leather/10 text-xs rounded font-mono">
                                        <span className="break-all" title={tba}>👤 {displayLabel}</span>
                                        <button
                                          onClick={() => handleFireEmployee(job, tba)}
                                          disabled={!!processingId}
                                          className="bg-red-800/10 hover:bg-red-800/25 text-red-800 px-2 py-0.5 border border-red-800/20 text-[11px] font-sans font-bold uppercase disabled:opacity-50"
                                        >
                                          {processingId === `${job._id}-fire-${tba}` ? "Firing..." : "Fire (Settle)"}
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {/* Applicants list */}
                            <div>
                              <span className=" font-bold text-xs text-leather uppercase tracking-wider block mb-1.5">
                                Candidate Applications
                              </span>
                              {(!job.applicants || job.applicants.filter(a => a.status === 'PENDING').length === 0) ? (
                                <p className="text-xs text-wood/40 italic">No pending applications.</p>
                              ) : (
                                <div className="space-y-2">
                                  {job.applicants
                                    .filter(a => a.status === 'PENDING')
                                    .map(app => {
                                      const tba = app.applicantTba;
                                      const name = app.applicantName || app.characterName || "";
                                      const displayLabel = name ? `${name} (${tba})` : tba;
                                      return (
                                        <div key={tba} className="bg-wood/5 p-2 border border-leather/10 rounded">
                                          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 text-xs text-leather mb-1">
                                            <span className="break-all" title={tba}>👤 {displayLabel}</span>
                                            <div className="flex gap-1.5 shrink-0">
                                              <button
                                                onClick={() => handleHireApplicant(job, tba)}
                                                disabled={!!processingId}
                                                className="bg-emerald-800/15 hover:bg-emerald-800/25 text-emerald-800 px-2 py-0.5 border border-emerald-800/30 text-xs font-bold uppercase disabled:opacity-50"
                                              >
                                                {processingId === `${job._id}-hire-${tba}` ? "Hiring..." : "Hire"}
                                              </button>
                                              <button
                                                onClick={() => handleRejectApplicant(job, tba)}
                                                disabled={!!processingId}
                                                className="bg-red-800/10 hover:bg-red-800/20 text-red-800 px-2 py-0.5 border border-red-800/20 text-xs font-bold uppercase disabled:opacity-50"
                                              >
                                                {processingId === `${job._id}-reject-${tba}` ? "..." : "Reject"}
                                              </button>
                                            </div>
                                          </div>
                                          {app.coverLetter && (
                                            <p className="text-xs font-sans text-wood/70 bg-parchment/40 p-1 border border-leather/5 rounded">
                                              "{app.coverLetter}"
                                            </p>
                                          )}
                                        </div>
                                      );
                                    })}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Console Actions row */}
                        <div className="flex gap-2 border-t border-leather/15 pt-3">
                          {job.status === "DRAFT" ? (
                            <>
                              <button
                                onClick={() => handlePublishOnChain(job)}
                                disabled={!isConnected || !!processingId}
                                className="flex-[2] bg-leather text-parchment hover:bg-gold hover:text-wood py-1.5 border border-leather text-xs font-serif font-bold uppercase tracking-wider transition-all disabled:opacity-40"
                              >
                                {processingId === `${job._id}-publish` ? "🚀 Publishing..." : "🚀 Publish & Fund"}
                              </button>
                              <button
                                onClick={() => handleDeleteJob(job)}
                                disabled={!!processingId}
                                className="flex-1 bg-red-900/15 hover:bg-red-900/25 text-red-900 py-1.5 border border-red-900/30 text-xs font-serif font-bold uppercase transition-colors disabled:opacity-50"
                              >
                                {processingId === `${job._id}-delete` ? "🗑️ Deleting..." : "🗑️ Delete Draft"}
                              </button>
                            </>
                          ) : job.status === "ACTIVE" ? (
                            <div className="flex flex-col sm:flex-row w-full gap-2">
                              <button
                                onClick={() => handleToggleRecruiting(job)}
                                disabled={!!processingId}
                                className="flex-1 bg-wood/10 hover:bg-wood/20 text-leather py-1.5 border border-leather/30 text-xs font-serif font-bold uppercase transition-colors disabled:opacity-50"
                              >
                                {processingId === `${job._id}-toggle` ? "⏳ Toggling..." : (job.recruiting ? "⏸️ Pause Hiring" : "▶️ Resume Hiring")}
                              </button>
                              <button
                                onClick={() => handleDepositEscrow(job)}
                                disabled={!!processingId}
                                className="flex-1 bg-wood/10 hover:bg-wood/20 text-leather py-1.5 border border-leather/30 text-xs font-serif font-bold uppercase transition-colors disabled:opacity-50"
                              >
                                {processingId === `${job._id}-deposit` ? "💰 Depositing..." : "💰 Deposit Escrow"}
                              </button>
                              <button
                                onClick={() => handleCloseJob(job)}
                                disabled={!!processingId}
                                className="flex-1 bg-red-900/15 hover:bg-red-900/25 text-red-900 py-1.5 border border-red-900/30 text-xs font-serif font-bold uppercase transition-colors disabled:opacity-50"
                              >
                                {processingId === `${job._id}-close` ? "🔒 Closing..." : "🔒 Close Listing"}
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-col sm:flex-row justify-between items-center w-full gap-2 bg-wood/5 p-2 border border-leather/10 rounded">
                              <p className="text-[10px] text-wood/40 italic">
                                This contract listing is closed and inactive.
                              </p>
                              <button
                                onClick={() => handleDeleteJob(job)}
                                disabled={processingId === `${job._id}-delete`}
                                className="bg-red-900/15 hover:bg-red-900/25 text-red-900 px-3 py-1 border border-red-900/30 text-xs font-serif font-bold uppercase transition-colors disabled:opacity-50"
                              >
                                {processingId === `${job._id}-delete` ? "🗑️ Deleting..." : "🗑️ Delete Listing"}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* CREATE JOB FORM PANEL */
        <form onSubmit={handleCreateDraft} className="flex flex-col flex-1 min-h-0 space-y-4">
          <div className="flex justify-between items-center shrink-0 border-b border-leather/20 pb-2">
            <h4 className="font-serif font-bold text-sm text-leather uppercase tracking-wide">
              New Guild Contract
            </h4>
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="text-wood/60 hover:text-leather font-serif text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {/* Title */}
            <div>
              <label className="text-[9px] uppercase font-bold tracking-widest text-wood/70 block mb-1">Job Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Alchemist Guard"
                className="w-full bg-wood/5 border border-leather/30 px-3 py-2 text-wood focus:outline-none focus:border-gold font-sans placeholder:text-wood/30 text-sm"
              />
            </div>
            {/* Description */}
            <div>
              <label className="text-[9px] uppercase font-bold tracking-widest text-wood/70 block mb-1">Contract Description</label>
              <textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain the duties and terms..."
                className="w-full bg-wood/5 border border-leather/30 px-3 py-2 text-wood focus:outline-none focus:border-gold font-sans placeholder:text-wood/30 text-xs resize-none"
              />
            </div>

            {/* Daily Wages Grid */}
            <div className="grid grid-cols-2 gap-3 border-t border-leather/10 pt-3">
              <div>
                <label className="text-[9px] uppercase font-bold tracking-widest text-wood/70 block mb-1">Daily Groschen Wage</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={groschenPerDay}
                  onChange={(e) => setGroschenPerDay(e.target.value)}
                  className="w-full bg-wood/5 border border-leather/30 px-3 py-1.5 text-wood font-mono focus:outline-none focus:border-gold text-xs"
                />
              </div>
              <div>
                <label className="text-[9px] uppercase font-bold tracking-widest text-wood/70 block mb-1">Daily Reputation Gain</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={repPerDay}
                  onChange={(e) => setRepPerDay(e.target.value)}
                  className="w-full bg-wood/5 border border-leather/30 px-3 py-1.5 text-wood font-mono focus:outline-none focus:border-gold text-xs"
                />
              </div>
            </div>

            {/* Attributes gains per day */}
            <div className="border-t border-leather/10 pt-3">
              <span className="text-[9px] uppercase font-bold tracking-widest text-wood/50 block mb-2">Training Attribute Gains (Daily)</span>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[8px] uppercase tracking-wide text-wood/70 block mb-0.5">💪 Strength</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={strPerDay}
                    onChange={(e) => setStrPerDay(e.target.value)}
                    className="w-full bg-wood/5 border border-leather/30 px-2 py-1 text-wood font-mono focus:outline-none focus:border-gold text-xs"
                  />
                </div>
                <div>
                  <label className="text-[8px] uppercase tracking-wide text-wood/70 block mb-0.5">🎯 Agility</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={agiPerDay}
                    onChange={(e) => setAgiPerDay(e.target.value)}
                    className="w-full bg-wood/5 border border-leather/30 px-2 py-1 text-wood font-mono focus:outline-none focus:border-gold text-xs"
                  />
                </div>
                <div>
                  <label className="text-[8px] uppercase tracking-wide text-wood/70 block mb-0.5">🧠 Intelligence</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={intPerDay}
                    onChange={(e) => setIntPerDay(e.target.value)}
                    className="w-full bg-wood/5 border border-leather/30 px-2 py-1 text-wood font-mono focus:outline-none focus:border-gold text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Required Thresholds */}
            <div className="border-t border-leather/10 pt-3">
              <span className="text-[9px] uppercase font-bold tracking-widest text-wood/50 block mb-2">Required Stats Thresholds</span>
              <div className="grid grid-cols-4 gap-1.5">
                <div>
                  <label className="text-[8px] uppercase tracking-wide text-wood/75 block mb-0.5">💪 STR</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={minSTR}
                    onChange={(e) => setMinSTR(e.target.value)}
                    className="w-full bg-wood/5 border border-leather/30 px-1 py-1 text-wood text-center font-mono focus:outline-none focus:border-gold text-xs"
                  />
                </div>
                <div>
                  <label className="text-[8px] uppercase tracking-wide text-wood/75 block mb-0.5">🎯 AGI</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={minAGI}
                    onChange={(e) => setMinAGI(e.target.value)}
                    className="w-full bg-wood/5 border border-leather/30 px-1 py-1 text-wood text-center font-mono focus:outline-none focus:border-gold text-xs"
                  />
                </div>
                <div>
                  <label className="text-[8px] uppercase tracking-wide text-wood/75 block mb-0.5">🧠 INT</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={minINT}
                    onChange={(e) => setMinINT(e.target.value)}
                    className="w-full bg-wood/5 border border-leather/30 px-1 py-1 text-wood text-center font-mono focus:outline-none focus:border-gold text-xs"
                  />
                </div>
                <div>
                  <label className="text-[8px] uppercase tracking-wide text-wood/75 block mb-0.5">👑 REP</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={minREP}
                    onChange={(e) => setMinREP(e.target.value)}
                    className="w-full bg-wood/5 border border-leather/30 px-1 py-1 text-wood text-center font-mono focus:outline-none focus:border-gold text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Submit */}
          <button
            type="submit"
            className="w-full bg-leather hover:bg-gold text-parchment hover:text-wood py-2.5 font-serif font-bold uppercase tracking-widest text-xs transition-all border-2 border-leather hover:border-gold cursor-pointer"
          >
            📜 Create Job Draft
          </button>
        </form>
      )}
    </div>
  );
}
