import React, { useEffect, useState } from 'react';
import { useAccount, useChainId } from 'wagmi';
import { readContract } from '@wagmi/core';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { config } from './config';
import Header from './components/Header';
import Dashboard from './pages/Dashboard';
import MintCharacter from './pages/MintCharacter';
import Marketplace from './pages/Marketplace';
import Shop from './pages/Shop';
import Governor from './pages/Governor';
import JobBoard from './pages/JobBoard';
import { ADDRESSES } from './constants/addresses';
import { characterNFTABI } from './constants/abis';
import { DecimalProvider } from './context/DecimalContext';
import DecimalSelector from './components/DecimalSelector';

function App() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const [activeCharacter, setActiveCharacter] = useState(null);
  const [ownedCharacters, setOwnedCharacters] = useState([]);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [allRoles, setAllRoles] = useState([]);

  // Fetch all roles dynamically from database on load
  useEffect(() => {
    fetch('http://localhost:5000/api/roles')
      .then(res => res.json())
      .then(data => {
        setAllRoles(data || []);
      })
      .catch(err => console.error("Failed to load roles from backend:", err));
  }, []);

  // Fetch from Alchemy when the App loads, address changes, chainId changes, or refresh is triggered!
  useEffect(() => {
    async function checkMyTokens() {
      if (!address || !chainId || !ADDRESSES[chainId]) {
        setOwnedCharacters([]);
        setActiveCharacter(null);
        return;
      }

      const apiKey = import.meta.env.VITE_SEPOLIA_APIKEY;
      const characterNFT = ADDRESSES[chainId].CHARACTER_NFT;

      const alchemyNetwork = chainId === 421614 ? 'arb-sepolia' : 'eth-sepolia';
      const url = `https://${alchemyNetwork}.g.alchemy.com/nft/v3/${apiKey}/getNFTsForOwner?owner=${address}&contractAddresses[]=${characterNFT}&withMetadata=true`;

      try {
        console.log(`Fetching your Characters from Alchemy (${alchemyNetwork})...`);
        const response = await fetch(url);
        const data = await response.json();

        if (data.ownedNfts && data.ownedNfts.length > 0) {

          // Fetch the exact on-chain name and role for each token since Alchemy doesn't have tokenURI metadata
          const enrichedCharacters = await Promise.all(data.ownedNfts.map(async (nft) => {
            try {
              const charData = await readContract(config, {
                address: characterNFT,
                abi: characterNFTABI,
                functionName: 'characters',
                args: [nft.tokenId]
              });
              const tbaAddress = await readContract(config, {
                address: characterNFT,
                abi: characterNFTABI,
                functionName: 'tokenBoundAccount',
                args: [nft.tokenId]
              });

              // Fetch stats from the backend REST API
              let roles = ['CITIZEN'];
              let strength = "0";
              let agility = "0";
              let intelligence = "0";
              let playerAddress = address;
              try {
                const dbRes = await fetch(`http://localhost:5000/api/characters/${tbaAddress.toLowerCase()}`);
                if (dbRes.ok) {
                  const dbChar = await dbRes.json();
                  if (dbChar) {
                    roles = dbChar.roles || roles;
                    strength = dbChar.strength || "0";
                    agility = dbChar.agility || "0";
                    intelligence = dbChar.intelligence || "0";
                    playerAddress = dbChar.playerAddress || playerAddress;
                  }
                }
              } catch (dbErr) {
                console.warn("Could not fetch character stats from backend:", dbErr.message);
              }

              // Fetch reputation from smart contract
              let reputation = "0";
              try {
                const repBalance = await readContract(config, {
                  address: ADDRESSES[chainId].REPUTATION_TOKEN,
                  abi: [{
                    "inputs": [{ "internalType": "address", "name": "account", "type": "address" }],
                    "name": "balanceOf",
                    "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }],
                    "stateMutability": "view",
                    "type": "function"
                  }],
                  functionName: 'balanceOf',
                  args: [tbaAddress]
                });
                reputation = repBalance.toString();
              } catch (repErr) {
                console.warn("Could not fetch reputation:", repErr.message);
              }

              return {
                ...nft,
                onChainName: charData,
                tbaAddress: tbaAddress,
                playerAddress: playerAddress,
                roles: roles,
                strength: strength,
                agility: agility,
                intelligence: intelligence,
                reputation: reputation
              };
            } catch (err) {
              console.error("Failed to read on-chain data for token", nft.tokenId);
              return { ...nft, onChainName: "Unknown", tbaAddress: "Unknown", playerAddress: address, roles: ['CITIZEN'], strength: "0", agility: "0", intelligence: "0", reputation: "0" };
            }
          }));

          console.log("🔥 SUCCESS! Found characters:", enrichedCharacters);
          setOwnedCharacters(enrichedCharacters);

          // If we don't have an active character, or the active character is no longer owned, set a default
          if (!activeCharacter || !enrichedCharacters.find(c => c.tokenId === activeCharacter.tokenId)) {
            setActiveCharacter(enrichedCharacters[enrichedCharacters.length - 1]); // Set to the newest one
          }
        } else {
          console.log("❌ No Characters found for this address.");
          setOwnedCharacters([]);
          setActiveCharacter(null);
        }
      } catch (error) {
        console.error("Alchemy API Error:", error);
      }
    }

    checkMyTokens();
  }, [address, refreshTrigger]);

  const triggerRefresh = () => setRefreshTrigger(prev => prev + 1);

  return (
    <DecimalProvider>
      <BrowserRouter>
        <div className="min-h-screen lg:h-screen flex flex-col text-parchment font-sans relative">
          <Header />
          <DecimalSelector />
          <main className="flex-1 lg:min-h-0 overflow-y-auto lg:overflow-hidden flex flex-col p-4 lg:p-8">
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route
              path="/dashboard"
              element={
                <Dashboard
                  ownedCharacters={ownedCharacters}
                  activeCharacter={activeCharacter}
                  setActiveCharacter={setActiveCharacter}
                />
              }
            />
            <Route path="/market" element={<Marketplace activeCharacter={activeCharacter} allRoles={allRoles} />} />
            <Route path="/shop" element={<Shop activeCharacter={activeCharacter} allRoles={allRoles} />} />
            <Route path="/jobs" element={<JobBoard activeCharacter={activeCharacter} allRoles={allRoles} />} />
            <Route path="/governor" element={<Governor activeCharacter={activeCharacter} />} />
            <Route
              path="/create"
              element={
                isConnected ? (
                  <MintCharacter triggerRefresh={triggerRefresh} />
                ) : (
                  <Navigate to="/dashboard" replace />
                )
              }
            />
          </Routes>
        </main>
      </div>
      </BrowserRouter>
    </DecimalProvider>
  );
}

export default App;
