import React, { useState, useEffect, useMemo } from 'react';
import { useWriteContract, useWaitForTransactionReceipt, useReadContract, useSignTypedData, useChainId } from 'wagmi';
import { marketplaceABI, groschenTokenABI } from '../constants/abis';
import { ADDRESSES } from '../constants/addresses';
import { formatEther, encodeFunctionData, parseEther, keccak256, encodeAbiParameters, parseAbiParameters } from 'viem';


export default function Marketplace({ activeCharacter, allRoles = [] }) {
  const [merchants, setMerchants] = useState([]);
  const [selectedMerchant, setSelectedMerchant] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const chainId = useChainId();
  const [showBuyOverlay, setShowBuyOverlay] = useState(false);
  const [purchaseQuantity, setPurchaseQuantity] = useState(1);
  const [lastCheckoutData, setLastCheckoutData] = useState(null);
  const [checkoutTicket, setCheckoutTicket] = useState(null);
  const [isFetchingTicket, setIsFetchingTicket] = useState(false);

  // Offers State
  const [showOfferOverlay, setShowOfferOverlay] = useState(false);
  const [offerGroschen, setOfferGroschen] = useState("");
  const [offerItemIds, setOfferItemIds] = useState("");
  const [isSubmittingOffer, setIsSubmittingOffer] = useState(false);

  const { signTypedDataAsync } = useSignTypedData();

  const { data: txHash, error: txError, isPending: isTxPending, writeContract } = useWriteContract();

  const { isLoading: isConfirming, isSuccess: isConfirmed } =
    useWaitForTransactionReceipt({
      hash: txHash,
    });

  // Check Groschen Allowance
  const { data: currentAllowance, refetch: refetchAllowance } = useReadContract({
    address: ADDRESSES[chainId]?.GROSCHEN_TOKEN,
    abi: groschenTokenABI,
    functionName: 'allowance',
    args: activeCharacter ? [activeCharacter.tbaAddress, ADDRESSES[chainId]?.MARKETPLACE] : undefined,
    query: {
      enabled: !!activeCharacter,
    }
  });

  const totalPrice = selectedItem ? (BigInt(purchaseQuantity) * BigInt(selectedItem.price)) : 0n;
  const needsApproval = currentAllowance !== undefined && currentAllowance < totalPrice;

  // Expiry relative countdown helper (matches Shop.jsx for dynamic high-fidelity RPG mechanics)
  const getExpiryDisplay = (deadline) => {
    if (!deadline || deadline === "115792089237316195423570985008687907853269984665640564039457584007913129639935") {
      return "Infinite ♾️";
    }
    const now = Math.floor(Date.now() / 1000);
    const timeLeft = Number(deadline) - now;
    if (timeLeft <= 0) {
      return "Expired ❌";
    }
    const days = Math.floor(timeLeft / 86400);
    if (days >= 1) {
      return `${days} day${days > 1 ? 's' : ''} left ⏳`;
    }
    const hours = Math.floor(timeLeft / 3600);
    if (hours >= 1) {
      return `${hours} hour${hours > 1 ? 's' : ''} left ⏳`;
    }
    const minutes = Math.floor(timeLeft / 60);
    return `${minutes} minute${minutes > 1 ? 's' : ''} left ⏳`;
  };

  const allowedRolesDisplay = useMemo(() => {
    if (!selectedItem) return "Anyone ⚔️";
    if (!selectedItem.allowedRoles || selectedItem.allowedRoles.length === 0) {
      return "Anyone ⚔️";
    }
    return selectedItem.allowedRoles.map(hash => {
      const roleDoc = allRoles.find(r => r.hash.toLowerCase() === hash.toLowerCase());
      return roleDoc ? roleDoc.name : hash.substring(0, 10) + "...";
    }).join(", ");
  }, [selectedItem, allRoles]);

  const buyerPermission = useMemo(() => {
    if (!activeCharacter) return { allowed: false, reason: "Select character in Dashboard" };
    if (!selectedItem) return { allowed: true };
    if (!selectedItem.allowedRoles || selectedItem.allowedRoles.length === 0) {
      return { allowed: true };
    }
    const activeCharRoleHashes = (activeCharacter.roles || []).map(rName => {
      const roleDoc = allRoles.find(r => r.name.toLowerCase() === rName.toLowerCase());
      return roleDoc ? roleDoc.hash.toLowerCase() : null;
    }).filter(Boolean);

    const hasMatchingRole = selectedItem.allowedRoles.some(hash =>
      activeCharRoleHashes.includes(hash.toLowerCase())
    );

    if (!hasMatchingRole) {
      const requiredRoleNames = selectedItem.allowedRoles.map(hash => {
        const roleDoc = allRoles.find(r => r.hash.toLowerCase() === hash.toLowerCase());
        return roleDoc ? roleDoc.name : "UNKNOWN";
      }).join(" or ");
      return { allowed: false, reason: `Requires: ${requiredRoleNames}` };
    }
    return { allowed: true };
  }, [activeCharacter, selectedItem, allRoles]);

  const getItemAllowedRolesDisplay = (item) => {
    if (!item.allowedRoles || item.allowedRoles.length === 0) {
      return "Anyone ⚔️";
    }
    return item.allowedRoles.map(hash => {
      const roleDoc = allRoles.find(r => r.hash.toLowerCase() === hash.toLowerCase());
      return roleDoc ? roleDoc.name : hash.substring(0, 10) + "...";
    }).join(", ");
  };

  useEffect(() => {
    setPurchaseQuantity(1);
    setCheckoutTicket(null);
    setOfferGroschen("");
    setOfferItemIds("");
  }, [selectedItem, showBuyOverlay, showOfferOverlay]);

  useEffect(() => {
    fetch('http://localhost:5000/api/shops')
      .then(res => res.json())
      .then(data => {
        setMerchants(data);
        if (data.length > 0) {
          setSelectedMerchant(data[0]);
          if (data[0].inventory && data[0].inventory.length > 0) {
            setSelectedItem(data[0].inventory[0]);
          }
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Failed to fetch shops:', err);
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (isConfirmed && lastCheckoutData && activeCharacter) {
      if (lastCheckoutData.type === "APPROVE") {
        refetchAllowance();
        alert("✅ Groschen Approved! You can now confirm your purchase.");
        setLastCheckoutData(null);
        return;
      }

      fetch('http://localhost:5000/api/shop/confirm-purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyerTbaAddress: activeCharacter.tbaAddress,
          signature: lastCheckoutData.signature,
          quantity: lastCheckoutData.quantity,
          merchantTbaAddress: lastCheckoutData.merchantTbaAddress
        })
      })
        .then(res => res.json())
        .then(() => {
          // Re-fetch all dynamic merchants to update the stock readouts instantly!
          fetch('http://localhost:5000/api/shops')
            .then(res => res.json())
            .then(data => {
              setMerchants(data);
              const updatedMerchant = data.find(m => m.merchantTbaAddress.toLowerCase() === selectedMerchant.merchantTbaAddress.toLowerCase());
              if (updatedMerchant) {
                setSelectedMerchant(updatedMerchant);
                const updatedItem = updatedMerchant.inventory.find(inv => inv.signature === selectedItem.signature);
                if (updatedItem) {
                  setSelectedItem(updatedItem);
                } else if (updatedMerchant.inventory.length > 0) {
                  setSelectedItem(updatedMerchant.inventory[0]);
                } else {
                  setSelectedItem(null);
                }
              }
            });
          alert("⚔️ Purchase successfully confirmed on the blockchain and registered in the realm!");
          setShowBuyOverlay(false);
        })
        .catch(err => {
          console.error("Failed to confirm purchase to backend database:", err);
        });
    }
  }, [isConfirmed, lastCheckoutData]);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-wood/10 h-full w-full min-h-[600px]">
        <div className="bg-parchment text-wood border-4 border-leather p-8 shadow-2xl rounded text-center max-w-md w-full border-dashed animate-pulse font-serif text-xl tracking-widest uppercase">
          Loading available merchants from the realm... ⏳
        </div>
      </div>
    );
  }

  if (merchants.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-wood/10 h-full w-full min-h-[600px]">
        <div className="bg-parchment text-wood border-4 border-leather p-10 shadow-2xl rounded text-center max-w-lg w-full flex flex-col items-center gap-4">
          <span className="text-5xl">🛡️</span>
          <h2 className="font-serif text-2xl font-bold tracking-widest uppercase border-b-2 border-leather pb-2 w-full text-leather">
            Marketplace Closed
          </h2>
          <p className="font-serif italic text-base leading-relaxed text-wood/80">
            "No active merchant shops are registered in the realm yet."
          </p>
          <span className="text-xs font-sans not-italic text-wood/50">
            Open the Dashboard, select your merchant character, and rename your shop / list items on the Shop tab to open your doors!
          </span>
        </div>
      </div>
    );
  }

  const submitOffer = async () => {
    if (!activeCharacter) {
      alert("Please select an active character in the Dashboard first.");
      return;
    }
    if (!offerGroschen || Number(offerGroschen) <= 0) {
      alert("Please enter a valid Groschen amount for your offer.");
      return;
    }
    
    setIsSubmittingOffer(true);
    try {
      const parsedGroschen = parseEther(offerGroschen.toString());
      
      // Parse items from comma separated string
      let tradeItems = [];
      if (offerItemIds.trim()) {
        tradeItems = offerItemIds.split(',').map(id => ({ tokenId: BigInt(id.trim()) }));
      }

      const nonce = BigInt(Math.floor(Math.random() * 1000000000));
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 86400 * 7); // 7 days from now
      
      const domain = {
        name: 'KingdomMarketplace',
        version: '1',
        chainId: chainId,
        verifyingContract: ADDRESSES[chainId]?.MARKETPLACE
      };

      const types = {
        Offer: [
          { name: 'buyerTBA', type: 'address' },
          { name: 'listingHash', type: 'bytes32' },
          { name: 'offeredGroschen', type: 'uint256' },
          { name: 'items', type: 'TradeItem[]' },
          { name: 'nonce', type: 'uint256' },
          { name: 'deadline', type: 'uint256' },
        ],
        TradeItem: [
          { name: 'tokenId', type: 'uint256' }
        ]
      };

      const listingHash = keccak256(
        encodeAbiParameters(
          parseAbiParameters('bytes32, address, uint256, string, uint256, uint256, uint256, uint256, uint256, uint256'),
          [
            keccak256(new TextEncoder().encode("Listing(address seller,uint256 sellerTokenId,string tokenURI,uint256 price,uint256 amount,uint256 haggleRepBonus,uint256 haggleRepPenalty,uint256 nonce,uint256 deadline)")),
            selectedItem.seller,
            BigInt(selectedItem.sellerTokenId),
            keccak256(new TextEncoder().encode(selectedItem.tokenURI)),
            BigInt(selectedItem.price),
            BigInt(selectedItem.amount),
            BigInt(selectedItem.haggleRepBonus),
            BigInt(selectedItem.haggleRepPenalty),
            BigInt(selectedItem.nonce),
            BigInt(selectedItem.deadline)
          ]
        )
      );

      const message = {
        buyerTBA: activeCharacter.tbaAddress,
        listingHash: listingHash,
        offeredGroschen: parsedGroschen,
        items: tradeItems,
        nonce: nonce,
        deadline: deadline,
      };

      const signature = await signTypedDataAsync({
        domain,
        types,
        primaryType: 'Offer',
        message
      });

      const res = await fetch('http://localhost:5000/api/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyerTbaAddress: activeCharacter.tbaAddress,
          merchantTbaAddress: selectedItem.seller,
          listingHash,
          offeredGroschen: parseEther(offerGroschen).toString(),
          items: tradeItems,
          nonce,
          deadline,
          buyerSignature: signature,
          chainId
        })
      });

      if (res.ok) {
        alert("✅ Offer submitted to Merchant successfully!");
        setShowOfferOverlay(false);
      } else {
        const errorData = await res.json();
        alert(`❌ Failed to submit offer: ${errorData.error}`);
      }

    } catch (err) {
      console.error("Offer failed:", err);
      alert(`❌ Error generating offer signature: ${err.message}`);
    } finally {
      setIsSubmittingOffer(false);
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto w-full flex flex-col lg:flex-row h-full gap-4 lg:gap-6 min-h-0">

      {/* LEFT COLUMN: ITEM DETAILS (RPG details & stats) */}
      <div className="w-full lg:w-1/4 bg-[#1a1814] text-parchment p-6 shadow-xl border-4 border-leather flex flex-col h-fit lg:h-full overflow-y-auto custom-scrollbar relative shrink-0">
        {selectedItem ? (
          <>
            <div className="flex items-start gap-4 mb-4">
              {selectedItem.imageUri ? (
                <img
                  src={selectedItem.imageUri}
                  alt={selectedItem.name}
                  className="w-24 h-24 object-cover bg-black/20 border border-leather/50 rounded shadow-inner cursor-pointer hover:opacity-80 transition-opacity"
                  onClick={() => window.open(selectedItem.imageUri, '_blank')}
                  title="View full image"
                />
              ) : (
                <span className="text-5xl bg-wood/40 p-3 border border-leather/50 rounded shadow-inner">⚔️</span>
              )}
              <div>
                <h2 className="text-gold font-serif text-2xl font-bold leading-tight hover:underline hover:text-gold/80 transition-all cursor-pointer">
                  <a href={selectedItem.tokenURI} target="_blank" rel="noopener noreferrer" title="View IPFS Metadata JSON">
                    {selectedItem.name}
                  </a>
                </h2>
                <p className="text-parchment/60 font-serif italic text-sm mt-1 mb-2">{selectedItem.type || "Item"}</p>
                {selectedMerchant && (
                  <div className="flex items-center gap-1.5 mt-1">
                    <div>
                      <span className="text-parchment/60 font-serif text-md font-semibold">
                        MERCHANT: {selectedMerchant.merchantName}
                      </span>
                      <span className="text-parchment/60 font-serif text-md font-semibold"> (ID: {selectedMerchant.tokenId})</span>
                    </div>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(`${selectedMerchant.merchantTbaAddress}`);
                        alert("Merchant Token Bound Address Copied!");
                      }}
                      className="text-parchment/40 hover:text-gold transition-colors shrink-0"
                      title="Copy Merchant Token Bound Address"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      </svg>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <p className="text-parchment/80 font-sans text-base leading-relaxed mb-6">
              {selectedItem.description || "A mysterious item offered for sale."}
            </p>

            <div className="mt-auto">
              <div className="border-b border-leather/30 pb-2 mb-3">
                <h3 className="font-serif text-gold tracking-widest text-sm uppercase">Item Details</h3>
              </div>
              <div className="space-y-2 font-sans text-sm">
                {selectedItem.stats ? (
                  Object.entries(selectedItem.stats).map(([key, value]) => {
                    const isLongString = typeof value === 'string' && value.length > 25;
                    const isScaledStat = ["Min. Streg", "Min. Agil", "Min. Intel", "Min. Repu"].includes(key);
                    const displayVal = isScaledStat ? formatEther(BigInt(value || 0)) : value;
                    return (
                      <div key={key} className={`flex ${isLongString ? 'flex-col items-start gap-1' : 'justify-between items-center'} border-b border-leather/20 pb-1`}>
                        <span className="text-parchment/70 shrink-0">{key}</span>
                        <span className={`text-parchment font-bold ${isLongString ? 'text-left' : 'text-right break-words'}`}>{displayVal}</span>
                      </div>
                    );
                  })
                ) : null}

                <div className="flex justify-between border-b border-leather/20 pb-1 pt-2">
                  <span className="text-parchment/70">Stock Available</span>
                  <span className="text-parchment font-bold">{selectedItem.amount}</span>
                </div>
                <div className="flex justify-between border-b border-leather/20 pb-1">
                  <span className="text-parchment/70">Price</span>
                  <span className="text-gold font-bold">{formatEther(BigInt(selectedItem.price))}g</span>
                </div>
                <div className="flex justify-between border-b border-leather/20 pb-1">
                  <span className="text-parchment/70">Expiry</span>
                  <span className="text-parchment font-bold">
                    {getExpiryDisplay(selectedItem.deadline)}
                  </span>
                </div>
                <div className="flex justify-between border-b border-leather/20 pb-1">
                  <span className="text-parchment/70">Haggle Rep Bonus</span>
                  <span className="text-emerald-500 font-bold">+{formatEther(BigInt(selectedItem.haggleRepBonus || 0))} REP</span>
                </div>
                <div className="flex justify-between border-b border-leather/20 pb-1">
                  <span className="text-parchment/70">Haggle Rep Penalty</span>
                  <span className="text-red-400 font-bold">-{formatEther(BigInt(selectedItem.haggleRepPenalty || 0))} REP</span>
                </div>
                {selectedItem.limitPerBuyer > 0 && (
                  <div className="flex justify-between border-b border-leather/20 pb-1">
                    <span className="text-parchment/70">Max Per Buyer</span>
                    <span className="text-red-400 font-bold font-sans">{selectedItem.limitPerBuyer} units</span>
                  </div>
                )}
                <div className="flex justify-between border-b border-leather/20 pb-1 pt-1">
                  <span className="text-parchment/70 font-semibold">Allowed Roles</span>
                  <span className="text-yellow-500 font-bold text-right wrap-break-word font-sans">
                    {allowedRolesDisplay}
                  </span>
                </div>
              </div>
              {buyerPermission.allowed ? (
                <>
                  <button onClick={() => setShowBuyOverlay(true)} className="mt-6 w-full bg-gold text-wood py-3 border-2 border-leather font-serif font-bold tracking-widest hover:bg-parchment hover:text-wood transition-colors shadow-lg uppercase">
                    Buy for {formatEther(BigInt(selectedItem.price))}g
                  </button>
                  <button onClick={() => setShowOfferOverlay(true)} className="mt-3 w-full bg-gold text-wood py-3 border-2 border-leather font-serif font-bold tracking-widest hover:bg-parchment hover:text-wood transition-colors shadow-lg uppercase">
                    Haggle
                  </button>
                </>
              ) : (
                <button disabled className="mt-6 w-full bg-red-950/40 text-red-400/60 py-3 border-2 border-red-900/40 font-serif font-bold tracking-widest cursor-not-allowed uppercase text-xs px-2">
                  {buyerPermission.reason}
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="h-full flex items-center justify-center text-parchment/50 font-serif italic text-center">
            {selectedMerchant?.inventory && selectedMerchant.inventory.length > 0 ? "Select an item to view its details." : "No items in this shop yet."}
          </div>
        )}
      </div>

      {/* MIDDLE COLUMN: MERCHANT'S SHOP */}
      <div className="w-full lg:w-2/4 bg-parchment text-wood p-4 lg:p-6 shadow-xl border-4 border-leather flex flex-col relative h-[600px] lg:h-full min-h-0">
        <div className="flex justify-between items-start md:items-end border-b-2 border-leather pb-4 mb-4 shrink-0 gap-4">
          <div className="flex flex-col md:flex-row md:items-center gap-4 flex-1 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="font-serif text-3xl lg:text-4xl tracking-widest uppercase wrap-break-word whitespace-normal leading-none">
                {selectedMerchant?.shopName || `${selectedMerchant?.merchantName}'s Shop`}
              </div>
            </div>
          </div>
          <div className="font-serif font-bold text-lg text-leather text-right shrink-0">
            <div className="text-sm opacity-80 uppercase tracking-widest">Market Tax</div>
            <div>2.5%</div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b-2 border-leather mb-4 font-serif text-base lg:text-xl shrink-0 overflow-x-auto custom-scrollbar whitespace-nowrap">
          <button className="px-4 lg:px-6 py-2 bg-leather text-parchment font-bold tracking-wider">All Items</button>
          <button className="px-4 lg:px-6 py-2 hover:bg-wood/10 tracking-wider transition-colors">Weapons</button>
          <button className="px-4 lg:px-6 py-2 hover:bg-wood/10 tracking-wider transition-colors">Armor</button>
          <button className="px-4 lg:px-6 py-2 hover:bg-wood/10 tracking-wider transition-colors">Consumables</button>
        </div>

        {/* Table Header - Hidden on mobile */}
        <div className="hidden md:grid grid-cols-7 gap-2 font-bold border-b-2 border-leather pb-2 mb-2 font-serif text-sm lg:text-lg tracking-wide shrink-0">
          <div className="col-span-2 pl-2">Item Name</div>
          <div className="text-center leading-tight">Stock</div>
          <div className="text-center leading-tight">Weight (g)</div>
          <div className="col-span-2 text-center leading-tight">Allowed Buyers</div>
          <div className="text-right leading-tight pr-2">Price</div>
        </div>

        {/* Table Rows */}
        <div className="flex-1 overflow-y-auto space-y-2 md:space-y-0 pr-1 md:pr-2 custom-scrollbar">
          {!selectedMerchant?.inventory || selectedMerchant.inventory.length === 0 ? (
            <div className="h-full flex items-center justify-center text-wood/50 font-serif italic text-center py-12">
              This merchant currently has no items for sale.
            </div>
          ) : (
            selectedMerchant.inventory.map((item) => {
              const isActive = selectedItem?._id === item._id;
              return (
                <div
                  key={item._id}
                  onClick={() => setSelectedItem(item)}
                  className={`flex flex-col md:grid md:grid-cols-7 gap-2 md:gap-2 md:items-center py-3 px-2 transition-colors border-b border-leather/30 rounded md:rounded-none cursor-pointer ${isActive ? 'bg-gold/40 shadow-inner border-y-2 border-wood/20' : 'bg-wood/10 md:bg-transparent hover:bg-wood/10'}`}
                >
                  {/* Image and Name */}
                  <div className="col-span-2 flex items-center justify-between md:justify-start gap-3">
                    <div className="flex items-center gap-2 lg:gap-3">
                      {item.imageUri ? (
                        <img src={item.imageUri} alt={item.name} className="w-8 h-8 object-cover border border-leather/50 rounded" />
                      ) : (
                        <span className="text-2xl bg-wood/40 md:bg-wood/5 p-1 border border-leather/50 md:border-leather/30 rounded shadow-inner md:shadow-sm">⚔️</span>
                      )}
                      <span className="font-serif text-base lg:text-lg font-bold md:font-normal tracking-wide">{item.name}</span>
                    </div>
                    {/* Mobile Value Top Right */}
                    <div className="md:hidden font-serif text-base font-bold drop-shadow-sm text-yellow-800">{formatEther(BigInt(item.price))}g</div>
                  </div>

                  {/* Desktop Only Columns */}
                  <div className="hidden md:block text-center font-serif text-base lg:text-lg">{item.amount}</div>
                  <div className="hidden md:block text-center font-serif text-base lg:text-lg">{item.stats?.Weight ?? '-'}</div>
                  <div className="hidden md:block text-center font-serif text-sm lg:text-base font-bold text-yellow-800 col-span-2 truncate px-1">
                    {getItemAllowedRolesDisplay(item)}
                  </div>
                  <div className="hidden md:block text-right font-serif text-base lg:text-lg font-bold drop-shadow-sm pr-1 text-yellow-800 break-all whitespace-normal col-span-1">{formatEther(BigInt(item.price))}g</div>

                  {/* Mobile Only Stats Row */}
                  <div className="md:hidden flex justify-between items-center text-xs font-serif border-t border-leather/30 pt-1 mt-1">
                    <span>Stock: <span className="font-bold">{item.amount}</span></span>
                    <span>Allowed: <span className="text-yellow-800 font-bold">{getItemAllowedRolesDisplay(item)}</span></span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* RIGHT COLUMN: AVAILABLE MERCHANTS */}
      <div className="w-full lg:w-1/4 bg-parchment text-wood border-4 border-leather p-4 lg:p-6 shadow-2xl flex flex-col shrink-0 lg:overflow-y-auto custom-scrollbar relative">
        <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-gold"></div>
        <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-gold"></div>
        <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-gold"></div>
        <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-gold"></div>

        <h3 className="text-leather font-serif font-bold text-sm tracking-widest uppercase mb-4 text-center">
          Available Merchants
        </h3>

        <div className="space-y-4">
          {merchants.map((merchant) => (
            <div
              key={merchant._id}
              onClick={() => {
                setSelectedMerchant(merchant);
                setSelectedItem(merchant.inventory && merchant.inventory.length > 0 ? merchant.inventory[0] : null);
              }}
              className={`p-4 border-2 cursor-pointer transition-all ${selectedMerchant?._id === merchant._id
                ? 'border-gold bg-wood/10 shadow-inner'
                : 'border-leather/30 hover:border-leather hover:bg-wood/5'
                }`}
            >
              <div className="text-center">
                <div className="font-serif text-xl text-leather font-bold mb-1">
                  Merchant {merchant.merchantName}
                </div>
                <div className="text-xs font-serif text-wood/60 font-bold mb-1.5 uppercase tracking-wider">
                  (ID: {merchant.tokenId})
                </div>
                <div className="text-sm font-sans text-wood italic font-semibold truncate">
                  {merchant.shopName || "General Store"}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* BUY CONFIRMATION OVERLAY */}
      {showBuyOverlay && selectedItem && selectedMerchant && (
        <div className="fixed inset-0 bg-[#0c0a08]/90 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-parchment text-wood p-4 md:p-5 w-full max-w-md border-4 border-double border-leather rounded shadow-2xl font-serif relative max-h-[95vh] overflow-y-auto custom-scrollbar">

            {/* Medieval corner brackets */}
            <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-gold"></div>
            <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-gold"></div>
            <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-gold"></div>
            <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-gold"></div>

            <div className="text-center font-bold text-xl lg:text-2xl tracking-widest text-leather uppercase border-b-2 border-leather pb-1.5 mb-3">
              ⚔️ Purchase Order ⚔️
            </div>

            {/* Item Flex Row */}
            <div className="flex gap-3 items-center bg-wood/5 border border-leather/20 p-2.5 rounded mb-3">
              {selectedItem.imageUri ? (
                <img
                  src={selectedItem.imageUri}
                  alt={selectedItem.name}
                  className="w-14 h-14 object-cover bg-black/10 border border-leather/50 rounded shadow-md shrink-0"
                />
              ) : (
                <span className="text-3xl bg-wood/20 p-2 border border-leather/30 rounded shadow-inner shrink-0">⚔️</span>
              )}
              <div className="min-w-0">
                <h3 className="text-leather text-lg font-bold leading-tight font-serif truncate">{selectedItem.name}</h3>
                <p className="text-wood/60 italic text-xs font-serif mt-0.5">{selectedItem.type || "Item"}</p>
              </div>
            </div>

            {/* Purchase Parameters Table */}
            <div className="space-y-2 font-serif text-sm border-b border-leather/30 pb-2 mb-3">

              {/* Merchant Details */}
              <div className="flex justify-between border-b border-leather/10 pb-1 font-sans">
                <span className="text-leather font-semibold font-serif text-xs md:text-sm">Merchant</span>
                <span className="text-wood font-bold text-xs md:text-sm">
                  {selectedMerchant.merchantName} <span className="text-leather/60 font-semibold text-[10px] md:text-xs font-serif">(ID: {selectedMerchant.tokenId})</span>
                </span>
              </div>

              {/* Merchant TBA Address */}
              <div className="flex justify-between border-b border-leather/10 pb-1 items-center font-sans">
                <span className="text-leather font-semibold font-serif text-xs md:text-sm">Merchant TBA</span>
                <div className="flex items-center gap-1">
                  <span className="text-wood font-mono text-[10px] md:text-xs font-bold bg-wood/5 px-1.5 py-0.5 rounded border border-leather/20">
                    {selectedMerchant.merchantTbaAddress.substring(0, 8)}...{selectedMerchant.merchantTbaAddress.substring(38)}
                  </span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(selectedMerchant.merchantTbaAddress);
                      alert("Merchant TBA Address Copied!");
                    }}
                    className="text-wood/50 hover:text-gold transition-colors shrink-0"
                    title="Copy Merchant TBA Address"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Stock Available */}
              <div className="flex justify-between border-b border-leather/10 pb-1 font-sans">
                <span className="text-leather font-semibold font-serif text-xs md:text-sm">Current Stock</span>
                <span className="text-wood font-bold text-xs md:text-sm">{selectedItem.amount} unit{selectedItem.amount > 1 ? 's' : ''}</span>
              </div>

              {/* Quantity Selector */}
              {(() => {
                const maxAllowed = selectedItem.limitPerBuyer > 0
                  ? Math.min(selectedItem.amount, selectedItem.limitPerBuyer)
                  : selectedItem.amount;
                return (
                  <div className="flex justify-between border-b border-leather/10 pb-1 items-center font-sans">
                    <span className="text-leather font-semibold font-serif text-xs md:text-sm">Quantity</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={purchaseQuantity <= 1}
                        onClick={() => {
                          setPurchaseQuantity(prev => Math.max(1, prev - 1));
                          setCheckoutTicket(null);
                        }}
                        className="w-6 h-6 bg-wood text-parchment flex items-center justify-center border border-leather hover:bg-gold hover:text-wood disabled:opacity-30 disabled:cursor-not-allowed select-none font-bold text-xs transition-colors"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min="1"
                        max={maxAllowed}
                        value={purchaseQuantity}
                        onChange={(e) => {
                          const val = Math.max(1, Math.min(maxAllowed, Number(e.target.value) || 1));
                          setPurchaseQuantity(val);
                          setCheckoutTicket(null);
                        }}
                        className="w-10 text-center bg-wood text-parchment py-0.5 border border-leather focus:outline-none font-sans font-bold text-xs"
                      />
                      <button
                        type="button"
                        disabled={purchaseQuantity >= maxAllowed}
                        onClick={() => {
                          setPurchaseQuantity(prev => Math.min(maxAllowed, prev + 1));
                          setCheckoutTicket(null);
                        }}
                        className="w-6 h-6 bg-wood text-parchment flex items-center justify-center border border-leather hover:bg-gold hover:text-wood disabled:opacity-30 disabled:cursor-not-allowed select-none font-bold text-xs transition-colors"
                      >
                        +
                      </button>
                      <span className="text-[10px] text-wood/50 font-serif font-semibold ml-0.5">
                        (Max: {maxAllowed})
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Price */}
              <div className="flex justify-between border-b border-leather/10 pb-1 font-sans">
                <span className="text-leather font-semibold font-serif text-xs md:text-sm">Price per Unit</span>
                <span className="text-yellow-800 font-bold text-xs md:text-sm">{formatEther(BigInt(selectedItem.price))}g</span>
              </div>

              {/* Total Price */}
              <div className="flex justify-between border-b border-leather/10 pb-1 font-sans pt-0.5">
                <span className="text-leather font-bold font-serif text-xs md:text-sm">Total Price</span>
                <span className="text-yellow-800 font-bold text-base md:text-lg">
                  {formatEther(BigInt(purchaseQuantity) * BigInt(selectedItem.price))}g
                </span>
              </div>
            </div>

            {/* Info Notice */}
            <div className="bg-[#12110e] text-parchment/80 p-2.5 rounded border border-gold/30 text-[10px] leading-normal font-sans mb-3">
              🛡️ <span className="text-gold font-serif font-bold uppercase tracking-wider">Realm Securities:</span> Confirming triggers an on-chain transaction fulfilling the EIP-712 listing. Groschen will transfer, and the Item NFT will mint to your Token Bound Address.
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-1.5 font-sans">
              {!checkoutTicket ? (
                <button
                  disabled={isTxPending || isConfirming || isFetchingTicket}
                  onClick={async () => {
                    if (!activeCharacter) {
                      alert("Please select a Character in your Dashboard first!");
                      return;
                    }
                    try {
                      setIsFetchingTicket(true);
                      const response = await fetch('http://localhost:5000/api/shop/checkout', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          buyerTbaAddress: activeCharacter.tbaAddress,
                          signature: selectedItem.signature,
                          quantity: purchaseQuantity,
                          marketplaceAddress: ADDRESSES[chainId]?.MARKETPLACE,
                          merchantTbaAddress: selectedMerchant.merchantTbaAddress,
                          chainId
                        })
                      });

                      const data = await response.json();
                      if (!response.ok) {
                        alert(`❌ Checkout Rejected: ${data.error}`);
                        setIsFetchingTicket(false);
                        return;
                      }

                      setCheckoutTicket(data);
                      setIsFetchingTicket(false);
                    } catch (err) {
                      console.error("Checkout fetch failed:", err);
                      alert(`❌ Checkout failed: ${err.message}`);
                      setIsFetchingTicket(false);
                    }
                  }}
                  className="w-full bg-leather hover:bg-gold text-parchment hover:text-wood py-2.5 border border-gold font-serif font-bold tracking-widest hover:shadow-lg transition-all uppercase text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isFetchingTicket ? 'Checking Realm Limits... ⏳' : 'Checkout ⚔️'}
                </button>
              ) : needsApproval ? (
                <button
                  disabled={isTxPending || isConfirming}
                  onClick={() => {
                    if (!activeCharacter) return;
                    setLastCheckoutData({ type: "APPROVE" });
                    
                    const encodedApprove = encodeFunctionData({
                      abi: groschenTokenABI,
                      functionName: 'approve',
                      args: [ADDRESSES[chainId]?.MARKETPLACE, totalPrice]
                    });

                    writeContract({
                      address: activeCharacter.tbaAddress,
                      abi: [
                        {
                          type: "function",
                          name: "executeCall",
                          inputs: [
                            { name: "to", type: "address" },
                            { name: "value", type: "uint256" },
                            { name: "data", type: "bytes" }
                          ],
                          stateMutability: "payable"
                        }
                      ],
                      functionName: 'executeCall',
                      args: [
                        ADDRESSES[chainId]?.GROSCHEN_TOKEN,
                        0n,
                        encodedApprove
                      ]
                    });
                  }}
                  className="w-full bg-[#1a1814] text-amber-500 border border-amber-600/50 py-2.5 rounded hover:bg-amber-900/30 hover:border-amber-500 hover:text-amber-400 transition-all font-serif font-bold uppercase tracking-wider text-sm shadow-[0_0_10px_rgba(245,158,11,0.1)] hover:shadow-[0_0_15px_rgba(245,158,11,0.2)] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isTxPending || isConfirming ? "Approving... ⏳" : "Approve Groschen 🛡️"}
                </button>
              ) : (
                <button
                  disabled={isTxPending || isConfirming}
                  onClick={async () => {
                  try {
                    const { voucher, operatorSignature } = checkoutTicket;

                    // Save checkout parameters to confirm to backend once mined
                    setLastCheckoutData({
                      signature: selectedItem.signature,
                      quantity: purchaseQuantity,
                      merchantTbaAddress: selectedMerchant.merchantTbaAddress
                    });

                    // 2. Prepare listing parameters matching the smart contract struct Listing
                    const listing = {
                      seller: selectedItem.seller,
                      sellerTokenId: BigInt(selectedItem.sellerTokenId),
                      tokenURI: selectedItem.tokenURI,
                      price: BigInt(selectedItem.price),
                      amount: BigInt(selectedItem.amount),
                      haggleRepBonus: BigInt(selectedItem.haggleRepBonus || 0),
                      haggleRepPenalty: BigInt(selectedItem.haggleRepPenalty || 0),
                      nonce: BigInt(selectedItem.nonce),
                      deadline: BigInt(selectedItem.deadline)
                    };

                    const contractVoucher = {
                      buyer: voucher.buyer,
                      listingHash: voucher.listingHash,
                      quantity: BigInt(voucher.quantity),
                      minReputation: BigInt(voucher.minReputation || "0"),
                      nonce: BigInt(voucher.nonce),
                      deadline: BigInt(voucher.deadline)
                    };

                    // 3. Encode the marketplace call
                    const encodedData = encodeFunctionData({
                      abi: marketplaceABI,
                      functionName: 'fulfillListingWithVoucher',
                      args: [
                        listing,
                        selectedItem.signature,
                        contractVoucher,
                        operatorSignature,
                        BigInt(activeCharacter.tokenId)
                      ]
                    });

                    // 4. Fire the smart contract transaction THROUGH the Character's TBA!
                    writeContract({
                      address: activeCharacter.tbaAddress,
                      abi: [
                        {
                          type: "function",
                          name: "executeCall",
                          inputs: [
                            { name: "to", type: "address" },
                            { name: "value", type: "uint256" },
                            { name: "data", type: "bytes" }
                          ],
                          stateMutability: "payable"
                        }
                      ],
                      functionName: 'executeCall',
                      args: [
                        ADDRESSES[chainId]?.MARKETPLACE,
                        0n,
                        encodedData
                      ]
                    });

                  } catch (err) {
                    console.error("Checkout failed:", err);
                    alert(`❌ Checkout failed: ${err.message}`);
                  }
                }}
                className="w-full bg-leather hover:bg-gold text-parchment hover:text-wood py-2.5 border border-gold font-serif font-bold tracking-widest hover:shadow-lg transition-all uppercase text-xs disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isTxPending ? 'Signing Decree... ⏳' : isConfirming ? 'Minting in Blockchain... ⛓️' : 'Confirm Purchase ⚔️'}
              </button>
              )}
              <button
                disabled={isTxPending || isConfirming}
                onClick={() => setShowBuyOverlay(false)}
                className="w-full bg-wood/10 hover:bg-wood/20 text-wood py-2 border border-leather/50 font-serif font-bold tracking-widest transition-colors uppercase text-xs disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Back to Realm
              </button>
            </div>

            {txError && (
              <div className="mt-3 p-2 bg-red-950/40 border border-red-900/50 text-red-400 text-[10px] text-center font-sans">
                Transaction Failed: {txError.shortMessage || txError.message}
              </div>
            )}

          </div>
        </div>
      )}

    {/* HAGGLE OFFER OVERLAY */}
      {showOfferOverlay && selectedItem && selectedMerchant && (
        <div className="fixed inset-0 bg-[#0c0a08]/90 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-parchment text-wood p-4 md:p-5 w-full max-w-md border-4 border-double border-leather rounded shadow-2xl font-serif relative max-h-[95vh] overflow-y-auto custom-scrollbar">

            {/* Medieval corner brackets */}
            <div className="absolute top-2 left-2 w-3 h-3 border-t-2 border-l-2 border-gold"></div>
            <div className="absolute top-2 right-2 w-3 h-3 border-t-2 border-r-2 border-gold"></div>
            <div className="absolute bottom-2 left-2 w-3 h-3 border-b-2 border-l-2 border-gold"></div>
            <div className="absolute bottom-2 right-2 w-3 h-3 border-b-2 border-r-2 border-gold"></div>

            <div className="text-center font-bold text-xl lg:text-2xl tracking-widest text-leather uppercase border-b-2 border-leather pb-1.5 mb-3">
              ⚔️ Propose Offer ⚔️
            </div>

            <div className="flex gap-3 items-center bg-wood/5 border border-leather/20 p-2.5 rounded mb-3">
              {selectedItem.imageUri ? (
                <img
                  src={selectedItem.imageUri}
                  alt={selectedItem.name}
                  className="w-14 h-14 object-cover bg-black/10 border border-leather/50 rounded shadow-md shrink-0"
                />
              ) : (
                <span className="text-3xl bg-wood/20 p-2 border border-leather/30 rounded shadow-inner shrink-0">⚔️</span>
              )}
              <div className="min-w-0">
                <h3 className="text-leather text-lg font-bold leading-tight font-serif truncate">{selectedItem.name}</h3>
                <p className="text-wood/60 italic text-xs font-serif mt-0.5">Original Price: {formatEther(BigInt(selectedItem.price))}g</p>
              </div>
            </div>

            <div className="space-y-4 font-serif text-sm border-b border-leather/30 pb-4 mb-4">
              <div>
                <label className="block text-leather font-bold mb-1">Offered Groschen (g)</label>
                <input
                  type="number"
                  value={offerGroschen}
                  onChange={(e) => setOfferGroschen(e.target.value)}
                  placeholder="e.g. 50"
                  className="w-full bg-wood/10 text-leather py-2 px-3 border border-leather focus:outline-none focus:border-gold font-sans"
                />
              </div>
              
              <div>
                <label className="block text-leather font-bold mb-1">Trade Items (Token IDs)</label>
                <input
                  type="text"
                  value={offerItemIds}
                  onChange={(e) => setOfferItemIds(e.target.value)}
                  placeholder="e.g. 104, 105 (Optional)"
                  className="w-full bg-wood/10 text-leather py-2 px-3 border border-leather focus:outline-none focus:border-gold font-sans"
                />
                <span className="text-[10px] text-wood/60 italic mt-1 block">Comma separated list of equipment token IDs you wish to trade.</span>
              </div>
            </div>

            <div className="space-y-2">
              <button
                disabled={isSubmittingOffer}
                onClick={submitOffer}
                className="w-full bg-leather hover:bg-gold text-parchment hover:text-wood py-2.5 border border-gold font-serif font-bold tracking-widest hover:shadow-lg transition-all uppercase text-xs disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmittingOffer ? 'Signing Decree... ⏳' : 'Send Offer to Merchant 📜'}
              </button>
              
              <button
                disabled={isSubmittingOffer}
                onClick={() => setShowOfferOverlay(false)}
                className="w-full bg-wood/10 hover:bg-wood/20 text-wood py-2 border border-leather/50 font-serif font-bold tracking-widest transition-colors uppercase text-xs disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
