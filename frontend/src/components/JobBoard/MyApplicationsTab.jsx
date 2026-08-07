import React, { useState, useEffect } from 'react';
import { useAccount } from 'wagmi';
import { useDecimal } from '../../context/DecimalContext';

export default function MyApplicationsTab({ activeCharacter, onSelectJob, selectedJobId }) {
  const { formatValue } = useDecimal();
  const { address, isConnected } = useAccount();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchMyApplications = async () => {
      if (!isConnected || !address || !activeCharacter) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`http://localhost:5000/api/jobs/my-applications/${activeCharacter.tbaAddress}`);
        if (!res.ok) throw new Error('Failed to fetch applications');
        const data = await res.json();
        setApplications(data.jobs || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchMyApplications();
  }, [address, isConnected, activeCharacter]);

  if (!isConnected) {
    return (
      <div className="p-4 text-center text-leather/60 font-sans italic text-sm border-2 border-leather/30 m-4 bg-wood/5">
        Please connect your wallet to view your job applications.
      </div>
    );
  }

  if (!activeCharacter) {
    return (
      <div className="p-4 text-center text-leather/60 font-sans italic text-sm border-2 border-leather/30 m-4 bg-wood/5">
        Please mint or select an active character to view your applications.
      </div>
    );
  }

  if (loading) {
    return <div className="p-4 text-center font-sans text-leather/60 italic text-sm">Loading applications...</div>;
  }

  if (error) {
    return <div className="p-4 text-center font-sans text-red-700/80 bg-red-50/50 border border-red-200/50 m-4 text-sm">{error}</div>;
  }

  if (applications.length === 0) {
    return (
      <div className="p-6 text-center text-leather/50 font-sans italic text-sm bg-wood/5 m-4 border border-leather/20 shadow-inner">
        You haven't applied to any jobs yet! Browse the Job Market to find opportunities.
      </div>
    );
  }

  return (
    <div className="p-3">
      <div className="flex justify-between items-end mb-3 pb-2 border-b border-leather/20 px-2">
        <div>
          <h2 className="font-serif text-xl text-leather drop-shadow-sm flex items-center gap-2">
            <span className="text-xl">📜</span> My Sent Applications
          </h2>
          <p className="text-leather/60 text-sm font-sans uppercase tracking-widest mt-1 font-semibold">
            Track your questing journey
          </p>
        </div>
        <div className="text-leather/50 text-xs font-mono bg-wood/5 px-2 py-1 border border-leather/10">
          Total Applied: {applications.length}
        </div>
      </div>

      <div className="space-y-3 px-1 h-[calc(100vh-230px)] overflow-y-auto custom-scrollbar pr-2 pb-10">
        {applications.map((job) => {
          // Find the specific application block for this character to get its status
          const myApp = job.applicants?.find(a => a.applicantTba.toLowerCase() === activeCharacter.tbaAddress.toLowerCase());
          const status = myApp ? myApp.status : 'PENDING';

          let statusBadge = 'bg-yellow-50 text-yellow-800 border-yellow-200';
          if (status === 'ACCEPTED') statusBadge = 'bg-emerald-50 text-emerald-800 border-emerald-200';
          if (status === 'REJECTED') statusBadge = 'bg-red-50 text-red-800 border-red-200';

          return (
            <div
              key={job._id}
              onClick={() => onSelectJob(job)}
              className={`border-2 p-3 transition-all cursor-pointer shadow-sm flex flex-col group ${selectedJobId === job._id
                ? 'border-gold bg-parchment shadow-md scale-[1.01] z-10'
                : 'border-leather/30 bg-parchment/70 hover:border-leather hover:bg-parchment hover:shadow-md'
                }`}
            >
              <div className="flex justify-between items-start mb-2">
                <div className="flex-1 min-w-0 pr-4">
                  <h3 className="font-sans font-bold text-lg text-leather truncate drop-shadow-sm group-hover:text-gold transition-colors">
                    {job.title} <span className="text-leather/40 text-xs font-sans tracking-widest">(ID: {job.jobId || 'Draft'})</span>
                  </h3>
                  <div className="flex flex-wrap gap-3 items-center bg-wood/10 rounded px-3 py-2 border border-leather/20 text-xs md:text-sm">
                    <span className="text-yellow-600 font-bold whitespace-nowrap">
                      💰 {formatValue(job.groschenPerDay)} GRO/DAY
                    </span>
                    <span className="text-indigo-500 font-bold whitespace-nowrap">
                      🌟 {formatValue(job.repPerDay)} REP/DAY
                    </span>
                    {parseFloat(job.strPerDay) > 0 && (
                      <span className="flex items-center gap-1 text-red-700/80 whitespace-nowrap" title="Strength Gain">
                        ⚔️ {formatValue(job.strPerDay)} STR/DAY
                      </span>
                    )}
                    {parseFloat(job.agiPerDay) > 0 && (
                      <span className="flex items-center gap-1 text-green-700/80 whitespace-nowrap" title="Agility Gain">
                        🍃 {formatValue(job.agiPerDay)} AGI/DAY
                      </span>
                    )}
                    {parseFloat(job.intPerDay) > 0 && (
                      <span className="flex items-center gap-1 text-blue-700/80 whitespace-nowrap" title="Intelligence Gain">
                        🔮 {formatValue(job.intPerDay)} INT/DAY
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <div className={`px-2 py-0.5 text-[11px] font-sans font-bold uppercase tracking-widest border shadow-sm ${statusBadge}`}>
                    {status}
                  </div>
                  {job.status !== 'ACTIVE' && (
                    <span className="text-[11px] font-sans uppercase tracking-widest bg-zinc-100 text-zinc-500 px-1.5 border border-zinc-200">
                      {job.status}
                    </span>
                  )}
                </div>
              </div>

              {/* Requirement Tags */}
              <div className="flex gap-1.5 mt-2 flex-wrap items-center">
                {(parseFloat(job.minSTR) > 0 || parseFloat(job.minAGI) > 0 || parseFloat(job.minINT) > 0 || parseFloat(job.minREP) > 0) && (
                  <div className="flex flex-wrap gap-2 mb-2">
                    {parseFloat(job.minSTR) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-red-50 text-red-700 px-1.5 py-0.5 border border-red-200/50">STR {formatValue(job.minSTR)}</span>}
                    {parseFloat(job.minAGI) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-green-50 text-green-700 px-1.5 py-0.5 border border-green-200/50">AGI {formatValue(job.minAGI)}</span>}
                    {parseFloat(job.minINT) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-blue-50 text-blue-700 px-1.5 py-0.5 border border-blue-200/50">INT {formatValue(job.minINT)}</span>}
                    {parseFloat(job.minREP) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-amber-50 text-amber-700 px-1.5 py-0.5 border border-amber-200/50">REP {formatValue(job.minREP)}</span>}
                  </div>
                )}{parseFloat(job.minSTR) === 0 && parseFloat(job.minAGI) === 0 && parseFloat(job.minINT) === 0 && parseFloat(job.minREP) === 0 && (
                  <span className="text-[11px] font-sans uppercase tracking-widest bg-wood/5 text-leather/40 px-1.5 py-0.5 border border-leather/10">No Stat Reqs</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
