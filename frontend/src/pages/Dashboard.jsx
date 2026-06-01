import React, { useState } from 'react';
import { useAccount, useReadContract, useChainId } from 'wagmi';
import { formatEther } from 'viem';
import { ADDRESSES } from '../constants/addresses';
import { groschenTokenABI } from '../constants/abis';

const MOCK_INVENTORY = [
  {
    id: 1,
    name: "Shortsword",
    type: "Weapon - Sword",
    merchant: "Sir Peter",
    description: "A simple but reliable steel shortsword. It lacks the reach of a longsword but is much faster and easier to handle in tight spaces.",
    stats: { "Min. Streg": 10, "Min. Agil": 15, "Stab attack": 10, "Slash attack": 15, "Blunt attack": 5, "Durability": 45, "Weight": "3.5" },
    amount: 1, power: 145, condition: "88%", value: "350g", icon: "🗡️"
  },
  {
    id: 2,
    name: "Leather Tunic",
    type: "Armor - Body",
    merchant: "Armorer Tobias",
    description: "A hardened leather tunic. Offers basic protection against slashes but does little against blunt force or direct stabs.",
    stats: { "Min. Streg": 12, "Min. Agil": 8, "Stab defence": 15, "Slash defence": 25, "Blunt defence": 10, "Durability": 30, "Weight": "5.0" },
    amount: 1, power: 0, condition: "95%", value: "120g", icon: "🥼"
  },
  { id: 3, name: "Steel Shield", amount: 1, power: 0, condition: "82%", value: "480g", icon: "🛡️" },
  { id: 4, name: "Dried Apple", amount: 15, power: 0, condition: "100%", value: "2g", icon: "🍎" },
  { id: 5, name: "Mana Potion", amount: 8, power: 0, condition: "100%", value: "45g", icon: "🧪" },
  { id: 6, name: "Iron Mace", amount: 1, power: 180, condition: "75%", value: "400g", icon: "🔨" },
  { id: 7, name: "Chainmail", amount: 1, power: 0, condition: "60%", value: "850g", icon: "⛓️" },
  { id: 8, name: "Healing Herb", amount: 24, power: 0, condition: "100%", value: "1g", icon: "🌿" },
  { id: 9, name: "Bandage", amount: 5, power: 0, condition: "100%", value: "5g", icon: "🩹" },
  { id: 10, name: "Rusty Helmet", amount: 1, power: 0, condition: "32%", value: "15g", icon: "🪖" },
  { id: 11, name: "Silver Ring", amount: 1, power: 0, condition: "100%", value: "500g", icon: "💍" },
  { id: 12, name: "Torch", amount: 3, power: 0, condition: "100%", value: "10g", icon: "🔥" },
];

export default function Dashboard({ ownedCharacters = [], activeCharacter = null, setActiveCharacter }) {
  const { isConnected } = useAccount();
  const chainId = useChainId();
  const [selectedItem, setSelectedItem] = useState(MOCK_INVENTORY[0]);

  const currentInventory = (isConnected && activeCharacter) ? MOCK_INVENTORY : [];
  const displayItem = (isConnected && activeCharacter) ? selectedItem : null;

  // Fetch roles dynamically from backend-enriched activeCharacter
  const roleAttr = (activeCharacter && activeCharacter.roles && activeCharacter.roles.length > 0)
    ? activeCharacter.roles.join(', ')
    : "Citizen";

  // Fetch Groschen balance of the Token Bound Account (TBA)
  const { data: groschenBalanceData, refetch: refetchBalance } = useReadContract({
    address: ADDRESSES[chainId]?.GROSCHEN_TOKEN,
    abi: groschenTokenABI,
    functionName: 'balanceOf',
    args: activeCharacter?.tbaAddress ? [activeCharacter.tbaAddress] : undefined,
    query: {
      enabled: !!activeCharacter?.tbaAddress,
    },
  });

  const groschenBalance = groschenBalanceData
    ? Number(formatEther(groschenBalanceData)).toLocaleString()
    : "0";

  return (
    <div className="max-w-[1600px] mx-auto w-full flex flex-col lg:flex-row-reverse gap-4 lg:gap-6 lg:h-full">

      {/* Right Column - Profile (Top on Mobile, Right on Desktop) */}
      <div className="w-full lg:w-1/4 bg-parchment text-wood p-4 lg:pt-9 shadow-xl border-4 border-leather flex flex-col h-fit lg:h-full overflow-hidden relative shrink-0">
        {/* Simple decorative corner borders */}
        <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-gold"></div>
        <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-gold"></div>
        <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-gold"></div>
        <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-gold"></div>

        {isConnected && ownedCharacters.length > 0 && (
          <div className="mb-3">
            <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Select Character:</label>
            <select
              className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold"
              value={activeCharacter?.tokenId || ""}
              onChange={(e) => {
                const char = ownedCharacters.find(c => String(c.tokenId) === String(e.target.value));
                setActiveCharacter(char);
              }}
            >
              {ownedCharacters.map(char => (
                <option key={char.tokenId} value={char.tokenId}>
                  {char.onChainName} (ID: {char.tokenId})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="w-28 h-28 lg:w-32 lg:h-32 bg-wood mx-auto mb-3 lg:mb-4 border-8 border-leather shadow-inner flex items-center justify-center text-5xl shrink-0">
          {isConnected && activeCharacter ? "🧔🏽" : "👤"}
        </div>

        <div className="text-center mb-4 border-b-2 border-leather pb-3">
          <h2 className="font-serif text-2xl lg:text-3xl font-bold break-words whitespace-normal">
            {isConnected && activeCharacter ? activeCharacter.onChainName : (isConnected ? "No Character" : "Unknown")}
          </h2>
          {isConnected && activeCharacter ? (
            <div className="mt-1 max-w-[180px] mx-auto">
              <label className="text-[9px] uppercase font-bold tracking-widest text-wood/60 block mb-0.5">Active Roles:</label>
              {activeCharacter.roles && activeCharacter.roles.length > 0 ? (
                <select className="w-full bg-wood text-parchment py-0.5 px-1.5 border border-leather font-sans text-[11px] focus:outline-none focus:border-gold rounded-none cursor-pointer text-center">
                  {activeCharacter.roles.map(role => (
                    <option key={role} value={role}>{role}</option>
                  ))}
                </select>
              ) : (
                <span className="text-xs italic opacity-80">CITIZEN</span>
              )}
            </div>
          ) : (
            <p className="text-sm italic opacity-80 mt-1">
              Connect Wallet
            </p>
          )}
        </div>

        <div className="text-center font-serif text-lg tracking-widest mb-2 uppercase">Stats</div>

        <div className="space-y-2 lg:space-y-2.5 font-serif text-sm lg:text-base">
          <div className="flex justify-between border-b border-leather/30 pb-1">
            <span>Strength:</span>
            <span className="font-bold">{(isConnected && activeCharacter) ? "450" : "0"}</span>
          </div>
          <div className="flex justify-between border-b border-leather/30 pb-1">
            <span>Agility:</span>
            <span className="font-bold">{(isConnected && activeCharacter) ? "1200" : "0"}</span>
          </div>
          <div className="flex justify-between border-b border-leather/30 pb-1">
            <span>Intelligence:</span>
            <span className="font-bold">{(isConnected && activeCharacter) ? "300" : "0"}</span>
          </div>
          <div className="flex justify-between border-b border-leather/30 pb-1">
            <span>Reputation:</span>
            <span className="font-bold">{(isConnected && activeCharacter) ? "850" : "0"}</span>
          </div>
        </div>
      </div>

      {/* Middle Column - Inventory (Middle on Mobile, Middle on Desktop) */}
      <div className="w-full lg:w-2/4 bg-parchment text-wood p-4 lg:p-6 shadow-xl border-4 border-leather flex flex-col relative h-[600px] lg:h-full min-h-0">
        <div className="flex justify-between items-end border-b-2 border-leather pb-4 mb-4 shrink-0">
          <div className="flex items-baseline gap-4 md:gap-6">
            <div className="font-serif text-3xl lg:text-4xl tracking-widest uppercase">Inventory</div>
            <div className="font-serif text-lg lg:text-xl font-bold opacity-80">
              Groschen: <span className="text-leather">{isConnected && activeCharacter ? groschenBalance : "0"}</span>
            </div>
          </div>
          <div className="font-serif font-bold text-lg text-leather">{isConnected ? "12 / 60" : "0 / 60"}</div>
        </div>

        {/* Tabs */}
        <div className="flex border-b-2 border-leather mb-4 font-serif text-base lg:text-xl shrink-0 overflow-x-auto scrollbar-hide whitespace-nowrap">
          <button className="px-4 lg:px-6 py-2 bg-leather text-parchment font-bold tracking-wider">All</button>
          <button className="px-4 lg:px-6 py-2 hover:bg-wood/10 tracking-wider transition-colors">Weapons</button>
          <button className="px-4 lg:px-6 py-2 hover:bg-wood/10 tracking-wider transition-colors">Armor</button>
          <button className="px-4 lg:px-6 py-2 hover:bg-wood/10 tracking-wider transition-colors">Food</button>
          <button className="px-4 lg:px-6 py-2 hover:bg-wood/10 tracking-wider transition-colors">Other</button>
        </div>

        {/* Table Header - Hidden on mobile */}
        <div className="hidden md:grid grid-cols-5 gap-2 font-bold border-b-2 border-leather pb-2 mb-2 font-serif text-sm lg:text-lg tracking-wide shrink-0">
          <div className="col-span-2 pl-2">Item Name</div>
          <div className="text-center leading-tight">Amount</div>
          <div className="text-center leading-tight">Weight</div>
          <div className="text-right leading-tight pr-2">Value</div>
        </div>

        {/* Table Rows */}
        <div className="flex-1 overflow-y-auto space-y-2 md:space-y-0 pr-1 md:pr-2 custom-scrollbar">
          {currentInventory.map((item) => {
            const isActive = displayItem?.id === item.id;
            return (
              <div
                key={item.id}
                onClick={() => setSelectedItem(item)}
                className={`flex flex-col md:grid md:grid-cols-5 gap-2 md:gap-2 md:items-center py-3 px-2 transition-colors border-b border-leather/30 rounded md:rounded-none cursor-pointer ${isActive ? 'bg-gold/40 shadow-inner border-y-2 border-wood/20' : 'bg-wood/10 md:bg-transparent hover:bg-wood/10'}`}
              >
                {/* Icon and Name */}
                <div className="col-span-2 flex items-center justify-between md:justify-start gap-3">
                  <div className="flex items-center gap-2 lg:gap-3">
                    <span className="text-2xl bg-wood/40 md:bg-wood/5 p-1 border border-leather/50 md:border-leather/30 rounded shadow-inner md:shadow-sm">{item.icon}</span>
                    <span className="font-serif text-base lg:text-lg font-bold md:font-normal tracking-wide truncate">{item.name}</span>
                  </div>
                  {/* Mobile Value Top Right */}
                  <div className="md:hidden font-serif text-base font-bold drop-shadow-sm">{item.value}</div>
                </div>

                {/* Desktop Only Columns */}
                <div className="hidden md:block text-center font-serif text-base lg:text-lg">{item.amount}</div>
                <div className="hidden md:block text-center font-serif text-base lg:text-lg">{item.stats?.Weight || '-'}</div>
                <div className="hidden md:block text-right font-serif text-base lg:text-lg font-bold drop-shadow-sm pr-1 break-all whitespace-normal">{item.value}</div>

                {/* Mobile Only Stats Row */}
                <div className="md:hidden flex justify-between items-center text-xs font-serif text-parchment/70 border-t border-leather/30 pt-1 mt-1">
                  <span>Amt: <span className="text-parchment font-bold">{item.amount}</span></span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Left Column - Item Info (Bottom on Mobile, Left on Desktop) */}
      <div className="w-full lg:w-1/4 bg-[#1a1814] text-parchment p-6 shadow-xl border-4 border-leather flex flex-col h-fit lg:h-full overflow-y-auto custom-scrollbar relative shrink-0">
        {displayItem ? (
          <>
            <div className="flex items-start gap-4 mb-4">
              {displayItem.imageUri
                ? <img src={displayItem.imageUri} alt={displayItem.name} className="w-24 h-24 object-contain bg-black/20 border border-leather/50 rounded shadow-inner" />
                : <span className="text-5xl bg-wood/40 p-3 border border-leather/50 rounded shadow-inner">{displayItem.icon || "⚔️"}</span>
              }
              <div>
                <h2 className="text-gold font-serif text-2xl font-bold leading-tight">{displayItem.name}</h2>
                <p className="text-parchment/60 font-serif italic text-sm mt-1 mb-2">{displayItem.type || "Item"}</p>
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-parchment/40 font-serif text-sm uppercase tracking-widest">{displayItem.name} #{displayItem.id}</p>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText("0x71C7656EC7ab88b098defB751B7401B5f6d8976F");
                      alert("Mock Token Address Copied!");
                    }}
                    className="text-parchment/40 hover:text-gold transition-colors"
                    title="Copy Token Address"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <p className="text-parchment/60 font-serif text-md font-semibold">Merchant: {displayItem.merchant || "Unknown"}</p>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText("0x89D24A6b4CcB1B6fAA2625fE562bDD9a23260359");
                      alert("Mock Merchant Address Copied!");
                    }}
                    className="text-parchment/40 hover:text-gold transition-colors"
                    title="Copy Merchant Address"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                  </button>
                </div>
              </div>
            </div>

            <p className="text-parchment/80 font-serif text-base leading-relaxed mb-6">
              {displayItem.description || "An item found in the Kingdom of Chains."}
            </p>

            <div className="mt-auto">
              <div className="border-b border-leather/30 pb-2 mb-3">
                <h3 className="font-serif text-gold tracking-widest text-sm uppercase">Item Stats</h3>
              </div>
              <div className="space-y-2 font-serif text-sm">
                {displayItem.stats ? (
                  Object.entries(displayItem.stats).map(([key, value]) => {
                    const isLongString = typeof value === 'string' && value.length > 25;
                    const isScaledStat = ["Min. Streg", "Min. Agil", "Min. Intel", "Min. Repu"].includes(key);
                    // Safe formatting with fallback if value is not scaled or not BigInt compatible
                    let displayVal = value;
                    if (isScaledStat) {
                      try {
                        displayVal = formatEther(BigInt(value || 0));
                      } catch (e) {
                        displayVal = value;
                      }
                    }
                    return (
                      <div key={key} className={`flex ${isLongString ? 'flex-col items-start gap-1' : 'justify-between items-center'} border-b border-leather/20 pb-1`}>
                        <span className="text-parchment/70 shrink-0">{key}</span>
                        <span className={`text-parchment font-bold ${isLongString ? 'text-left' : 'text-right break-words'}`}>{displayVal}</span>
                      </div>
                    );
                  })
                ) : (
                  <>
                    <div className="flex justify-between border-b border-leather/20 pb-1">
                      <span className="text-parchment/70">Amount</span>
                      <span className="text-parchment font-bold">{displayItem.amount}</span>
                    </div>
                  </>
                )}

                <div className="flex justify-between border-b border-leather/20 pb-1 pt-2">
                  <span className="text-parchment/70">Amount</span>
                  <span className="text-parchment font-bold">{displayItem.amount}</span>
                </div>
                <div className="flex justify-between border-b border-leather/20 pb-1 pt-2">
                  <span className="text-parchment/70">Value</span>
                  <span className="text-gold font-bold">{displayItem.value}</span>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="h-full flex items-center justify-center text-parchment/50 font-serif italic text-center">
            {isConnected ? "Select an item to view its details." : ""}
          </div>
        )}
      </div>

    </div>
  );
}
