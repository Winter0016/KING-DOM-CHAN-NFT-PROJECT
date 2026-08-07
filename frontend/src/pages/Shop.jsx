import React, { useState, useEffect, useMemo } from 'react';
import { useAccount, useSignTypedData, useWriteContract, useChainId, usePublicClient } from 'wagmi';
import { ADDRESSES } from '../constants/addresses';
import { marketplaceABI, groschenTokenABI } from '../constants/abis';
import { parseEther, getAddress, decodeErrorResult } from 'viem';
import { useDecimal } from '../context/DecimalContext';

export default function Shop({ activeCharacter, allRoles = [] }) {
  const { isConnected, address } = useAccount();
  const { formatValue } = useDecimal();
  const chainId = useChainId();
  const { mutateAsync: signTypedDataAsync } = useSignTypedData();
  const [shopItems, setShopItems] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null);
  const [customStats, setCustomStats] = useState([]);
  const [file, setFile] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [weight, setWeight] = useState("0.0");
  const [value, setValue] = useState("0.0");
  const [haggleRepBonus, setHaggleRepBonus] = useState("0.0");
  const [haggleRepPenalty, setHaggleRepPenalty] = useState("0.0");
  const [minStreg, setMinStreg] = useState("0.0");
  const [minAgil, setMinAgil] = useState("0.0");
  const [minIntel, setMinIntel] = useState("0.0");
  const [minRepu, setMinRepu] = useState("0.0");
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [selectedRoleHashes, setSelectedRoleHashes] = useState([]);
  const [shopName, setShopName] = useState("");
  const [isEditingName, setIsEditingName] = useState(false);
  const [newNameInput, setNewNameInput] = useState("");
  const [isInfiniteExpiry, setIsInfiniteExpiry] = useState(true);
  const [expiryDaysInput, setExpiryDaysInput] = useState("30");

  const [activeTab, setActiveTab] = useState('items'); // 'items' or 'offers'
  const [offers, setOffers] = useState([]);
  const [isProcessingOffer, setIsProcessingOffer] = useState(false);
  const { data: txHash, error: txError, isPending: isTxPending, writeContractAsync } = useWriteContract();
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

    // 3. Try to decode the custom revert hex using Shop's ABIs
    if (typeof rawHex === 'string' && rawHex.startsWith('0x')) {
      try {
        const combinedAbi = [...marketplaceABI, ...groschenTokenABI];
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

  const hasMerchantRole = useMemo(() => {
    return activeCharacter?.roles?.some(role => role.toUpperCase() === 'MERCHANT') || false;
  }, [activeCharacter]);

  const handleRename = async (e) => {
    e.preventDefault();
    if (!activeCharacter) return;
    if (!newNameInput.trim()) {
      alert("Please enter a valid shop name.");
      return;
    }

    setIsProcessing(true);
    setStatusText("Signing rename authorization...");

    try {
      const domain = { name: 'Kingdom of Chains Shop', version: '1' };
      const types = {
        RenameShop: [
          { name: 'shopName', type: 'string' },
          { name: 'merchantTbaAddress', type: 'address' }
        ]
      };

      const signature = await signTypedDataAsync({
        domain,
        types,
        primaryType: 'RenameShop',
        message: {
          shopName: newNameInput.trim(),
          merchantTbaAddress: activeCharacter.tbaAddress
        }
      });

      setStatusText("Saving new shop name...");
      const res = await fetch('http://localhost:5000/api/shop/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shopName: newNameInput.trim(),
          merchantTbaAddress: activeCharacter.tbaAddress,
          signature
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to rename shop');

      setShopName(data.shopName);
      setIsEditingName(false);
      alert("Shop renamed successfully!");
    } catch (err) {
      console.error(err);
      alert(`Error: ${err.message}`);
    } finally {
      setIsProcessing(false);
      setStatusText("");
    }
  };

  const handleRoleCheckboxChange = (roleHash, checked) => {
    if (roleHash === 'ANYONE') {
      if (checked) {
        setSelectedRoleHashes([]); // Checking ANYONE clears all specific roles
      }
    } else {
      if (checked) {
        setSelectedRoleHashes(prev => {
          const next = [...prev];
          if (!next.includes(roleHash)) {
            next.push(roleHash);
          }
          return next;
        });
      } else {
        setSelectedRoleHashes(prev => prev.filter(h => h !== roleHash));
      }
    }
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
    if (!activeCharacter?.tbaAddress) {
      setShopItems([]);
      setSelectedItem(null);
      setShopName("");
      setOffers([]);
      return;
    }
    fetch(`http://localhost:5000/api/shop/items?tbaAddress=${activeCharacter.tbaAddress}`)
      .then(res => res.json())
      .then(data => {
        setShopItems(data.items || []);
        setSelectedItem(data.items?.length > 0 ? data.items[0] : null);
        setShopName(data.shopName || "");
      })
      .catch(err => console.error('Failed to fetch shop items:', err));

    fetch(`http://localhost:5000/api/offers/${activeCharacter.tbaAddress}`)
      .then(res => res.json())
      .then(data => setOffers(data))
      .catch(err => console.error('Failed to fetch offers:', err));
    if (offers) {
      console.log("data offer: ", offers);
    } else {
      console.log("no data offer")
    }
  }, [activeCharacter, refreshTrigger]);

  const addStat = () => setCustomStats(prev => [...prev, { id: Date.now(), name: '', type: 'float', value: '' }]);
  const removeStat = (id) => setCustomStats(prev => prev.filter(s => s.id !== id));
  const updateStat = (id, field, val) => setCustomStats(prev => prev.map(s => s.id === id ? { ...s, [field]: val } : s));

  const handleAcceptOffer = async (offer) => {
    try {
      setIsProcessingOffer(true);

      const groschenTokenAddress = ADDRESSES[chainId]?.GROSCHEN_TOKEN ? getAddress(ADDRESSES[chainId].GROSCHEN_TOKEN) : undefined;
      const equipmentNftAddress = ADDRESSES[chainId]?.EQUIPMENT_NFT ? getAddress(ADDRESSES[chainId].EQUIPMENT_NFT) : undefined;
      const marketplaceAddress = ADDRESSES[chainId]?.MARKETPLACE ? getAddress(ADDRESSES[chainId].MARKETPLACE) : undefined;
      const buyerTbaAddress = offer.buyerTbaAddress ? getAddress(offer.buyerTbaAddress) : undefined;

      if (!groschenTokenAddress || !marketplaceAddress || !buyerTbaAddress) {
        throw new Error("Missing contract addresses or buyer TBA address.");
      }

      // 1. Check buyer TBA Groschen balance
      const buyerBalance = await publicClient.readContract({
        address: groschenTokenAddress,
        abi: groschenTokenABI,
        functionName: 'balanceOf',
        args: [buyerTbaAddress]
      });

      const requiredGroschen = BigInt(offer.offeredGroschen);
      if (buyerBalance < requiredGroschen) {
        alert(`❌ Insufficient Buyer Balance!\n\nThe buyer's TBA (${offer.buyerTbaAddress}) only has ${formatValue(buyerBalance)}g, but offered ${formatValue(requiredGroschen)}g.\n\nAccepting this offer would fail.`);
        setIsProcessingOffer(false);
        return;
      }

      // 2. Check trade items (NFTs) ownership and operator approval if items are offered
      if (offer.items && offer.items.length > 0) {
        if (!equipmentNftAddress) {
          throw new Error("Equipment NFT contract address not found for this network.");
        }

        // Verify operator approval for all
        const isApproved = await publicClient.readContract({
          address: equipmentNftAddress,
          abi: [
            {
              inputs: [
                { name: "owner", type: "address" },
                { name: "operator", type: "address" }
              ],
              name: "isApprovedForAll",
              outputs: [{ type: "bool" }],
              stateMutability: "view",
              type: "function"
            }
          ],
          functionName: "isApprovedForAll",
          args: [buyerTbaAddress, marketplaceAddress]
        });

        if (!isApproved) {
          alert(`❌ Buyer TBA Operator Approval Missing!\n\nThe buyer's TBA (${offer.buyerTbaAddress}) has not approved the Marketplace contract as an operator for Equipment NFTs.\n\nAccepting this offer would fail.`);
          setIsProcessingOffer(false);
          return;
        }

        // Verify ownership of each individual token
        for (const item of offer.items) {
          const owner = await publicClient.readContract({
            address: equipmentNftAddress,
            abi: [
              {
                inputs: [{ name: "tokenId", type: "uint256" }],
                name: "ownerOf",
                outputs: [{ type: "address" }],
                stateMutability: "view",
                type: "function"
              }
            ],
            functionName: "ownerOf",
            args: [BigInt(item.tokenId)]
          });

          if (getAddress(owner) !== buyerTbaAddress) {
            alert(`❌ Token Ownership Mismatch!\n\nThe buyer's TBA (${offer.buyerTbaAddress}) no longer owns trade item ID: ${item.tokenId}.\n\nAccepting this offer would fail.`);
            setIsProcessingOffer(false);
            return;
          }
        }
      }

      // 3. Request dynamically generated operator signature from backend checkout
      const checkoutRes = await fetch('http://localhost:5000/api/offers/accept-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offerId: offer._id,
          chainId
        })
      });

      const checkoutData = await checkoutRes.json();
      if (!checkoutRes.ok) {
        alert(`❌ Pre-Acceptance Checkout Failed: ${checkoutData.error}`);
        setIsProcessingOffer(false);
        return;
      }

      const operatorSignature = checkoutData.operatorSignature;

      const listing = {
        sellerTBA: getAddress(activeCharacter.tbaAddress),
        sellerTokenId: BigInt(activeCharacter.tokenId),
        tokenURI: offer.originalListing.tokenURI,
        price: BigInt(offer.originalListing.price),
        amount: BigInt(offer.originalListing.amount),
        haggleRepBonus: BigInt(offer.originalListing.haggleRepBonus),
        haggleRepPenalty: BigInt(offer.originalListing.haggleRepPenalty),
        nonce: BigInt(offer.originalListing.nonce),
        deadline: BigInt(offer.originalListing.deadline)
      };

      const offerData = {
        buyerTBA: offer.buyerTbaAddress,
        listingHash: offer.listingHash,
        quantity: BigInt(offer.quantity || 1),
        offeredGroschen: BigInt(offer.offeredGroschen),
        items: offer.items.map(item => ({ tokenId: BigInt(item.tokenId) })),
        nonce: BigInt(offer.nonce),
        deadline: BigInt(offer.deadline)
      };

      // 3.5. Simulate the offer fulfillment transaction first to catch any reverts/errors
      try {
        await publicClient.simulateContract({
          address: marketplaceAddress,
          abi: marketplaceABI,
          functionName: 'fulfillOffer',
          args: [
            listing,
            offerData,
            offer.buyerSignature,
            operatorSignature,
            BigInt(offer.buyerTokenId)
          ],
          account: address
        });
      } catch (simErr) {
        const revertReason = parseViemError(simErr);
        alert(`❌ Contract Reverted:\n\n${revertReason}`);
        setIsProcessingOffer(false);
        return;
      }

      const hash = await writeContractAsync({
        address: marketplaceAddress,
        abi: marketplaceABI,
        functionName: 'fulfillOffer',
        args: [
          listing,
          offerData,
          offer.buyerSignature,
          operatorSignature,
          BigInt(offer.buyerTokenId)
        ]
      });

      alert(`✅ Offer accepted! Transaction submitted: ${hash}`);

      await fetch('http://localhost:5000/api/offers/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offerId: offer._id })
      });

      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      console.error(err);
      alert(`❌ Failed to accept offer: ${parseViemError(err)}`);
    } finally {
      setIsProcessingOffer(false);
    }
  };

  const handleDeclineOffer = async (offer) => {
    try {
      setIsProcessingOffer(true);
      const response = await fetch('http://localhost:5000/api/offers/decline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offerId: offer._id,
          penalty: offer.hagglePenalty,
          chainId: chainId
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to decline offer');
      }

      alert('Offer declined successfully!');
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      console.error(err);
      alert(`❌ Failed to decline offer: ${err.message}`);
    } finally {
      setIsProcessingOffer(false);
    }
  };


  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!activeCharacter) {
      alert("No active character found. Please mint or select one in the Dashboard.");
      return;
    }
    if (activeCharacter.playerAddress && getAddress(activeCharacter.playerAddress) !== getAddress(address)) {
      alert(`❌ Character Ownership Mismatch!\n\nYour active character is owned by:\n${activeCharacter.playerAddress}\n\nBut your connected wallet is:\n${address}\n\nPlease switch wallets to list items.`);
      return;
    }
    if (!file) {
      alert("Please upload a PNG image for the item.");
      return;
    }
    if (!isInfiniteExpiry && (!expiryDaysInput || !expiryDaysInput.trim() || Number(expiryDaysInput) <= 0)) {
      alert("Please specify a valid number of days (minimum 1) for the listing expiry, or select 'Infinite'.");
      return;
    }
    const confirmUpload = window.confirm(
      "⚔️ PREPARING TO LIST SHOP ITEM ⚔️\n\n" +
      "1. The item image and RPG metadata JSON will be uploaded permanently to IPFS.\n" +
      "2. You will be prompted to sign a cryptographic Listing Authorization signature via your wallet.\n\n" +
      "⚠️ IMPORTANT: If you cancel the signature prompt in MetaMask after this step, the files will still occupy IPFS storage.\n\n" +
      "Would you like to proceed with the upload and signing?"
    );
    if (!confirmUpload) return;

    setIsProcessing(true);
    setStatusText("Uploading image to IPFS...");

    try {
      // 1. Upload Image to Pinata first to get imageUri
      const imageFormData = new FormData();
      imageFormData.append('image', file);

      const uploadRes = await fetch('http://localhost:5000/api/upload-image', {
        method: 'POST',
        body: imageFormData
      });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || 'Image upload failed');
      const imageUri = uploadData.imageUri;

      // 2. Compile and Upload Standard ERC-721 JSON Metadata to get tokenURI
      setStatusText("Uploading standard JSON metadata to IPFS...");
      const fd = new FormData(e.target);

      let stats = {
        Weight: Number(weight),
        "Min. Streg": parseEther(minStreg || '0').toString(),
        "Min. Agil": parseEther(minAgil || '0').toString(),
        "Min. Intel": parseEther(minIntel || '0').toString(),
        "Min. Repu": parseEther(minRepu || '0').toString()
      };

      customStats.forEach(stat => {
        if (stat.name.trim()) {
          stats[stat.name.trim()] = stat.type === 'float'
            ? Number(stat.value)
            : stat.value;
        }
      });

      const metadata = {
        name: fd.get('itemName'),
        description: fd.get('description'),
        image: imageUri,
        attributes: Object.entries(stats).map(([key, val]) => ({
          trait_type: key,
          value: val
        }))
      };

      const metaRes = await fetch('http://localhost:5000/api/upload-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(metadata)
      });
      const metaData = await metaRes.json();
      if (!metaRes.ok) throw new Error(metaData.error || 'Metadata upload failed');
      const tokenURI = metaData.tokenURI;

      // 3. Request EIP-712 Signature
      setStatusText("Waiting for signature...");

      const nonce = (Date.now() + Math.floor(Math.random() * 1000)).toString(); // Unique salt as string for precision

      // Calculate Expiry Deadline dynamically based on custom user choices
      let deadline;
      if (isInfiniteExpiry) {
        // Use type(uint256).max as the infinite deadline
        deadline = "115792089237316195423570985008687907853269984665640564039457584007913129639935";
      } else {
        const days = Number(expiryDaysInput) || 30;
        deadline = (Math.floor(Date.now() / 1000) + days * 24 * 60 * 60).toString();
      }


      const priceInWei = parseEther(value || '0');
      const haggleRepBonusWei = parseEther(haggleRepBonus || '0');
      const haggleRepPenaltyWei = parseEther(haggleRepPenalty || '0');

      const domain = {
        name: 'KingdomMarketplace',
        version: '1',
        chainId: chainId,
        verifyingContract: ADDRESSES[chainId]?.MARKETPLACE
      };

      const types = {
        Listing: [
          { name: 'sellerTBA', type: 'address' },
          { name: 'sellerTokenId', type: 'uint256' },
          { name: 'tokenURI', type: 'string' },
          { name: 'price', type: 'uint256' },
          { name: 'amount', type: 'uint256' },
          { name: 'haggleRepBonus', type: 'uint256' },
          { name: 'haggleRepPenalty', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
          { name: 'deadline', type: 'uint256' }
        ]
      };

      const signature = await signTypedDataAsync({
        domain,
        types,
        primaryType: 'Listing',
        message: {
          // sellerTBA: the merchant's Token Bound Account address.
          // Consistent with voucher.buyer (TBA) and offer.buyerTBA (TBA).
          sellerTBA: getAddress(activeCharacter.tbaAddress),
          sellerTokenId: BigInt(activeCharacter.tokenId),
          tokenURI,
          price: priceInWei,
          amount: BigInt(fd.get('amount') || 1),
          haggleRepBonus: haggleRepBonusWei,
          haggleRepPenalty: haggleRepPenaltyWei,
          nonce: BigInt(nonce),
          deadline: BigInt(deadline)
        }
      });

      setStatusText("Saving to Database...");

      // 4. Save to Backend Database
      const itemData = {
        name: fd.get('itemName'),
        description: fd.get('description'),
        type: fd.get('itemType'),
        stats: stats,
        amount: Number(fd.get('amount') || 1),
        price: priceInWei.toString(),
        imageUri,
        tokenURI,
        allowedRoles: selectedRoleHashes,

        haggleRepBonus: haggleRepBonusWei.toString(),
        haggleRepPenalty: haggleRepPenaltyWei.toString(),
        limitPerBuyer: Number(fd.get('limitPerBuyer') || 0),
        nonce,
        deadline
      };

      const addRes = await fetch('http://localhost:5000/api/shop/add-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemData,
          signature,
          merchantTbaAddress: activeCharacter.tbaAddress,
          chainId  // Send chainId so the backend can build the correct EIP-712 domain
        })
      });

      const addData = await addRes.json();
      if (!addRes.ok) throw new Error(addData.error || 'Failed to add item to database');


      setStatusText("Success!");
      alert("Item added successfully! It is now securely registered to your merchant character.");
      e.target.reset();
      setFile(null);
      setCustomStats([]);
      setSelectedRoleHashes([]);
      setWeight("0.0");
      setValue("0.0");
      setHaggleRepBonus("0.0");
      setHaggleRepPenalty("0.0");
      setMinStreg("0.0");
      setMinAgil("0.0");
      setMinIntel("0.0");
      setMinRepu("0.0");
      setIsInfiniteExpiry(true);
      setExpiryDaysInput("30");
      setRefreshTrigger(prev => prev + 1);
    } catch (err) {
      console.error(err);
      alert(`Error: ${err.message}`);
    } finally {
      setIsProcessing(false);
      setStatusText("");
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto w-full flex flex-col lg:flex-row-reverse gap-4 lg:gap-6 lg:h-full">

      {/* Right Column - Merchant Form */}
      <div className="w-full lg:w-1/4 bg-parchment text-wood p-4 lg:pt-9 shadow-xl border-4 border-leather flex flex-col h-fit lg:h-full overflow-y-auto custom-scrollbar relative shrink-0">


        <div className="text-center font-serif text-2xl lg:text-3xl font-bold tracking-widest mb-4 uppercase border-b-2 border-leather pb-3">
          Add to Shop
        </div>

        {isConnected ? (
          !activeCharacter ? (
            <div className="h-full flex items-center justify-center text-wood/60 font-serif italic text-center p-4">
              Please select an active character in the Dashboard first.
            </div>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
              {!hasMerchantRole && (
                <div className="mb-2 p-3 bg-red-950/20 border border-red-900/40 text-red-700 font-sans text-xs text-center font-semibold rounded">
                  ⚠️ Restricted: Your active character "{activeCharacter.onChainName}" does not have the MERCHANT role. Only Merchants can list items in the shop.
                </div>
              )}

              {/* Image Upload */}
              <div>
                <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Item Image (PNG)</label>
                <div className={`w-full h-28 bg-wood/10 border-2 border-dashed border-leather/50 flex flex-col items-center justify-center relative transition-colors ${hasMerchantRole ? 'cursor-pointer hover:bg-wood/20 hover:border-gold' : 'cursor-not-allowed opacity-50'}`}>
                  <input type="file" accept="image/png" disabled={!hasMerchantRole} onChange={(e) => setFile(e.target.files[0])} className="absolute inset-0 opacity-0 cursor-pointer disabled:cursor-not-allowed" />
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-wood/50 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  <span className="text-xs font-serif text-wood/70 font-bold uppercase tracking-wider text-center px-2">
                    {file ? file.name : "Upload PNG"}
                  </span>
                </div>
              </div>

              {/* Item Name */}
              <div>
                <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Item Name</label>
                <input type="text" name="itemName" required disabled={!hasMerchantRole} placeholder="e.g. Legendary Sword" className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
              </div>

              {/* Type */}
              <div>
                <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Type of Item</label>
                <input type="text" name="itemType" required disabled={!hasMerchantRole} placeholder="e.g. Weapon - Sword" className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
              </div>

              {/* Description */}
              <div>
                <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Description</label>
                <textarea name="description" required rows="3" disabled={!hasMerchantRole} placeholder="Describe the item's lore and uses..." className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold resize-none custom-scrollbar disabled:opacity-50 disabled:cursor-not-allowed"></textarea>
              </div>

              {/* Dynamic Stats */}
              <div className="border-t border-leather/30 pt-2 mt-1">
                <div className="flex justify-between items-center mb-2">
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70">Custom Stats</label>
                  <button type="button" onClick={addStat} disabled={!hasMerchantRole} className="text-xs bg-wood text-parchment px-2 py-1 border border-leather hover:border-gold transition-colors disabled:opacity-50 disabled:cursor-not-allowed">+ Add Stat</button>
                </div>
                {customStats.map(stat => (
                  <div key={stat.id} className="flex gap-1 mb-2 items-center">
                    <input type="text" placeholder="Stat name" disabled={!hasMerchantRole} value={stat.name} onChange={e => updateStat(stat.id, 'name', e.target.value)} className="flex-1 bg-wood text-parchment py-1 px-1.5 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                    <select value={stat.type} disabled={!hasMerchantRole} onChange={e => updateStat(stat.id, 'type', e.target.value)} className="bg-wood text-parchment py-1 px-1 border border-leather font-sans text-xs focus:outline-none focus:border-gold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                      <option value="float">Float</option>
                      <option value="string">String</option>
                    </select>
                    <input type={stat.type === 'float' ? 'number' : 'text'} disabled={!hasMerchantRole} step={stat.type === 'float' ? '0.1' : undefined} min={stat.type === 'float' ? '0' : undefined} placeholder="Value" value={stat.value} onChange={e => {
                      const val = e.target.value;
                      if (stat.type === 'float') {
                        if (val === '' || /^\d*\.?\d{0,1}$/.test(val)) {
                          updateStat(stat.id, 'value', val);
                        }
                      } else {
                        updateStat(stat.id, 'value', val);
                      }
                    }} className="w-16 bg-wood text-parchment py-1 px-1.5 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                    <button type="button" disabled={!hasMerchantRole} onClick={() => removeStat(stat.id)} className="text-red-400 hover:text-red-200 text-sm font-bold px-1 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">✕</button>
                  </div>
                ))}
              </div>

              {/* Stats */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Value (Groschen)</label>
                  <input type="number" name="value" required min="0" step="0.1" disabled={!hasMerchantRole} value={value} onChange={e => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d{0,1}$/.test(val)) setValue(val);
                  }} placeholder="e.g. 150.0" className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Amount / Stock</label>
                  <input type="number" name="amount" defaultValue="1" min="1" disabled={!hasMerchantRole} className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Weight (g)</label>
                  <input type="number" name="weight" min="0" step="0.1" disabled={!hasMerchantRole} value={weight} onChange={e => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d{0,1}$/.test(val)) setWeight(val);
                  }} className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Min. Streg</label>
                  <input type="number" name="minStreg" required min="0" step="0.1" disabled={!hasMerchantRole} value={minStreg} onChange={e => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d{0,1}$/.test(val)) setMinStreg(val);
                  }} placeholder="e.g. 10.0" className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Min. Agil</label>
                  <input type="number" name="minAgil" required min="0" step="0.1" disabled={!hasMerchantRole} value={minAgil} onChange={e => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d{0,1}$/.test(val)) setMinAgil(val);
                  }} placeholder="e.g. 10.0" className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Min. Intel</label>
                  <input type="number" name="minIntel" required min="0" step="0.1" disabled={!hasMerchantRole} value={minIntel} onChange={e => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d{0,1}$/.test(val)) setMinIntel(val);
                  }} placeholder="e.g. 10.0" className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Min. Repu</label>
                  <input type="number" name="minRepu" required min="0" step="0.1" disabled={!hasMerchantRole} value={minRepu} onChange={e => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d{0,1}$/.test(val)) setMinRepu(val);
                  }} placeholder="e.g. 10.0" className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Listing Expiry (Days)</label>
                  <div className="flex gap-2 items-center">
                    <input
                      type="number"
                      name="expiryDays"
                      min="1"
                      required={!isInfiniteExpiry}
                      disabled={isInfiniteExpiry || !hasMerchantRole}
                      value={isInfiniteExpiry ? "" : expiryDaysInput}
                      onChange={e => {
                        const val = e.target.value;
                        if (val === '' || /^\d*$/.test(val)) {
                          setExpiryDaysInput(val);
                        }
                      }}
                      placeholder="♾️ Infinite"
                      className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                    <label className={`flex items-center gap-1.5 font-sans text-xs text-wood font-bold select-none shrink-0 ${hasMerchantRole ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}>
                      <input
                        type="checkbox"
                        checked={isInfiniteExpiry}
                        disabled={!hasMerchantRole}
                        onChange={e => setIsInfiniteExpiry(e.target.checked)}
                        className="accent-leather cursor-pointer w-3.5 h-3.5 disabled:cursor-not-allowed"
                      />
                      <span>Infinite</span>
                    </label>
                  </div>
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Haggle Bonus (+)</label>
                  <input type="number" name="haggleRepBonus" required min="0" step="0.1" disabled={!hasMerchantRole} value={haggleRepBonus} onChange={e => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d{0,1}$/.test(val)) setHaggleRepBonus(val);
                  }} placeholder="e.g. 10.0" className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Haggle Penalty (-)</label>
                  <input type="number" name="haggleRepPenalty" required min="0" step="0.1" disabled={!hasMerchantRole} value={haggleRepPenalty} onChange={e => {
                    const val = e.target.value;
                    if (val === '' || /^\d*\.?\d{0,1}$/.test(val)) setHaggleRepPenalty(val);
                  }} placeholder="e.g. 5.0" className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                </div>
                <div>
                  <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-0.5">Max per Buyer</label>
                  <input type="number" name="limitPerBuyer" defaultValue="0" min="0" disabled={!hasMerchantRole} placeholder="0 = No Limit" className="w-full bg-wood text-parchment py-1.5 px-2 border border-leather font-sans text-xs focus:outline-none focus:border-gold disabled:opacity-50 disabled:cursor-not-allowed" />
                </div>
              </div>

              {/* Allowed Buyer Roles */}
              <div className="border-t border-leather/30 pt-2 mt-1">
                <label className="text-[10px] uppercase font-bold tracking-widest text-wood/70 block mb-1">Allowed Buyer Roles</label>
                <div className="bg-wood/10 border border-leather/50 p-2.5 rounded flex flex-col gap-2">
                  <label className={`flex items-center gap-2 font-sans text-sm text-wood font-bold select-none ${hasMerchantRole ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}>
                    <input
                      type="checkbox"
                      checked={selectedRoleHashes.length === 0}
                      disabled={!hasMerchantRole}
                      onChange={(e) => handleRoleCheckboxChange('ANYONE', e.target.checked)}
                      className="accent-leather cursor-pointer w-3.5 h-3.5 disabled:cursor-not-allowed"
                    />
                    <span>⚔️ Anyone</span>
                  </label>
                  {allRoles.map(role => (
                    <label key={role._id} className={`flex items-center gap-2 font-sans text-sm text-wood font-semibold select-none pl-2 border-l-2 border-leather/30 ${hasMerchantRole ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}>
                      <input
                        type="checkbox"
                        checked={selectedRoleHashes.includes(role.hash)}
                        disabled={!hasMerchantRole}
                        onChange={(e) => handleRoleCheckboxChange(role.hash, e.target.checked)}
                        className="accent-leather cursor-pointer w-3.5 h-3.5 disabled:cursor-not-allowed"
                      />
                      <span>🛡️ {role.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Add Button */}
              <button type="submit" disabled={isProcessing || !hasMerchantRole} className="mt-2 w-full bg-leather text-parchment py-3 border-2 border-gold font-serif font-bold tracking-widest hover:bg-gold hover:text-wood transition-colors shadow-lg disabled:opacity-50 disabled:cursor-not-allowed">
                {isProcessing ? statusText : "SIGN & ADD ITEM"}
              </button>
            </form>
          )
        ) : (
          <div className="h-full flex items-center justify-center text-wood/60 font-serif italic text-center p-4">
            Connect your wallet to add items to the shop.
          </div>
        )}
      </div>

      {/* Middle Column - Shop Listings */}
      <div className="w-full lg:w-2/4 bg-parchment text-wood p-4 lg:p-6 shadow-xl border-4 border-leather flex flex-col relative h-[600px] lg:h-full min-h-0">
        <div className="flex justify-between items-start md:items-end border-b-2 border-leather pb-4 mb-4 shrink-0 gap-4">
          <div className="flex flex-col md:flex-row md:items-center gap-4 flex-1 min-w-0">
            {isEditingName ? (
              <form onSubmit={handleRename} className="flex items-center gap-2 w-full max-w-md">
                <input
                  type="text"
                  value={newNameInput}
                  onChange={e => setNewNameInput(e.target.value)}
                  placeholder="e.g. Weapon Smith"
                  className="flex-1 bg-wood text-parchment py-1.5 px-3 border border-leather font-serif text-base focus:outline-none focus:border-gold"
                  maxLength={30}
                  disabled={!hasMerchantRole}
                  required
                />
                <button
                  type="submit"
                  disabled={isProcessing || !hasMerchantRole}
                  className="bg-leather text-parchment px-3 py-1.5 border border-gold hover:bg-gold hover:text-wood font-serif text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingName(false)}
                  className="bg-wood/20 text-parchment px-3 py-1.5 border border-leather/50 hover:bg-wood/40 font-serif text-xs font-bold uppercase tracking-wider transition-colors"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-3 min-w-0">
                <div className="font-serif text-3xl lg:text-4xl tracking-widest uppercase wrap-break-word whitespace-normal leading-none">
                  {shopName || `${activeCharacter?.onChainName || "Your"} Shop`}
                </div>
                {isConnected && activeCharacter && (
                  <button
                    onClick={() => {
                      setNewNameInput(shopName || `${activeCharacter?.onChainName || "Your"} Shop`);
                      setIsEditingName(true);
                    }}
                    className="text-leather hover:text-gold transition-colors p-1"
                    title="Rename Shop"
                    disabled={!hasMerchantRole}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                    </svg>
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="font-serif font-bold text-lg text-leather text-right shrink-0">
            <div className="text-sm opacity-80 uppercase tracking-widest">Market Tax</div>
            <div>2.5%</div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b-2 border-leather mb-4 font-serif text-base lg:text-xl shrink-0 overflow-x-auto custom-scrollbar whitespace-nowrap gap-10">
          <button onClick={() => setActiveTab('items')} className={`px-4 lg:px-6 py-2 font-bold tracking-wider transition-colors ${activeTab === 'items' ? 'bg-leather text-parchment' : 'hover:bg-wood/10'}`}>Shop Items</button>
          <button onClick={() => setActiveTab('offers')} className={`px-4 lg:px-6 py-2 font-bold tracking-wider transition-colors ${activeTab === 'offers' ? 'bg-leather text-parchment' : 'hover:bg-wood/10'}`}>Offers</button>
        </div>

        {activeTab === 'items' ? (
          <>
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
              {shopItems.length === 0 ? (
                <div className="h-full flex items-center justify-center text-wood/50 font-serif italic text-center py-12">
                  No items listed yet.
                </div>
              ) : shopItems.map((item) => {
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
                        {item.imageUri
                          ? <img src={item.imageUri} alt={item.name} className="w-8 h-8 object-cover border border-leather/50 rounded" />
                          : <span className="text-2xl bg-wood/40 md:bg-wood/5 p-1 border border-leather/50 md:border-leather/30 rounded shadow-inner md:shadow-sm">⚔️</span>
                        }
                        <span className="font-serif text-base lg:text-lg font-bold md:font-normal tracking-wide">{item.name}</span>
                      </div>
                      {/* Mobile Value Top Right */}
                      <div className="md:hidden font-serif text-base font-bold drop-shadow-sm text-yellow-800">{formatValue(item.price)}g</div>
                    </div>

                    {/* Desktop Only Columns */}
                    <div className="hidden md:block text-center font-serif text-base lg:text-lg">{item.amount}</div>
                    <div className="hidden md:block text-center font-serif text-base lg:text-lg">{item.stats?.Weight ?? '-'}</div>
                    <div className="hidden md:block text-center font-serif text-sm lg:text-base font-bold text-yellow-800 col-span-2 truncate px-1">
                      {getItemAllowedRolesDisplay(item)}
                    </div>
                    <div className="hidden md:block text-right font-serif text-base lg:text-lg font-bold drop-shadow-sm pr-1 text-yellow-800 break-all whitespace-normal col-span-1">{formatValue(item.price)}g</div>

                    {/* Mobile Only Stats Row */}
                    <div className="md:hidden flex justify-between items-center text-xs font-serif border-t border-leather/30 pt-1 mt-1">
                      <span>Stock: <span className="font-bold">{item.amount}</span></span>
                      <span>Allowed: <span className="text-yellow-800 font-bold">{getItemAllowedRolesDisplay(item)}</span></span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="flex-1 overflow-y-auto space-y-4 pr-1 md:pr-2 custom-scrollbar">
            {offers.length === 0 ? (
              <div className="h-full flex items-center justify-center text-wood/50 font-serif italic text-center py-12">
                No pending offers at the moment.
              </div>
            ) : offers.map(offer => (
              <div key={offer._id} className="bg-wood/10 border border-leather/30 p-4 relative">
                <div className="flex flex-col sm:flex-row justify-between items-start gap-4 mb-2">
                  <div className="flex gap-3 items-center">
                    {offer.imageUri ? (
                      <img src={offer.imageUri} alt={offer.itemName} className="w-12 h-12 object-cover border border-leather/50 rounded shrink-0 shadow" />
                    ) : (
                      <div className="w-12 h-12 flex items-center justify-center text-3xl bg-wood/20 border border-leather/50 rounded shrink-0 shadow-inner">⚔️</div>
                    )}
                    <div>
                      <h4 className="font-serif text-lg font-bold">
                        Offer for: {offer.itemName}
                        {offer.quantity && (
                          <span className="text-xs text-wood/70 font-sans ml-2 bg-wood/20 px-1.5 py-0.5 rounded border border-leather/20 inline-block align-middle">
                            x{offer.quantity}
                          </span>
                        )}
                      </h4>
                      <p className="font-sans text-sm text-wood">From: <span className="font-bold">{offer.buyerName}</span> <span className="text-[10px] text-wood/50">(TBA: {offer.buyerTbaAddress.substring(0, 8)}...)</span></p>
                    </div>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <div className="text-xs uppercase tracking-widest text-wood/70 font-bold mb-1">Offered Amount</div>
                    <div className="font-bold text-xl text-yellow-800 drop-shadow-sm">{formatValue(offer.offeredGroschen)}g</div>
                  </div>
                </div>

                {offer.items && offer.items.length > 0 && (
                  <div className="mb-3">
                    <span className="text-xs font-bold uppercase text-wood/70">Trade Items Included: </span>
                    <span className="font-mono text-sm">{offer.items.map(i => i.tokenId).join(', ')}</span>
                  </div>
                )}

                {offer.hagglePenalty > 0 && (
                  <div className="text-lg font-bold text-red-900 bg-red-950/20 inline-block px-2 py-1 border border-red-900/50 mb-3">
                    ⚠️ Declining this offer will slash {formatValue(offer.hagglePenalty)} REP from the buyer.
                  </div>
                )}

                {isTxPending && <div className="text-sm font-bold mb-2 text-center">Transaction pending... Check wallet.</div>}

                <div className="flex gap-3 mt-2">
                  <button
                    disabled={isProcessingOffer || isTxPending}
                    onClick={() => handleAcceptOffer(offer)}
                    className="flex-1 bg-gold hover:bg-parchment text-wood py-2 font-serif font-bold uppercase tracking-widest border border-leather transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    Accept Offer
                  </button>
                  <button
                    disabled={isProcessingOffer || isTxPending}
                    onClick={() => handleDeclineOffer(offer)}
                    className="flex-1 bg-red-950/40 hover:bg-red-900 text-red-400 py-2 font-serif font-bold uppercase tracking-widest border border-red-900/50 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    Decline Offer
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Left Column - Item Info */}
      <div className="w-full lg:w-1/4 bg-[#1a1814] text-parchment p-6 shadow-xl border-4 border-leather flex flex-col h-fit lg:h-full overflow-y-auto custom-scrollbar relative shrink-0">
        {selectedItem ? (
          <>
            <div className="flex items-start gap-4 mb-4">
              {selectedItem.imageUri
                ? <img src={selectedItem.imageUri} alt={selectedItem.name} className="w-24 h-24 object-cover bg-black/20 border border-leather/50 rounded shadow-inner cursor-pointer hover:opacity-80 transition-opacity" onClick={() => window.open(selectedItem.imageUri, '_blank')} title="View full image" />
                : <span className="text-5xl bg-wood/40 p-3 border border-leather/50 rounded shadow-inner">⚔️</span>
              }
              <div>
                <h2 className="text-gold font-serif text-2xl font-bold leading-tight hover:underline hover:text-gold/80 transition-all cursor-pointer">
                  <a href={selectedItem.tokenURI} target="_blank" rel="noopener noreferrer" title="View IPFS Metadata JSON">
                    {selectedItem.name}
                  </a>
                </h2>
                <p className="text-parchment/60 font-serif italic text-sm mt-1 mb-2">{selectedItem.type || "Item"}</p>
                {selectedItem.merchantName && (
                  <div className="flex items-center">
                    <div>
                      <span className="text-parchment/60 font-serif text-md font-semibold">MERCHANT: {selectedItem.merchantName}</span>
                      <span className="text-parchment/60 font-serif text-md font-semibold"> (ID: {selectedItem.tokenId})</span>
                    </div>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(`${selectedItem.merchantTbaAddress}`);
                        alert("Merchant Token Bound Address Copied!");
                      }}
                      className="text-parchment/40 hover:text-gold transition-colors"
                      title="Copy Merchant Token Bound Address"
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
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
                    const displayVal = isScaledStat ? formatValue(value || 0) : value;
                    return (
                      <div key={key} className={`flex ${isLongString ? 'flex-col items-start gap-1' : 'justify-between items-center'} border-b border-leather/20 pb-1`}>
                        <span className="text-parchment/70 shrink-0">{key}</span>
                        <span className={`text-parchment font-bold ${isLongString ? 'text-left' : 'text-right wrap-break-word'}`}>{displayVal}</span>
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
                  <span className="text-gold font-bold">{formatValue(selectedItem.price)}g</span>
                </div>
                <div className="flex justify-between border-b border-leather/20 pb-1">
                  <span className="text-parchment/70">Expiry</span>
                  <span className="text-parchment font-bold">
                    {getExpiryDisplay(selectedItem.deadline)}
                  </span>
                </div>
                <div className="flex justify-between border-b border-leather/20 pb-1">
                  <span className="text-parchment/70">Haggle Rep Bonus</span>
                  <span className="text-emerald-500 font-bold">+{formatValue(selectedItem.haggleRepBonus || 0)} REP</span>
                </div>
                <div className="flex justify-between border-b border-leather/20 pb-1">
                  <span className="text-parchment/70">Haggle Rep Penalty</span>
                  <span className="text-red-400 font-bold font-sans">-{formatValue(selectedItem.haggleRepPenalty || 0)} REP</span>
                </div>
                {selectedItem.limitPerBuyer > 0 && (
                  <div className="flex justify-between border-b border-leather/20 pb-1">
                    <span className="text-parchment/70">Max Per Buyer</span>
                    <span className="text-red-400 font-bold font-sans">{selectedItem.limitPerBuyer} units</span>
                  </div>
                )}
                <div className="flex justify-between border-b border-leather/20 pb-1 pt-1">
                  <span className="text-parchment/70 font-semibold">Allowed Roles</span>
                  <span className="text-yellow-500 font-bold text-right wrap-break-word">
                    {allowedRolesDisplay}
                  </span>
                </div>
              </div>
              {buyerPermission.allowed ? (
                <button
                  onClick={() => window.location.href = '/market'}
                  className="mt-6 w-full bg-gold text-wood py-2 border-2 border-leather font-serif font-bold tracking-widest hover:bg-parchment hover:text-wood transition-colors shadow-lg uppercase"
                >
                  Buy Item in Market
                </button>
              ) : (
                <button disabled className="mt-6 w-full bg-red-950/40 text-red-400/60 py-2 border-2 border-red-900/40 font-serif font-bold tracking-widest cursor-not-allowed uppercase">
                  {buyerPermission.reason}
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="h-full flex items-center justify-center text-parchment/50 font-serif italic text-center">
            {shopItems.length === 0 ? "No items in the shop yet." : "Select an item to view its details."}
          </div>
        )}
      </div>

    </div>
  );
}
