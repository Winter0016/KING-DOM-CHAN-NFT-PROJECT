import React, { useState, useEffect, useRef } from 'react';
import { useAccount, usePublicClient, useWriteContract, useChainId } from 'wagmi';
import { formatEther, encodeFunctionData, parseEther, decodeErrorResult } from 'viem';
import { ADDRESSES } from '../constants/addresses';
import { jobBoardABI } from '../constants/abis';
import JobMarketTab from '../components/JobBoard/JobMarketTab';
import HirerConsoleTab from '../components/JobBoard/HirerConsoleTab';
import MyApplicationsTab from '../components/JobBoard/MyApplicationsTab';
import { useDecimal } from '../context/DecimalContext';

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

export default function JobBoard({ activeCharacter = null }) {
  const { address, isConnected } = useAccount();
  const { decimals, formatValue } = useDecimal();
  const [activeTab, setActiveTab] = useState('market');
  const [selectedJob, setSelectedJob] = useState(null);
  const [isApplying, setIsApplying] = useState(false);

  // Parse active character stats from e18 decimal strings
  const charStrength = activeCharacter?.strength ? parseFloat(formatEther(BigInt(activeCharacter.strength))) : 0;
  const charAgility = activeCharacter?.agility ? parseFloat(formatEther(BigInt(activeCharacter.agility))) : 0;
  const charIntelligence = activeCharacter?.intelligence ? parseFloat(formatEther(BigInt(activeCharacter.intelligence))) : 0;
  const charReputation = activeCharacter?.reputation ? parseFloat(formatEther(BigInt(activeCharacter.reputation))) : 0;

  // Selected Job benefits formatting helpers
  const selectedJobGroschenPerDay = selectedJob?.groschenPerDay ? formatValue(selectedJob.groschenPerDay) : 0;
  const selectedJobRepPerDay = selectedJob?.repPerDay ? formatValue(selectedJob.repPerDay) : 0;
  const selectedJobStrPerDay = selectedJob?.strPerDay ? formatValue(selectedJob.strPerDay) : 0;
  const selectedJobAgiPerDay = selectedJob?.agiPerDay ? formatValue(selectedJob.agiPerDay) : 0;
  const selectedJobIntPerDay = selectedJob?.intPerDay ? formatValue(selectedJob.intPerDay) : 0;

  const reqSTR = selectedJob?.minSTR ? parseFloat(formatEther(BigInt(selectedJob.minSTR))) : 0;
  const reqAGI = selectedJob?.minAGI ? parseFloat(formatEther(BigInt(selectedJob.minAGI))) : 0;
  const reqINT = selectedJob?.minINT ? parseFloat(formatEther(BigInt(selectedJob.minINT))) : 0;
  const reqREP = selectedJob?.minREP ? parseFloat(formatEther(BigInt(selectedJob.minREP))) : 0;

  const [activeJobs, setActiveJobs] = useState([]);
  const [isClaiming, setIsClaiming] = useState(false);

  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const chainId = useChainId();
  const jobBoardAddress = ADDRESSES[chainId]?.JOB_BOARD;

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

  // Parse Viem Error utility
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

  const fetchActiveJobs = async () => {
    if (!activeCharacter) {
      setActiveJobs([]);
      return;
    }
    try {
      const res = await fetch(`http://localhost:5000/api/jobs?employeeTba=${activeCharacter.tbaAddress}`).then(r => r.json());
      if (res.success) {
        const jobsWithOnChainData = await Promise.all(res.jobs.map(async (job) => {
          if (!job.jobId) return null; // Skip drafts
          
          let lastClaimedTime = 0;
          try {
            const lastClaim = await publicClient.readContract({
              address: jobBoardAddress,
              abi: jobBoardABI,
              functionName: 'lastClaimedTime',
              args: [BigInt(job.jobId), activeCharacter.tbaAddress]
            });
            lastClaimedTime = Number(lastClaim) * 1000;
          } catch(e) {
            console.error("Error reading lastClaimedTime from RPC", e);
            lastClaimedTime = Date.now();
          }

          return {
            id: job._id,
            jobId: job.jobId,
            title: job.title,
            groschenPerSecond: parseFloat(formatEther(BigInt(job.groschenPerDay))) / 86400,
            repPerSecond: parseFloat(formatEther(BigInt(job.repPerDay))) / 86400,
            strPerSecond: parseFloat(formatEther(BigInt(job.strPerDay || "0"))) / 86400,
            agiPerSecond: parseFloat(formatEther(BigInt(job.agiPerDay || "0"))) / 86400,
            intPerSecond: parseFloat(formatEther(BigInt(job.intPerDay || "0"))) / 86400,
            startTime: lastClaimedTime
          };
        }));
        
        setActiveJobs(jobsWithOnChainData.filter(j => j !== null));
      }
    } catch (e) {
      console.error("Error fetching active jobs", e);
    }
  };

  useEffect(() => {
    fetchActiveJobs();
  }, [activeCharacter, address, chainId]);

  // Refs for tracking DOM elements to bypass React virtual DOM reconciliation
  const jobRefs = useRef({});
  const totalsRefs = useRef({
    groschen: null,
    reputation: null,
    strength: null,
    agility: null,
    intelligence: null
  });

  // Helper to register refs for dynamic job list items
  const setJobRef = (jobId, field, el) => {
    if (!jobRefs.current[jobId]) {
      jobRefs.current[jobId] = {};
    }
    if (el) {
      jobRefs.current[jobId][field] = el;
    } else {
      delete jobRefs.current[jobId][field];
    }
  };

  // requestAnimationFrame loop to calculate and print ticking numbers
  useEffect(() => {
    let animationFrameId;

    const tick = () => {
      const now = Date.now();
      let totalGroschen = 0;
      let totalRep = 0;
      let totalStr = 0;
      let totalAgi = 0;
      let totalInt = 0;

      activeJobs.forEach(job => {
        const elapsedSeconds = Math.max(0, (now - job.startTime) / 1000);

        // Calculate itemized payouts
        const groschen = elapsedSeconds * job.groschenPerSecond;
        const reputation = elapsedSeconds * job.repPerSecond;
        const strength = elapsedSeconds * job.strPerSecond;
        const agility = elapsedSeconds * job.agiPerSecond;
        const intelligence = elapsedSeconds * job.intPerSecond;

        // Accumulate totals
        totalGroschen += groschen;
        totalRep += reputation;
        totalStr += strength;
        totalAgi += agility;
        totalInt += intelligence;

        // Direct DOM update for this job's text nodes
        const refs = jobRefs.current[job.id];
        if (refs) {
          const tickDecimals = decimals === "FULL" ? 5 : Number(decimals);
          if (refs.groschen) refs.groschen.innerText = `+${groschen.toFixed(tickDecimals)}g`;
          if (refs.reputation) refs.reputation.innerText = `+${reputation.toFixed(tickDecimals)} REP`;
          if (refs.strength) refs.strength.innerText = `+${strength.toFixed(tickDecimals)}`;
          if (refs.agility) refs.agility.innerText = `+${agility.toFixed(tickDecimals)}`;
          if (refs.intelligence) refs.intelligence.innerText = `+${intelligence.toFixed(tickDecimals)}`;
        }
      });

      // Direct DOM update for overall receipt totals
      const totals = totalsRefs.current;
      if (totals) {
        const tickDecimals = decimals === "FULL" ? 5 : Number(decimals);
        if (totals.groschen) totals.groschen.innerText = `${totalGroschen.toFixed(tickDecimals)}g`;
        if (totals.reputation) totals.reputation.innerText = `+${totalRep.toFixed(tickDecimals)} REP`;
        if (totals.strength) totals.strength.innerText = `+${totalStr.toFixed(tickDecimals)}`;
        if (totals.agility) totals.agility.innerText = `+${totalAgi.toFixed(tickDecimals)}`;
        if (totals.intelligence) totals.intelligence.innerText = `+${totalInt.toFixed(tickDecimals)}`;
      }

      animationFrameId = requestAnimationFrame(tick);
    };

    animationFrameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationFrameId);
  }, [activeJobs, decimals]);

  const handleClaimJob = async (jobId) => {
    if (isClaiming) return;
    setIsClaiming(true);
    try {
      await executeThroughTba('claimSalary', [BigInt(jobId)]);
      alert("✅ Claim successful!");
      fetchActiveJobs();
    } catch (e) {
      console.error(e);
      alert(`❌ Failed to claim: ${parseViemError(e)}`);
    } finally {
      setIsClaiming(false);
    }
  };

  const handleCastOut = async () => {
    if (isClaiming || activeJobs.length === 0) return;
    setIsClaiming(true);
    try {
      const jobIds = activeJobs.map(j => BigInt(j.jobId));
      await executeThroughTba('claimAllSalaries', [jobIds]);
      alert("⚡ All streams claimed in a single transaction!");
      fetchActiveJobs();
    } catch (err) {
      console.error(err);
      alert(`❌ Error claiming all streams: ${parseViemError(err)}`);
    } finally {
      setIsClaiming(false);
    }
  };

  // Handle job application submission
  const handleApplyForJob = async () => {
    if (!activeCharacter) {
      return alert("❌ Please select or mint an active character before applying.");
    }
    const coverLetter = prompt(`Introduce your character "${activeCharacter.onChainName || activeCharacter.name}" (Cover Letter - optional):`) || "";

    try {
      setIsApplying(true);
      const res = await fetch(`http://localhost:5000/api/jobs/${selectedJob._id}/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicantTba: activeCharacter.tbaAddress,
          coverLetter
        })
      }).then(r => r.json());

      if (res.success) {
        alert("🎉 Application submitted successfully!");
      } else {
        alert(`❌ Failed to submit application: ${res.error || "Unknown error"}`);
      }
    } catch (err) {
      console.error("Apply error:", err);
      alert("❌ Network error. Failed to submit application.");
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto w-full flex flex-col lg:flex-row gap-4 lg:gap-6 lg:h-full min-h-0">

      {/* LEFT COLUMN: Details Panel (Parchment Styled - Dark Theme) */}
      <div className="w-full lg:w-1/4 bg-[#1a1814] text-parchment p-6 shadow-xl border-4 border-leather flex flex-col h-fit lg:h-full relative shrink-0 overflow-y-auto custom-scrollbar">
        {/* Medieval details corners */}
        <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-gold/30"></div>
        <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-gold/30"></div>
        <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-gold/30"></div>
        <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-gold/30"></div>

        <div className="text-center text-lg font-bold tracking-widest text-gold uppercase mb-4 border-b border-leather pb-2">
          Job Details
        </div>

        {selectedJob ? (
          <div className="flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              <div>
                <h3 className="text-xl font-bold text-gold leading-tight">
                  {selectedJob.title} {selectedJob.jobId ? `(ID: #${selectedJob.jobId})` : "(Draft)"}
                </h3>
                <p className="text-sm mt-1 break-all text-parchment/80 font-bold">
                  HR: {selectedJob.creatorName}
                  <span className="block text-sm mt-0.5 font-semibold">
                    ({selectedJob.creator})
                  </span>
                </p>
              </div>

              <p className="text-sm font-sans text-parchment/80 leading-relaxed bg-black/10 p-3 border border-leather/20 rounded">
                "{selectedJob.description}"
              </p>

              {/* Wage details */}
              <div className="space-y-2 border-t border-leather/20 pt-3">
                <span className="font-bold text-gold/80 block text-xs uppercase tracking-wider">
                  Payment & Perks:
                </span>
                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  <div className="bg-wood/20 p-2 border border-leather/10 rounded">
                    <span className="text-[10px] text-parchment/40 block">Daily Wage</span>
                    <span className="text-yellow-500 font-bold">{selectedJobGroschenPerDay}g</span>
                  </div>
                  <div className="bg-wood/20 p-2 border border-leather/10 rounded">
                    <span className="text-[10px] text-parchment/40 block">Daily Rep</span>
                    <span className="text-indigo-400 font-bold">+{selectedJobRepPerDay} REP</span>
                  </div>
                </div>

                {/* Training perks (ticking attributes) */}
                {(selectedJobStrPerDay > 0 || selectedJobAgiPerDay > 0 || selectedJobIntPerDay > 0) && (
                  <div className="bg-wood/10 p-2 border border-leather/10 rounded text-[11px] text-parchment">
                    <span className="text-[10px] text-parchment/40 block mb-1 uppercase tracking-wide">Attributes Earned:</span>
                    <div className="space-y-1">
                      {selectedJobStrPerDay > 0 && <div className="flex justify-between"><span>💪 Strength Gain:</span><span className="font-bold">+{selectedJobStrPerDay}/day</span></div>}
                      {selectedJobAgiPerDay > 0 && <div className="flex justify-between"><span>🎯 Agility Gain:</span><span className="font-bold">+{selectedJobAgiPerDay}/day</span></div>}
                      {selectedJobIntPerDay > 0 && <div className="flex justify-between"><span>🧠 Intelligence Gain:</span><span className="font-bold">+{selectedJobIntPerDay}/day</span></div>}
                    </div>
                  </div>
                )}
              </div>

              {/* Requirements verification */}
              <div className="border-t border-leather/20 pt-3">
                <span className="font-bold text-gold/80 block text-xs uppercase tracking-wider mb-2">
                  Requirements:
                </span>
                <div className="space-y-1.5 text-xs text-parchment/90">
                  {reqSTR > 0 && (
                    <div className="flex justify-between">
                      <span>💪 Strength:</span>
                      <span className={(charStrength >= reqSTR) ? "text-green-500 font-bold" : "text-red-500 font-bold"}>
                        {formatValue(activeCharacter?.strength)} / {formatValue(selectedJob?.minSTR)}
                      </span>
                    </div>
                  )}
                  {reqAGI > 0 && (
                    <div className="flex justify-between">
                      <span>🎯 Agility:</span>
                      <span className={(charAgility >= reqAGI) ? "text-green-500 font-bold" : "text-red-500 font-bold"}>
                        {formatValue(activeCharacter?.agility)} / {formatValue(selectedJob?.minAGI)}
                      </span>
                    </div>
                  )}
                  {reqINT > 0 && (
                    <div className="flex justify-between">
                      <span>🧠 Intelligence:</span>
                      <span className={(charIntelligence >= reqINT) ? "text-green-500 font-bold" : "text-red-500 font-bold"}>
                        {formatValue(activeCharacter?.intelligence)} / {formatValue(selectedJob?.minINT)}
                      </span>
                    </div>
                  )}
                  {reqREP > 0 && (
                    <div className="flex justify-between">
                      <span>👑 Reputation:</span>
                      <span className={(charReputation >= reqREP) ? "text-green-500 font-bold" : "text-red-500 font-bold"}>
                        {formatValue(activeCharacter?.reputation)} / {formatValue(selectedJob?.minREP)}
                      </span>
                    </div>
                  )}
                  {reqSTR === 0 && reqAGI === 0 && reqINT === 0 && reqREP === 0 && (
                    <div className="text-wood/40 italic">None (Open to all recruits)</div>
                  )}
                </div>
              </div>
            </div>

            <button
              onClick={handleApplyForJob}
              disabled={
                isApplying ||
                !isConnected ||
                (charStrength < reqSTR) ||
                (charAgility < reqAGI) ||
                (charIntelligence < reqINT) ||
                (charReputation < reqREP)
              }
              className="mt-6 w-full bg-gold hover:bg-parchment text-wood py-2.5 font-bold uppercase tracking-widest text-xs transition-colors cursor-pointer shadow-lg disabled:opacity-30 disabled:cursor-not-allowed border-2 border-gold"
            >
              {isApplying ? "Submitting application..." : "Apply for Job"}
            </button>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-wood/40 italic text-center text-xs py-8">
            No Job Selected. Click a job from the market to view requirements and details.
          </div>
        )}
      </div>

      {/* MIDDLE COLUMN: Main Board Panel (Parchment Styled - Light Theme) */}
      <div className="w-full lg:w-2/4 bg-parchment text-wood p-6 shadow-xl border-4 border-leather flex flex-col relative h-[600px] lg:h-full min-h-0">
        {/* Medieval details corners */}
        <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-leather/40"></div>
        <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-leather/40"></div>
        <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-leather/40"></div>
        <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-leather/40"></div>

        {/* Tab Headers */}
        <div className="flex border-b border-leather/30 pb-3 mb-4 font-serif text-sm lg:text-base gap-2 shrink-0 overflow-x-auto whitespace-nowrap">
          <button
            onClick={() => setActiveTab('market')}
            className={`px-4 py-1.5 border-2 transition-all cursor-pointer ${activeTab === 'market'
              ? 'bg-leather text-parchment border-gold font-bold'
              : 'border-transparent text-wood/70 hover:text-leather hover:bg-wood/10'
              }`}
          >
            Job Market
          </button>
          <button
            onClick={() => setActiveTab('hirer')}
            className={`px-4 py-1.5 border-2 transition-all cursor-pointer ${activeTab === 'hirer'
              ? 'bg-leather text-parchment border-gold font-bold'
              : 'border-transparent text-wood/70 hover:text-leather hover:bg-wood/10'
              }`}
          >
            Hirer Console
          </button>
          <button
            onClick={() => setActiveTab('applications')}
            className={`px-4 py-1.5 border-2 transition-all cursor-pointer ${activeTab === 'applications'
              ? 'bg-leather text-parchment border-gold font-bold'
              : 'border-transparent text-wood/70 hover:text-leather hover:bg-wood/10'
              }`}
          >
            My Applications
          </button>
        </div>

        {/* Tab Content Components with Scroll */}
        <div className="flex-1 overflow-y-auto custom-scrollbar min-h-0 pr-2 pb-2">
          {activeTab === 'market' && (
            <JobMarketTab onSelectJob={setSelectedJob} selectedJobId={selectedJob?._id || selectedJob?.id} />
          )}
          {activeTab === 'hirer' && (
            <HirerConsoleTab activeCharacter={activeCharacter} />
          )}
          {activeTab === 'applications' && (
            <MyApplicationsTab activeCharacter={activeCharacter} onSelectJob={setSelectedJob} selectedJobId={selectedJob?._id || selectedJob?.id} />
          )}
        </div>
      </div>

      {/* RIGHT COLUMN: Stream Portal & Consolidated Receipt (Torn Ledger Styled) */}
      <div className="w-full lg:w-1/4 bg-parchment text-wood p-5 shadow-2xl border-4 border-leather flex flex-col h-fit lg:h-full overflow-y-auto custom-scrollbar relative shrink-0">
        {/* Medieval details corners */}
        <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-leather/40"></div>
        <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-leather/40"></div>
        <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-leather/40"></div>
        <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-leather/40"></div>

        <div className="text-center font-serif text-xl font-bold tracking-widest uppercase border-b-2 border-leather/30 pb-2 mb-4 text-leather">
          📜 ACTIVE LEDGER
        </div>

        {activeJobs.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-wood/50 italic text-center text-xs py-12">
            No active contracts found. Apply for jobs in the guild board to start earning.
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Scrollable Receipt Items */}
            <div className="space-y-4 flex-1 min-h-0 overflow-y-auto pr-1">
              {activeJobs.map((job) => {
                return (
                  <div key={job.id} className="bg-wood/5 border-2 border-leather/20 p-3 rounded shadow-sm relative overflow-hidden">
                    {/* Torn receipt top decoration */}
                    <div className="absolute top-0 left-0 right-0 h-1 bg-leather/10 flex justify-between px-1">
                      {Array.from({ length: 15 }).map((_, i) => (
                        <span key={i} className="w-1.5 h-1.5 bg-parchment rounded-full -mt-0.5"></span>
                      ))}
                    </div>

                    <h4 className="font-serif font-bold text-xs text-leather uppercase tracking-wide border-b border-leather/15 pb-1 mt-1.5 mb-2 truncate">
                      💼 {job.title}
                    </h4>

                    {/* Pending streams breakdown */}
                    <div className="space-y-1.5 font-mono text-[11px] text-wood/80">
                      <div className="flex justify-between items-center">
                        <span>Groschen:</span>
                        <span ref={el => setJobRef(job.id, 'groschen', el)} className="font-bold text-yellow-800 tracking-wider">Loading...</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span>Reputation:</span>
                        <span ref={el => setJobRef(job.id, 'reputation', el)} className="font-bold text-indigo-800 tracking-wider">Loading...</span>
                      </div>

                    {/* Stats increases if present */}
                      {(job.strPerSecond > 0 || job.agiPerSecond > 0 || job.intPerSecond > 0) && (
                        <div className="border-t border-leather/10 pt-1 mt-1 space-y-1 text-wood/60 text-[10px]">
                          {job.strPerSecond > 0 && (
                            <div className="flex justify-between">
                              <span>💪 Strength:</span>
                              <span ref={el => setJobRef(job.id, 'strength', el)} className="font-bold text-wood">Loading...</span>
                            </div>
                          )}
                          {job.agiPerSecond > 0 && (
                            <div className="flex justify-between">
                              <span>🎯 Agility:</span>
                              <span ref={el => setJobRef(job.id, 'agility', el)} className="font-bold text-wood">Loading...</span>
                            </div>
                          )}
                          {job.intPerSecond > 0 && (
                            <div className="flex justify-between">
                              <span>🧠 Intelligence:</span>
                              <span ref={el => setJobRef(job.id, 'intelligence', el)} className="font-bold text-wood">Loading...</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    
                    {/* Individual Claim Button */}
                    <button
                      onClick={() => handleClaimJob(job.jobId)}
                      disabled={isClaiming || !isConnected}
                      className="mt-3 w-full bg-wood hover:bg-leather text-parchment py-1.5 font-serif text-[10px] uppercase tracking-widest rounded transition-colors disabled:opacity-50"
                    >
                      {isClaiming ? "Claiming..." : "Claim"}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Receipt Summary Total (Torn ledger separator) */}
            <div className="border-t-2 border-dashed border-leather/40 pt-4 mt-4 bg-wood/5 p-3.5 border-2 border-leather/30 rounded">
              <h5 className="font-serif text-[11px] uppercase tracking-wider text-leather font-bold mb-2">
                Total Accrued Balance
              </h5>

              <div className="space-y-1.5 font-mono text-xs border-b border-leather/25 pb-2 mb-3">
                <div className="flex justify-between text-yellow-800 font-bold text-sm">
                  <span>Total Groschen:</span>
                  <span ref={el => { totalsRefs.current.groschen = el; }}>Loading...</span>
                </div>
                <div className="flex justify-between text-indigo-900 font-semibold">
                  <span>Total Reputation:</span>
                  <span ref={el => { totalsRefs.current.reputation = el; }}>Loading...</span>
                </div>
                {(activeJobs.some(j => j.strPerSecond > 0) || activeJobs.some(j => j.agiPerSecond > 0) || activeJobs.some(j => j.intPerSecond > 0)) && (
                  <div className="space-y-1 text-[10px] text-wood/70 border-t border-leather/10 pt-1.5 mt-1.5">
                    {activeJobs.some(j => j.strPerSecond > 0) && (
                      <div className="flex justify-between">
                        <span>💪 Strength Gain:</span>
                        <span ref={el => { totalsRefs.current.strength = el; }} className="font-bold text-wood">Loading...</span>
                      </div>
                    )}
                    {activeJobs.some(j => j.agiPerSecond > 0) && (
                      <div className="flex justify-between">
                        <span>🎯 Agility Gain:</span>
                        <span ref={el => { totalsRefs.current.agility = el; }} className="font-bold text-wood">Loading...</span>
                      </div>
                    )}
                    {activeJobs.some(j => j.intPerSecond > 0) && (
                      <div className="flex justify-between">
                        <span>🧠 Intelligence Gain:</span>
                        <span ref={el => { totalsRefs.current.intelligence = el; }} className="font-bold text-wood">Loading...</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Consolidated Claim Action */}
              <button
                onClick={handleCastOut}
                disabled={!isConnected || isClaiming || activeJobs.length === 0}
                className="w-full bg-leather hover:bg-gold text-parchment hover:text-wood py-2.5 font-serif font-bold uppercase tracking-widest text-[11px] transition-all cursor-pointer shadow-md border-2 border-leather hover:border-gold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isClaiming ? "Casting Out..." : "⚡ Cast Out (Claim All)"}
              </button>
              {!isConnected && (
                <span className="text-[9px] text-red-700 italic mt-1 block text-center">
                  Connect wallet to cast out balances.
                </span>
              )}
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
