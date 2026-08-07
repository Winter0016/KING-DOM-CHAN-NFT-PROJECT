import React, { useState, useEffect } from 'react';
import { useWriteContract, useWaitForTransactionReceipt, useChainId, usePublicClient, useAccount } from 'wagmi';
import { decodeErrorResult } from 'viem';
import { useNavigate } from 'react-router-dom';
import { characterNFTABI } from '../constants/abis';
import { ADDRESSES } from '../constants/addresses';

export default function MintCharacter({ triggerRefresh }) {
  const [characterName, setCharacterName] = useState("");
  const [simulationError, setSimulationError] = useState("");
  const navigate = useNavigate();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { address } = useAccount();

  const { data: hash, error, isPending, writeContract } = useWriteContract();

  const { isLoading: isConfirming, isSuccess: isConfirmed } =
    useWaitForTransactionReceipt({
      hash,
    });

  const handleMint = async (e) => {
    e.preventDefault();
    if (!characterName) return;
    setSimulationError("");

    try {
      await publicClient.simulateContract({
        address: ADDRESSES[chainId]?.CHARACTER_NFT,
        abi: characterNFTABI,
        functionName: 'mint',
        args: [characterName],
        account: address
      });

      writeContract({
        address: ADDRESSES[chainId]?.CHARACTER_NFT,
        abi: characterNFTABI,
        functionName: 'mint',
        args: [characterName],
      });
    } catch (simErr) {
      console.error("Simulation failed:", simErr);
      let revertReason = simErr.metaMessages?.[0] || simErr.details || (simErr.cause && simErr.cause.reason) || simErr.shortMessage || simErr.message;
      let rawHex = null;
      if (simErr.walk) {
        const walked = simErr.walk(e => typeof e.data === 'string' || (e.data && typeof e.data.data === 'string'));
        if (walked) rawHex = typeof walked.data === 'string' ? walked.data : walked.data?.data;
      }
      if (!rawHex && typeof simErr.cause?.data === 'string') rawHex = simErr.cause.data;
      if (!rawHex && typeof simErr.cause?.data?.data === 'string') rawHex = simErr.cause.data.data;
      if (!rawHex && typeof simErr.data === 'string') rawHex = simErr.data;

      if (typeof rawHex === 'string' && rawHex.startsWith('0x')) {
        try {
          const decoded = decodeErrorResult({
            abi: characterNFTABI,
            data: rawHex
          });
          const errorName = decoded.errorName || 'CustomError';
          const errorArgs = decoded.args ? decoded.args.map(a => a.toString()).join(', ') : '';
          revertReason = `${errorName}(${errorArgs})`;
        } catch (decodeErr) {
          console.error("Failed to decode custom error:", decodeErr);
        }
      }
      setSimulationError(revertReason);
    }
  };

  // Redirect back to Dashboard when minting is confirmed
  useEffect(() => {
    if (isConfirmed) {
      triggerRefresh();
      // Short delay to let the alchemy API catch up or just redirect
      setTimeout(() => {
        navigate("/dashboard");
      }, 2000);
    }
  }, [isConfirmed, navigate]);

  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="bg-parchment p-8 lg:p-12 shadow-2xl border-4 border-leather max-w-lg w-full relative">
        {/* Simple decorative corner borders */}
        <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-gold"></div>
        <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-gold"></div>
        <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-gold"></div>
        <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-gold"></div>

        <h2 className="text-4xl font-serif text-wood text-center mb-6 font-bold uppercase tracking-widest">
          Forge Your Legacy
        </h2>

        <p className="text-wood/80 text-center italic mb-8">
          "Every peasant has a name before they become a king. What is yours?"
        </p>

        <form onSubmit={handleMint} className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            <label className="text-wood font-bold uppercase tracking-wider text-sm">
              Character Name
            </label>
            <input
              type="text"
              value={characterName}
              onChange={(e) => setCharacterName(e.target.value)}
              placeholder="e.g. Levi Ackerman"
              className="bg-transparent border-b-2 border-leather py-2 px-1 text-xl text-wood focus:outline-none focus:border-gold placeholder-wood/40 transition-colors"
              disabled={isPending || isConfirming || isConfirmed}
              required
            />
          </div>

          <button
            type="submit"
            disabled={isPending || isConfirming || isConfirmed || !characterName}
            className={`mt-4 py-3 px-6 font-bold uppercase tracking-wider transition-all border-2
              ${(isPending || isConfirming || isConfirmed)
                ? 'bg-leather/50 text-parchment/50 border-transparent cursor-not-allowed'
                : 'bg-wood text-gold border-gold hover:bg-gold hover:text-wood'}`}
          >
            {isPending ? 'Signing Decree...' :
              isConfirming ? 'Forging Character...' :
                isConfirmed ? 'Legacy Forged!' :
                  'Mint Character'}
          </button>
        </form>

        {(error || simulationError) && (
          <div className="mt-4 p-3 bg-red-900/10 border border-red-900 text-red-900 text-sm text-center">
            Failed to mint: {simulationError || error?.shortMessage || error?.message}
          </div>
        )}
      </div>
    </div>
  );
}
