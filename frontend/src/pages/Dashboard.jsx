import React, { useState } from 'react';
import { useAccount, useReadContract, useChainId, useWriteContract, usePublicClient } from 'wagmi';
import { formatEther, encodeFunctionData, parseEther, isAddress, decodeErrorResult } from 'viem';
import { ADDRESSES } from '../constants/addresses';
import { groschenTokenABI } from '../constants/abis';
import { useDecimal } from '../context/DecimalContext';

export default function Dashboard({ ownedCharacters = [], activeCharacter = null, setActiveCharacter }) {
  const { isConnected, address } = useAccount();
  const { formatValue } = useDecimal();
  const chainId = useChainId();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();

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

    // 3. Try to decode custom revert hex
    if (typeof rawHex === 'string' && rawHex.startsWith('0x')) {
      try {
        const customErrorsAbi = [
          { inputs: [], name: "NotAuthorized", type: "error" },
          { inputs: [{ name: "receiver", type: "address" }], name: "ERC721InvalidReceiver", type: "error" },
          { inputs: [{ name: "operator", type: "address" }], name: "ERC721InvalidOperator", type: "error" },
          { inputs: [{ name: "owner", type: "address" }], name: "ERC721InvalidOwner", type: "error" },
          { inputs: [{ name: "tokenId", type: "uint256" }], name: "ERC721NonexistentToken", type: "error" }
        ];
        const decoded = decodeErrorResult({
          abi: customErrorsAbi,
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

  const [selectedItem, setSelectedItem] = useState(null);
  const [inventoryData, setInventoryData] = useState([]);
  const [isFetchingInventory, setIsFetchingInventory] = useState(false);

  // Selected Category Tab
  const [selectedCategoryTab, setSelectedCategoryTab] = useState('All');

  // Overlay Visibility States
  const [showTransferItemOverlay, setShowTransferItemOverlay] = useState(false);
  const [showTransferGroschenOverlay, setShowTransferGroschenOverlay] = useState(false);

  // Transfer Groschen Form States
  const [groschenRecipient, setGroschenRecipient] = useState('');
  const [groschenAmount, setGroschenAmount] = useState('');
  const [isTransferringGroschen, setIsTransferringGroschen] = useState(false);

  // Transfer Item Form States
  const [itemRecipient, setItemRecipient] = useState('');
  const [selectedItemToTransfer, setSelectedItemToTransfer] = useState(null);
  const [selectedTokenIdToTransfer, setSelectedTokenIdToTransfer] = useState('');
  const [isTransferringItem, setIsTransferringItem] = useState(false);

  // Extract inventory fetching logic to support manual/delayed refreshing
  const fetchInventory = React.useCallback(() => {
    if (isConnected && activeCharacter?.tbaAddress) {
      setIsFetchingInventory(true);
      fetch(`http://localhost:5000/api/characters/${activeCharacter.tbaAddress.toLowerCase()}/inventory`)
        .then(res => res.json())
        .then(data => {
          setInventoryData(Array.isArray(data) ? data : []);
        })
        .catch(err => {
          console.error("Failed to lazy-load inventory:", err);
          setInventoryData([]);
        })
        .finally(() => {
          setIsFetchingInventory(false);
        });
    } else {
      setInventoryData([]);
      setIsFetchingInventory(false);
    }
  }, [isConnected, activeCharacter?.tbaAddress]);

  React.useEffect(() => {
    fetchInventory();
  }, [fetchInventory]);

  // useMemo prevents React from re-mapping the inventory array every time the user clicks a button on the UI!
  const currentInventory = React.useMemo(() => {
    return inventoryData;
  }, [inventoryData]);

  // Filter inventory based on the active tab category
  const filteredInventory = React.useMemo(() => {
    if (selectedCategoryTab === 'All') {
      return currentInventory;
    }

    return currentInventory.filter(item => {
      const itemType = (item.type || '').toLowerCase();

      if (selectedCategoryTab === 'Weapons') {
        return itemType.includes('weapon') || itemType.includes('sword') || itemType.includes('bow') || itemType.includes('axe') || itemType.includes('staff');
      }
      if (selectedCategoryTab === 'Armor') {
        return itemType.includes('armor') || itemType.includes('shield') || itemType.includes('helmet') || itemType.includes('plate');
      }
      if (selectedCategoryTab === 'Cloth') {
        return itemType.includes('cloth') || itemType.includes('robe') || itemType.includes('clothing') || itemType.includes('boots') || itemType.includes('gloves');
      }
      if (selectedCategoryTab === 'Other') {
        const isWeapon = itemType.includes('weapon') || itemType.includes('sword') || itemType.includes('bow') || itemType.includes('axe') || itemType.includes('staff');
        const isArmor = itemType.includes('armor') || itemType.includes('shield') || itemType.includes('helmet') || itemType.includes('plate');
        const isCloth = itemType.includes('cloth') || itemType.includes('robe') || itemType.includes('clothing') || itemType.includes('boots') || itemType.includes('gloves');
        return !isWeapon && !isArmor && !isCloth;
      }
      return false;
    });
  }, [currentInventory, selectedCategoryTab]);

  React.useEffect(() => {
    if (filteredInventory.length > 0) {
      const isStillFiltered = filteredInventory.some(item => item._id === selectedItem?._id);
      if (!isStillFiltered) {
        setSelectedItem(filteredInventory[0]);
      }
    } else {
      setSelectedItem(null);
    }
  }, [filteredInventory, selectedItem?._id]);

  const displayItem = selectedItem;

  // Fetch roles dynamically from backend-enriched activeCharacter
  const roleAttr = (activeCharacter && activeCharacter.roles && activeCharacter.roles.length > 0)
    ? activeCharacter.roles.join(', ')
    : "Citizen";

  // Fetch Groschen balance of the active character's TBA (TBA holds all assets: Groschen + Equipment NFTs)
  const { data: groschenBalanceData, refetch: refetchBalance } = useReadContract({
    address: ADDRESSES[chainId]?.GROSCHEN_TOKEN,
    abi: groschenTokenABI,
    functionName: 'balanceOf',
    args: activeCharacter ? [activeCharacter.tbaAddress] : undefined,
    query: {
      enabled: !!activeCharacter,
    },
  });

  const groschenBalance = groschenBalanceData
    ? formatValue(groschenBalanceData)
    : "0";

  // --- TRANSFERS logic ---
  const handleTransferGroschen = async () => {
    if (!isConnected || !activeCharacter) return;

    const cleanRecipient = groschenRecipient.trim();
    if (!cleanRecipient || !isAddress(cleanRecipient)) {
      alert("❌ Invalid Recipient Address. Please check the address format.");
      return;
    }

    const amountNum = Number(groschenAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      alert("❌ Invalid Amount. Must be greater than 0.");
      return;
    }

    const maxGroschen = groschenBalanceData ? Number(formatEther(groschenBalanceData)) : 0;
    if (amountNum > maxGroschen) {
      alert(`❌ Insufficient Balance. You only have ${groschenBalance} Groschen.`);
      return;
    }

    setIsTransferringGroschen(true);

    try {
      const groschenAddress = ADDRESSES[chainId]?.GROSCHEN_TOKEN;
      if (!groschenAddress) {
        throw new Error("Groschen token address not found for this network.");
      }

      // Encode ERC-20 transfer calldata
      const transferCalldata = encodeFunctionData({
        abi: groschenTokenABI,
        functionName: 'transfer',
        args: [cleanRecipient, parseEther(groschenAmount)]
      });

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

      // Simulate the transaction to catch early errors (e.g. NotAuthorized)
      await publicClient.simulateContract({
        address: activeCharacter.tbaAddress,
        abi: tbaABI,
        functionName: 'executeCall',
        args: [groschenAddress, 0n, transferCalldata],
        account: address
      });

      const txHash = await writeContractAsync({
        address: activeCharacter.tbaAddress,
        abi: tbaABI,
        functionName: 'executeCall',
        args: [groschenAddress, 0n, transferCalldata]
      });

      alert("Transaction submitted! Waiting for confirmation... ⏳");
      await publicClient.waitForTransactionReceipt({ hash: txHash });

      alert("✅ Groschen transfer successful!");
      setShowTransferGroschenOverlay(false);
      setGroschenRecipient('');
      setGroschenAmount('');

      // Refetch balance
      refetchBalance();
    } catch (err) {
      console.error("Transfer failed:", err);
      alert(`❌ Transfer Failed:\n\n${parseViemError(err)}`);
    } finally {
      setIsTransferringGroschen(false);
    }
  };

  const handleTransferItem = async () => {
    if (!isConnected || !activeCharacter) return;

    const cleanRecipient = itemRecipient.trim();
    if (!cleanRecipient || !isAddress(cleanRecipient)) {
      alert("❌ Invalid Recipient Address. Please check the address format.");
      return;
    }

    if (!selectedItemToTransfer) {
      alert("❌ Please select an item to transfer.");
      return;
    }

    const tokenIdNum = Number(selectedTokenIdToTransfer);
    if (isNaN(tokenIdNum) || !selectedTokenIdToTransfer) {
      alert("❌ Please select a valid Token ID.");
      return;
    }

    setIsTransferringItem(true);

    try {
      const equipmentNftAddress = ADDRESSES[chainId]?.EQUIPMENT_NFT;
      if (!equipmentNftAddress) {
        throw new Error("Equipment NFT address not found for this network.");
      }

      const erc721ABI = [
        {
          inputs: [
            { name: "from", type: "address" },
            { name: "to", type: "address" },
            { name: "tokenId", type: "uint256" }
          ],
          name: "transferFrom",
          outputs: [],
          stateMutability: "nonpayable",
          type: "function"
        }
      ];

      // Encode ERC-721 transferFrom calldata
      const transferCalldata = encodeFunctionData({
        abi: erc721ABI,
        functionName: 'transferFrom',
        args: [activeCharacter.tbaAddress, cleanRecipient, BigInt(tokenIdNum)]
      });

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

      // Simulate the transaction to catch early errors (e.g. NotAuthorized)
      await publicClient.simulateContract({
        address: activeCharacter.tbaAddress,
        abi: tbaABI,
        functionName: 'executeCall',
        args: [equipmentNftAddress, 0n, transferCalldata],
        account: address
      });

      const txHash = await writeContractAsync({
        address: activeCharacter.tbaAddress,
        abi: tbaABI,
        functionName: 'executeCall',
        args: [equipmentNftAddress, 0n, transferCalldata]
      });

      alert("Transaction submitted! Waiting for confirmation... ⏳");
      await publicClient.waitForTransactionReceipt({ hash: txHash });

      alert("✅ Item transfer successful! Syncing inventory... 🔄");
      setShowTransferItemOverlay(false);
      setItemRecipient('');
      setSelectedItemToTransfer(null);
      setSelectedTokenIdToTransfer('');

      // Optimistically remove the item from local state first so UI updates instantly
      setInventoryData(prev => {
        return prev.map(item => {
          if (item.tokenIds && item.tokenIds.includes(tokenIdNum)) {
            const filteredIds = item.tokenIds.filter(id => id !== tokenIdNum);
            return {
              ...item,
              tokenIds: filteredIds,
              amount: filteredIds.length
            };
          }
          return item;
        }).filter(item => item.amount > 0);
      });

      // Poll the backend until the database reflects the on-chain transfer
      let attempts = 0;
      const maxAttempts = 15;
      const pollInterval = 1000;

      const pollInventory = async () => {
        try {
          const res = await fetch(`http://localhost:5000/api/characters/${activeCharacter.tbaAddress.toLowerCase()}/inventory`);
          if (res.ok) {
            const data = await res.json();
            const arrayData = Array.isArray(data) ? data : [];
            const isStillPresent = arrayData.some(item => item.tokenIds && item.tokenIds.includes(tokenIdNum));

            if (!isStillPresent) {
              setInventoryData(arrayData);
            } else if (attempts < maxAttempts) {
              attempts++;
              setTimeout(pollInventory, pollInterval);
            } else {
              // Fallback if listener fails or lags excessively
              setInventoryData(arrayData);
            }
          } else if (attempts < maxAttempts) {
            attempts++;
            setTimeout(pollInventory, pollInterval);
          }
        } catch (pollErr) {
          console.error("Polling inventory failed:", pollErr);
          if (attempts < maxAttempts) {
            attempts++;
            setTimeout(pollInventory, pollInterval);
          }
        }
      };

      pollInventory();
    } catch (err) {
      console.error("Transfer failed:", err);
      alert(`❌ Transfer Failed:\n\n${parseViemError(err)}`);
    } finally {
      setIsTransferringItem(false);
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto w-full flex flex-col lg:flex-row-reverse gap-4 lg:gap-6 lg:h-full">

      {/* Right Column - Profile (Top on Mobile, Right on Desktop) */}
      <div className="w-full lg:w-1/4 bg-parchment text-wood p-4 lg:pt-5 shadow-xl border-4 border-leather flex flex-col h-fit lg:h-full overflow-y-auto custom-scrollbar relative shrink-0">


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
          <h2 className="font-serif text-2xl lg:text-3xl font-bold wrap-break-word whitespace-normal">
            {isConnected && activeCharacter ? activeCharacter.onChainName : (isConnected ? "No Character" : "Unknown")}
          </h2>
          {isConnected && activeCharacter?.tbaAddress && (
            <div className="flex items-center justify-center gap-1.5 mt-1.5 mb-2">
              <span className="text-[11px] font-mono font-bold bg-wood/5 px-2 py-0.5 rounded border border-leather/20 text-wood/80" title={activeCharacter.tbaAddress}>
                Character address: {activeCharacter.tbaAddress.substring(0, 6)}...{activeCharacter.tbaAddress.substring(38)}
              </span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(activeCharacter.tbaAddress);
                  alert("TBA Address Copied!");
                }}
                className="text-wood/50 hover:text-gold transition-colors shrink-0 cursor-pointer"
                title="Copy TBA Address"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
              </button>
            </div>
          )}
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
            <span className="font-bold">{(isConnected && activeCharacter && activeCharacter.strength) ? formatValue(activeCharacter.strength) : 0}</span>
          </div>
          <div className="flex justify-between border-b border-leather/30 pb-1">
            <span>Agility:</span>
            <span className="font-bold">{(isConnected && activeCharacter && activeCharacter.agility) ? formatValue(activeCharacter.agility) : 0}</span>
          </div>
          <div className="flex justify-between border-b border-leather/30 pb-1">
            <span>Intelligence:</span>
            <span className="font-bold">{(isConnected && activeCharacter && activeCharacter.intelligence) ? formatValue(activeCharacter.intelligence) : 0}</span>
          </div>
          <div className="flex justify-between border-b border-leather/30 pb-1">
            <span>Reputation:</span>
            <span className="font-bold">{(isConnected && activeCharacter && activeCharacter.reputation) ? formatValue(activeCharacter.reputation) : 0}</span>
          </div>
        </div>
      </div>

      {/* Middle Column - Inventory (Middle on Mobile, Middle on Desktop) */}
      <div className="w-full lg:w-2/4 bg-parchment text-wood p-4 lg:p-6 shadow-xl border-4 border-leather flex flex-col relative h-[600px] lg:h-full min-h-0">
        <div className="flex justify-between items-end border-b-2 border-leather pb-4 mb-4 shrink-0">
          <div className="flex items-baseline gap-4 md:gap-6">
            <div className="font-serif text-3xl lg:text-4xl tracking-widest uppercase">Inventory</div>
            <div className="font-serif text-lg lg:text-xl font-bold opacity-80">
              Groschen: <span className="text-leather">{isConnected ? groschenBalance : "0"}</span>
            </div>
          </div>
          <div className="font-serif font-bold text-lg text-leather">{isConnected ? "12 / 60" : "0 / 60"}</div>
        </div>

        {/* Transfer Buttons */}
        {isConnected && activeCharacter && (
          <div className="flex gap-2 mb-4 shrink-0 font-serif">
            <button
              onClick={() => setShowTransferItemOverlay(true)}
              className="flex-1 bg-leather text-parchment py-2 border-2 border-leather hover:bg-parchment hover:text-wood font-bold tracking-wider text-xs md:text-sm uppercase transition-colors shadow-md rounded-none cursor-pointer"
            >
              🔄 Transfer Item
            </button>
            <button
              onClick={() => setShowTransferGroschenOverlay(true)}
              className="flex-1 bg-gold text-wood py-2 border-2 border-leather hover:bg-parchment hover:text-wood font-bold tracking-wider text-xs md:text-sm uppercase transition-colors shadow-md rounded-none cursor-pointer"
            >
              💰 Transfer Groschen
            </button>
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b-2 border-leather mb-4 font-serif text-base lg:text-xl shrink-0 overflow-x-auto scrollbar-hide whitespace-nowrap">
          {['All', 'Weapons', 'Armor', 'Cloth', 'Other'].map(tab => {
            const isActive = selectedCategoryTab === tab;
            return (
              <button
                key={tab}
                onClick={() => setSelectedCategoryTab(tab)}
                className={`px-4 lg:px-6 py-2 tracking-wider transition-colors cursor-pointer ${isActive ? 'bg-leather text-parchment font-bold' : 'hover:bg-wood/10 text-wood'}`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* Table Header - Hidden on mobile */}
        <div className="hidden md:grid grid-cols-5 gap-2 font-bold border-b-2 border-leather pb-2 mb-2 font-serif text-sm lg:text-lg tracking-wide shrink-0">
          <div className="col-span-2 pl-2">Item Name</div>
          <div className="text-center leading-tight">Amount</div>
          <div className="text-center leading-tight">Weight (g)</div>
          <div className="text-right leading-tight pr-2">Value</div>
        </div>

        {/* Table Rows */}
        <div className="flex-1 overflow-y-auto space-y-2 md:space-y-0 pr-1 md:pr-2 custom-scrollbar">
          {isFetchingInventory ? (
            <div className="flex flex-col items-center justify-center h-full opacity-70 py-10">
              <div className="text-4xl mb-4 animate-spin">⚙️</div>
              <div className="font-serif tracking-widest uppercase">Unpacking Inventory...</div>
            </div>
          ) : filteredInventory.length === 0 ? (
            <div className="flex items-center justify-center h-full opacity-50 font-serif tracking-widest uppercase py-10">
              No items in inventory
            </div>
          ) : (
            filteredInventory.map((item) => {
              const isActive = displayItem?._id === item._id;
              return (
                <div
                  key={item._id}
                  onClick={() => setSelectedItem(item)}
                  className={`flex flex-col md:grid md:grid-cols-5 gap-2 md:gap-2 md:items-center py-3 px-2 transition-colors border-b border-leather/30 rounded md:rounded-none cursor-pointer ${isActive ? 'bg-gold/40 shadow-inner border-y-2 border-wood/20' : 'bg-wood/10 md:bg-transparent hover:bg-wood/10'}`}
                >
                  {/* Image and Name */}
                  <div className="col-span-2 flex items-center justify-between md:justify-start gap-3">
                    <div className="flex items-center gap-2 lg:gap-3">
                      {item.imageUri ? (
                        <img src={item.imageUri} alt={item.name} className="w-8 h-8 object-cover border border-leather/50 rounded" />
                      ) : (
                        <span className="text-2xl bg-wood/40 md:bg-wood/5 p-1 border border-leather/50 md:border-leather/30 rounded shadow-inner md:shadow-sm">{item.icon || "⚔️"}</span>
                      )}
                      <span className="font-serif text-base lg:text-lg font-bold md:font-normal tracking-wide truncate">{item.name}</span>
                    </div>
                    {/* Mobile Value Top Right */}
                    <div className="md:hidden font-serif text-base font-bold drop-shadow-sm text-yellow-800">{item.price ? formatEther(BigInt(item.price)) : '0'}g</div>
                  </div>

                  {/* Desktop Only Columns */}
                  <div className="hidden md:block text-center font-serif text-base lg:text-lg">{item.amount}</div>
                  <div className="hidden md:block text-center font-serif text-base lg:text-lg">{item.stats?.Weight ?? '-'}</div>
                  <div className="hidden md:block text-right font-serif text-base lg:text-lg font-bold drop-shadow-sm pr-1 text-yellow-800 break-all whitespace-normal">{item.price ? formatEther(BigInt(item.price)) : '0'}g</div>

                  {/* Mobile Only Stats Row */}
                  <div className="md:hidden flex justify-between items-center text-xs font-serif text-parchment/70 border-t border-leather/30 pt-1 mt-1">
                    <span>Stock: <span className="text-parchment font-bold">{item.amount}</span></span>
                  </div>
                </div>
              );
            }))}
        </div>
      </div>

      {/* Left Column - Item Info (Bottom on Mobile, Left on Desktop) */}
      <div className="w-full lg:w-1/4 bg-[#1a1814] text-parchment p-6 shadow-xl border-4 border-leather flex flex-col h-fit lg:h-full overflow-y-auto custom-scrollbar relative shrink-0">
        {displayItem ? (
          <>
            <div className="flex items-start gap-4 mb-4">
              {displayItem.imageUri ? (
                <img
                  src={displayItem.imageUri}
                  alt={displayItem.name}
                  className="w-24 h-24 object-cover bg-black/20 border border-leather/50 rounded shadow-inner cursor-pointer hover:opacity-80 transition-opacity"
                  onClick={() => window.open(displayItem.imageUri, '_blank')}
                  title="View full image"
                />
              ) : (
                <span className="text-5xl bg-wood/40 p-3 border border-leather/50 rounded shadow-inner">{displayItem.icon || "⚔️"}</span>
              )}
              <div>
                <h2 className="text-gold font-serif text-2xl font-bold leading-tight hover:underline hover:text-gold/80 transition-all cursor-pointer">
                  <a href={displayItem.tokenUri} target="_blank" rel="noopener noreferrer" title="View IPFS Metadata JSON">
                    {displayItem.name}
                  </a>
                </h2>
                <p className="text-parchment/60 font-serif italic text-sm mt-1 mb-2">{displayItem.type || "Item"}</p>
                {displayItem.seller && (
                  <div className="flex items-center gap-1.5 mt-1">
                    <div>
                      <span className="text-parchment/60 font-serif text-md font-semibold">
                        MERCHANT: {displayItem.seller.startsWith('0x') ? `${displayItem.seller.slice(0, 6)}...${displayItem.seller.slice(-4)}` : displayItem.seller}
                      </span>
                      <span className="text-parchment/60 font-serif text-md font-semibold"> (ID: {displayItem.sellerTokenId})</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {displayItem.tokenIds && displayItem.tokenIds.length > 0 && (
              <div className="mb-4 font-serif text-xs text-amber-500/90 tracking-wide bg-amber-950/20 border border-amber-900/30 px-3 py-1.5 rounded">
                <span className="font-bold text-amber-400">Token IDs:</span> {displayItem.tokenIds.join(', ')}
              </div>
            )}

            <p className="text-parchment/80 font-sans text-base leading-relaxed mb-6">
              {displayItem.description || "A mysterious item offered for sale."}
            </p>

            <div className="mt-auto">
              <div className="border-b border-leather/30 pb-2 mb-3">
                <h3 className="font-serif text-gold tracking-widest text-sm uppercase">Item Details</h3>
              </div>
              <div className="space-y-2 font-sans text-sm">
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
                        <span className={`text-parchment font-bold ${isLongString ? 'text-left' : 'text-right wrap-break-word'}`}>{displayVal}</span>
                      </div>
                    );
                  })
                ) : null}

                <div className="flex justify-between border-b border-leather/20 pb-1 pt-2">
                  <span className="text-parchment/70">Amount</span>
                  <span className="text-parchment font-bold">{displayItem.amount}</span>
                </div>
                <div className="flex justify-between border-b border-leather/20 pb-1">
                  <span className="text-parchment/70">Original Price</span>
                  <span className="text-gold font-bold">{displayItem.price ? formatEther(BigInt(displayItem.price)) : '0'}g</span>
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

      {/* TRANSFER GROSCHEN OVERLAY */}
      {showTransferGroschenOverlay && activeCharacter && (
        <div className="fixed inset-0 bg-[#0c0a08]/90 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-parchment text-wood p-4 md:p-5 w-full max-w-md border-4 border-double border-leather rounded shadow-2xl font-serif relative max-h-[95vh] overflow-y-auto custom-scrollbar">
            {/* Medieval corner brackets */}
            <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-gold"></div>
            <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-gold"></div>
            <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-gold"></div>
            <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-gold"></div>

            <div className="text-center font-bold text-xl lg:text-2xl tracking-widest text-leather uppercase border-b-2 border-leather pb-1.5 mb-4 font-serif">
              💰 Transfer Groschen
            </div>

            <div className="mb-4 text-sm font-medium text-wood/85 text-center leading-relaxed">
              Transfer Groschen tokens from <span className="font-bold text-leather">{activeCharacter.onChainName}</span>'s Token Bound Account.
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs uppercase font-bold tracking-wider text-leather mb-1">
                  Recipient Address (EOA or TBA)
                </label>
                <input
                  type="text"
                  placeholder="0x..."
                  value={groschenRecipient}
                  onChange={(e) => setGroschenRecipient(e.target.value)}
                  className="w-full bg-wood/5 border border-leather/30 px-3 py-2 text-sm focus:outline-none focus:border-gold rounded font-sans"
                />
              </div>

              <div>
                <div className="flex justify-between items-baseline mb-1">
                  <label className="block text-xs uppercase font-bold tracking-wider text-leather">
                    Amount of Groschen
                  </label>
                  <span className="text-[11px] text-wood/60 font-sans font-bold">
                    Max: {groschenBalance} g
                  </span>
                </div>
                <input
                  type="number"
                  step="any"
                  placeholder="0.0"
                  value={groschenAmount}
                  onChange={(e) => setGroschenAmount(e.target.value)}
                  className="w-full bg-wood/5 border border-leather/30 px-3 py-2 text-sm focus:outline-none focus:border-gold rounded font-sans"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => {
                    setShowTransferGroschenOverlay(false);
                    setGroschenRecipient('');
                    setGroschenAmount('');
                  }}
                  className="flex-1 bg-wood/10 hover:bg-wood/20 text-wood py-2.5 font-bold tracking-wider uppercase border border-leather/30 transition-colors text-sm rounded-none cursor-pointer"
                  disabled={isTransferringGroschen}
                >
                  Cancel
                </button>
                <button
                  onClick={handleTransferGroschen}
                  className="flex-1 bg-gold text-wood hover:bg-leather hover:text-parchment py-2.5 font-bold tracking-wider uppercase border border-leather transition-colors text-sm rounded-none shadow-md flex items-center justify-center gap-2 cursor-pointer"
                  disabled={isTransferringGroschen}
                >
                  {isTransferringGroschen ? (
                    <>
                      <span className="animate-spin text-lg">⚙️</span>
                      Processing...
                    </>
                  ) : (
                    "Send Groschen"
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TRANSFER ITEM OVERLAY */}
      {showTransferItemOverlay && activeCharacter && (
        <div className="fixed inset-0 bg-[#0c0a08]/90 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-parchment text-wood p-4 md:p-5 w-full max-w-md border-4 border-double border-leather rounded shadow-2xl font-serif relative max-h-[95vh] overflow-y-auto custom-scrollbar">
            {/* Medieval corner brackets */}
            <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-gold"></div>
            <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-gold"></div>
            <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-gold"></div>
            <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-gold"></div>

            <div className="text-center font-bold text-xl lg:text-2xl tracking-widest text-leather uppercase border-b-2 border-leather pb-1.5 mb-4 font-serif">
              🔄 Transfer Item
            </div>

            <div className="mb-4 text-sm font-medium text-wood/85 text-center leading-relaxed">
              Transfer an Equipment NFT from <span className="font-bold text-leather">{activeCharacter.onChainName}</span>'s Token Bound Account.
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs uppercase font-bold tracking-wider text-leather mb-1">
                  Recipient Address (EOA or TBA)
                </label>
                <input
                  type="text"
                  placeholder="0x..."
                  value={itemRecipient}
                  onChange={(e) => setItemRecipient(e.target.value)}
                  className="w-full bg-wood/5 border border-leather/30 px-3 py-2 text-sm focus:outline-none focus:border-gold rounded font-sans"
                />
              </div>

              <div>
                <label className="block text-xs uppercase font-bold tracking-wider text-leather mb-1">
                  Select Item to Transfer
                </label>
                <select
                  value={selectedItemToTransfer ? selectedItemToTransfer._id : ''}
                  onChange={(e) => {
                    const selected = currentInventory.find(item => item._id === e.target.value);
                    setSelectedItemToTransfer(selected);
                    if (selected && selected.tokenIds && selected.tokenIds.length > 0) {
                      setSelectedTokenIdToTransfer(String(selected.tokenIds[0]));
                    } else {
                      setSelectedTokenIdToTransfer('');
                    }
                  }}
                  className="w-full bg-parchment border border-leather/30 px-2 py-2 text-sm focus:outline-none focus:border-gold rounded font-serif"
                >
                  <option value="">-- Choose an Item --</option>
                  {currentInventory.filter(item => item.tokenIds && item.tokenIds.length > 0).map(item => (
                    <option key={item._id} value={item._id}>
                      {item.name} ({item.tokenIds.length} owned)
                    </option>
                  ))}
                </select>
              </div>

              {selectedItemToTransfer && selectedItemToTransfer.tokenIds && selectedItemToTransfer.tokenIds.length > 1 && (
                <div>
                  <label className="block text-xs uppercase font-bold tracking-wider text-leather mb-1">
                    Select Token ID (Specific Instance)
                  </label>
                  <select
                    value={selectedTokenIdToTransfer}
                    onChange={(e) => setSelectedTokenIdToTransfer(e.target.value)}
                    className="w-full bg-parchment border border-leather/30 px-2 py-2 text-sm focus:outline-none focus:border-gold rounded font-sans"
                  >
                    {selectedItemToTransfer.tokenIds.map(id => (
                      <option key={id} value={id}>
                        ID: {id}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {selectedItemToTransfer && (
                <div className="flex gap-3 items-center bg-wood/5 border border-leather/20 p-2.5 rounded font-serif">
                  {selectedItemToTransfer.imageUri ? (
                    <img
                      src={selectedItemToTransfer.imageUri}
                      alt={selectedItemToTransfer.name}
                      className="w-12 h-12 object-cover bg-black/10 border border-leather/50 rounded shadow-md shrink-0"
                    />
                  ) : (
                    <span className="text-2xl bg-wood/20 p-2 border border-leather/30 rounded shadow-inner shrink-0">⚔️</span>
                  )}
                  <div className="min-w-0">
                    <h3 className="text-leather text-base font-bold leading-tight font-serif truncate">{selectedItemToTransfer.name}</h3>
                    <p className="text-wood/60 italic text-xs font-serif mt-0.5">
                      Token ID: <span className="font-sans font-bold text-wood">{selectedTokenIdToTransfer || 'None'}</span>
                    </p>
                  </div>
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => {
                    setShowTransferItemOverlay(false);
                    setItemRecipient('');
                    setSelectedItemToTransfer(null);
                    setSelectedTokenIdToTransfer('');
                  }}
                  className="flex-1 bg-wood/10 hover:bg-wood/20 text-wood py-2.5 font-bold tracking-wider uppercase border border-leather/30 transition-colors text-sm rounded-none cursor-pointer"
                  disabled={isTransferringItem}
                >
                  Cancel
                </button>
                <button
                  onClick={handleTransferItem}
                  className="flex-1 bg-gold text-wood hover:bg-leather hover:text-parchment py-2.5 font-bold tracking-wider uppercase border border-leather transition-colors text-sm rounded-none shadow-md flex items-center justify-center gap-2 cursor-pointer"
                  disabled={isTransferringItem}
                >
                  {isTransferringItem ? (
                    <>
                      <span className="animate-spin text-lg">⚙️</span>
                      Processing...
                    </>
                  ) : (
                    "Send Item"
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
