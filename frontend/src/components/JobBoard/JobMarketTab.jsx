import React, { useState, useEffect } from 'react';
import { useDecimal } from '../../context/DecimalContext';

export default function JobMarketTab({ onSelectJob, selectedJobId }) {
  const { formatValue } = useDecimal();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchActiveJobs = async () => {
    try {
      setLoading(true);
      const res = await fetch(`http://localhost:5000/api/jobs`).then(r => r.json());
      if (res.success) {
        setJobs(res.jobs || []);
      }
    } catch (err) {
      console.error("Error fetching active jobs:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchActiveJobs();
  }, []);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto space-y-3 pr-1 custom-scrollbar">
      {loading ? (
        <div className="flex-1 flex items-center justify-center text-wood/50 italic text-xs py-8">
          🛡️ Loading active contracts from the guild board...
        </div>
      ) : jobs.length === 0 ? (
        <div className="flex-1 flex items-center justify-center text-wood/40 italic text-xs py-8">
          No active contract postings found. Check back later!
        </div>
      ) : (
        jobs.map((job) => {
          const isSelected = selectedJobId === job._id || selectedJobId === job.id;

          // Parse all values using formatValue
          const dailyWage = formatValue(job.groschenPerDay);
          const dailyRep = formatValue(job.repPerDay);
          const strGain = formatValue(job.strPerDay);
          const agiGain = formatValue(job.agiPerDay);
          const intGain = formatValue(job.intPerDay);

          const minSTR = formatValue(job.minSTR);
          const minAGI = formatValue(job.minAGI);
          const minINT = formatValue(job.minINT);
          const minREP = formatValue(job.minREP);

          return (
            <div
              key={job._id}
              onClick={() => onSelectJob(job)}
              className={`p-4 border-2 rounded cursor-pointer transition-all duration-150 relative ${isSelected
                ? 'border-gold bg-wood/15 shadow-inner'
                : 'border-leather/30 bg-wood/5 hover:border-leather/60 hover:bg-wood/10'
                }`}
            >
              {/* Header */}
              <div className="flex justify-between items-start gap-2 mb-2">
                <div>
                  <h4 className="font-bold text-base text-leather tracking-wide">
                    {job.title} {job.jobId ? `(ID: #${job.jobId})` : ""}
                  </h4>
                  <p className="text-sm font-semibold text-leather uppercase mt-0.5 break-all">
                    HR: {job.creatorName}
                    <span className="block text-sm lowercase text-wood/40 mt-0.5">
                      ({job.creatorTba})
                    </span>
                  </p>
                </div>
                <span className="text-sm bg-leather/10 text-leather px-2 py-0.5 border border-leather/20 rounded uppercase tracking-wider font-bold">
                  {job.status}
                </span>
              </div>

              {/* Description preview */}
              <p className="text-sm text-wood/75 font-sans my-2 line-clamp-2">
                "{job.description}"
              </p>

              {/* Income Preview Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono text-wood/80 border-t border-b border-leather/20 py-2 my-2">
                <div>
                  <span className="text-xs text-wood/50 block uppercase tracking-wide">Wage/day</span>
                  <span className="font-bold text-yellow-800">{dailyWage}g</span>
                </div>
                <div>
                  <span className="text-xs text-wood/50 block uppercase tracking-wide">Rep/day</span>
                  <span className="font-bold text-indigo-900">+{dailyRep}REP</span>
                </div>
                {(parseFloat(strGain) > 0 || parseFloat(agiGain) > 0 || parseFloat(intGain) > 0) ? (
                  <div className="col-span-2 flex gap-3 border-l border-leather/10 pl-3">
                    {parseFloat(strGain) > 0 && (
                      <div>
                        <span className="text-xs text-wood/50 block uppercase tracking-wide">STR/day</span>
                        <span className="text-red-700/80 font-bold">+{strGain}</span>
                      </div>
                    )}
                    {parseFloat(agiGain) > 0 && (
                      <div>
                        <span className="text-xs text-wood/50 block uppercase tracking-wide">AGI/day</span>
                        <span className="text-green-700/80 font-bold">+{agiGain}</span>
                      </div>
                    )}
                    {parseFloat(intGain) > 0 && (
                      <div>
                        <span className="text-xs text-wood/50 block uppercase tracking-wide">INT/day</span>
                        <span className="text-blue-700/80 font-bold">+{intGain}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="col-span-2 text-xs text-wood/40 flex items-center justify-center">
                    No stat training benefits
                  </div>
                )}
              </div>

              {/* Min Requirements list */}
              <div className="flex flex-wrap gap-2 text-[10px] text-wood/70 font-sans">
                <span className=" font-bold text-leather/85 block w-full text-sm uppercase tracking-wider mb-0.5">
                  Minimum Requirements:
                </span>
                {parseFloat(minSTR) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-red-50 text-red-700 px-1.5 py-0.5 border border-red-200/50">STR {minSTR}</span>}
                {parseFloat(minAGI) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-green-50 text-green-700 px-1.5 py-0.5 border border-green-200/50">AGI {minAGI}</span>}
                {parseFloat(minINT) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-blue-50 text-blue-700 px-1.5 py-0.5 border border-blue-200/50">INT {minINT}</span>}
                {parseFloat(minREP) > 0 && <span className="text-[11px] font-sans uppercase tracking-widest bg-amber-50 text-amber-700 px-1.5 py-0.5 border border-amber-200/50">REP {minREP}</span>}
                {parseFloat(minSTR) === 0 && parseFloat(minAGI) === 0 && parseFloat(minINT) === 0 && parseFloat(minREP) === 0 && (
                  <span className="text-[11px] font-sans uppercase tracking-widest bg-wood/5 text-leather/40 px-1.5 py-0.5 border border-leather/10">No Stat Reqs</span>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
