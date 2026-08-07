import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import multer from 'multer';
import axios from 'axios';
import FormData from 'form-data';
import { createPublicClient, createWalletClient, http, verifyTypedData, keccak256, encodeAbiParameters, stringToBytes, parseEventLogs, formatEther, parseEther, getAddress, decodeFunctionData } from 'viem';
import { sepolia, arbitrumSepolia } from 'viem/chains';

import characterNFTJSON from '../frontend/src/constants/CharacterNFT.json' with { type: 'json' };
const characterNFTABI = characterNFTJSON.abi;
import marketplaceJSON from '../frontend/src/constants/Marketplace.json' with { type: 'json' };
const marketplaceContractABI = marketplaceJSON.abi;
import Character from './models/Character.js';
import Role from './models/Role.js';
import Shop from './models/Shop.js';
import Offer from './models/Offer.js';
import Proposal from './models/Proposal.js';
import Job from './models/Job.js';
import { privateKeyToAccount } from 'viem/accounts';
import PurchaseHistory from './models/PurchaseHistory.js';
import governorJSON from '../frontend/src/constants/Governor.json' with { type: 'json' };
const governorABI = governorJSON.abi;
import jobBoardJSON from '../frontend/src/constants/JobBoard.json' with { type: 'json' };
const jobBoardABI = jobBoardJSON.abi;

// Load environment variables from .env configuration file (forces reload)
dotenv.config();

let OPERATOR_PRIVATE_KEY = process.env.OPERATOR_PRIVATE_KEY;
if (!OPERATOR_PRIVATE_KEY) {
  console.error("❌ ERROR: OPERATOR_PRIVATE_KEY is missing from .env!");
  process.exit(1);
}
// Automatically prepend '0x' if it is not present
if (!OPERATOR_PRIVATE_KEY.startsWith('0x')) {
  OPERATOR_PRIVATE_KEY = `0x${OPERATOR_PRIVATE_KEY}`;
}
const operatorAccount = privateKeyToAccount(OPERATOR_PRIVATE_KEY);
console.log(`🔑 Server Operator Account loaded: ${operatorAccount.address}`);

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;
const RPC_URL = process.env.RPC_URL;
const ARB_SEPOLIA_RPC_URL = process.env.ARB_SEPOLIA_RPC_URL;
const MONGODB_URI = process.env.MONGODB_URI;
const PINATA_JWT = process.env.PINATA_JWT;

// Configure Multer for memory storage (we don't want to save files to disk locally)
const upload = multer({ storage: multer.memoryStorage() });

if (!RPC_URL || !ARB_SEPOLIA_RPC_URL) {
  console.error("❌ ERROR: RPC_URL or ARB_SEPOLIA_RPC_URL is missing from .env!");
  process.exit(1);
}
if (!MONGODB_URI) {
  console.error("❌ ERROR: MONGODB_URI is missing from .env!");
  process.exit(1);
}

console.log("✅ RPC URLs loaded successfully!");

// Multi-Chain Address Mapping
const ADDRESSES = {
  11155111: {
    MARKETPLACE: "0x5dfEbc82bD394ea27a24F9d33632E049fbBf5A0B",
    CHARACTER_NFT: "0xE05BA81c137E1e907987a7827F6A3ca8A8aFEeCE",
    GROSCHEN_TOKEN: "0x3f2d431bbEeea1F29ac1a532d44368f6bF053279",
    REPUTATION_TOKEN: "0x487E589BFF7e55D4aC7dA6E5f510e2F5F912EEf6",
    EQUIPMENT_NFT: "0x1F7892899237BC94d40DD37c738770F1c379aef6",
  },
  421614: {
    MARKETPLACE: "0xB0f804C37Dc18B9838E146F8e409A17fd7840437",
    CHARACTER_NFT: "0x0E1942515B03DeaA8af6D8Fa791F9f70B993E4eB",
    GROSCHEN_TOKEN: "0x82D3a892559962322B514fB576DF5f1102138307",
    REPUTATION_TOKEN: "0x00f6F2458D38f2d91A1E2c7d3e3EF07BB4206829",
    EQUIPMENT_NFT: "0x9f462D5B1ddD4D8E541090fFE5eA736E7eE656d3",
    KINGDOM_GOVERNOR: "0x7545a6b589F46ad072E3b45fB960ca5bbE99C8A7",
    JOB_BOARD: "0x9Ee18ed7a4816Bfcdd29f7E7685E258b842daF44"
  }
};

const reputationTokenABI = [
  {
    "inputs": [{ "internalType": "address", "name": "account", "type": "address" }],
    "name": "balanceOf",
    "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }],
    "stateMutability": "view",
    "type": "function"
  }
];

const groschenTokenABI = [
  {
    "inputs": [{ "internalType": "address", "name": "account", "type": "address" }],
    "name": "balanceOf",
    "outputs": [{ "internalType": "uint256", "name": "", "type": "uint256" }],
    "stateMutability": "view",
    "type": "function"
  }
];

const equipmentNFTABI = [
  {
    "anonymous": false,
    "inputs": [
      { "indexed": true, "internalType": "address", "name": "from", "type": "address" },
      { "indexed": true, "internalType": "address", "name": "to", "type": "address" },
      { "indexed": true, "internalType": "uint256", "name": "tokenId", "type": "uint256" }
    ],
    "name": "Transfer",
    "type": "event"
  },
  {
    "inputs": [{ "internalType": "uint256", "name": "tokenId", "type": "uint256" }],
    "name": "tokenURI",
    "outputs": [{ "internalType": "string", "name": "", "type": "string" }],
    "stateMutability": "view",
    "type": "function"
  }
];

const MARKETPLACE_ABI = [
  {
    "inputs": [
      { "internalType": "address", "name": "buyer", "type": "address" },
      { "internalType": "uint256", "name": "penalty", "type": "uint256" }
    ],
    "name": "slashReputation",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
];

// Set up Viem multi-chain clients
const clients = {
  11155111: {
    public: createPublicClient({ chain: sepolia, transport: http(RPC_URL) }),
    wallet: createWalletClient({ account: operatorAccount, chain: sepolia, transport: http(RPC_URL) }),
    chain: sepolia
  },
  421614: {
    public: createPublicClient({ chain: arbitrumSepolia, transport: http(ARB_SEPOLIA_RPC_URL) }),
    wallet: createWalletClient({ account: operatorAccount, chain: arbitrumSepolia, transport: http(ARB_SEPOLIA_RPC_URL) }),
    chain: arbitrumSepolia
  }
};

// ============================================================
// Validation Helpers (DRY)
// ============================================================

/**
 * Helper to validate a buyer's eligibility based on roles and RPG stats.
 * Returns { valid: true } or { valid: false, status: number, error: string }
 */
async function validateBuyerEligibility(buyerCharacter, foundItem, buyerTbaAddress, publicClient, chainId) {
  // 1. Enforce Allowed Roles
  if (foundItem.allowedRoles && foundItem.allowedRoles.length > 0) {
    const buyerRoleDocs = await Role.find({ name: { $in: buyerCharacter.roles || [] } });
    const buyerRoleHashes = buyerRoleDocs.map(r => r.hash.toLowerCase());

    const hasRequiredRole = foundItem.allowedRoles.some(hash =>
      buyerRoleHashes.includes(hash.toLowerCase())
    );

    if (!hasRequiredRole) {
      return { valid: false, status: 403, error: 'Buyer does not have the required role to purchase this item.' };
    }
  }

  // 2. Verify Stat Requirements
  if (foundItem.stats) {
    const minStrength = foundItem.stats["Min. Streg"];
    if (minStrength && BigInt(buyerCharacter.strength || "0") < BigInt(minStrength)) {
      return { valid: false, status: 400, error: `Buyer has insufficient strength! Required: ${formatEther(BigInt(minStrength))}` };
    }

    const minAgility = foundItem.stats["Min. Agil"];
    if (minAgility && BigInt(buyerCharacter.agility || "0") < BigInt(minAgility)) {
      return { valid: false, status: 400, error: `Buyer has insufficient agility! Required: ${formatEther(BigInt(minAgility))}` };
    }

    const minIntelligence = foundItem.stats["Min. Intel"];
    if (minIntelligence && BigInt(buyerCharacter.intelligence || "0") < BigInt(minIntelligence)) {
      return { valid: false, status: 400, error: `Buyer has insufficient intelligence! Required: ${formatEther(BigInt(minIntelligence))}` };
    }

    // Check On-Chain Reputation
    const minReputation = foundItem.stats["Min. Repu"];
    if (minReputation) {
      try {
        const repBalance = await publicClient.readContract({
          address: ADDRESSES[chainId]?.REPUTATION_TOKEN,
          abi: reputationTokenABI,
          functionName: 'balanceOf',
          args: [buyerTbaAddress]
        });

        if (repBalance < BigInt(minReputation)) {
          return { valid: false, status: 400, error: `Buyer has insufficient reputation! Required: ${formatEther(BigInt(minReputation))}` };
        }
      } catch (err) {
        console.error("Failed to verify reputation balance:", err);
        return { valid: false, status: 500, error: 'Failed to verify reputation balance with blockchain.' };
      }
    }
  }

  return { valid: true };
}

/**
 * Helper to validate ownership of trade items inside character's inventory.
 * Returns { valid: true } or { valid: false, status: number, error: string }
 */
function validateTradeItemsOwnership(buyerCharacter, items) {
  if (items && items.length > 0) {
    for (const item of items) {
      const tokenIdNum = Number(item.tokenId);
      const ownsItem = buyerCharacter.inventory.some(inv => inv.tokenIds.includes(tokenIdNum));
      if (!ownsItem) {
        return { valid: false, status: 400, error: `Buyer does not own item with Token ID #${tokenIdNum} in their inventory!` };
      }
    }
  }
  return { valid: true };
}

/**
 * Helper to validate purchase limit per buyer.
 * Returns { valid: true } or { valid: false, status: number, error: string }
 */
async function validateLimitPerBuyer(listingHash, buyerTbaAddress, quantity, limitPerBuyer) {
  if (limitPerBuyer > 0) {
    const record = await PurchaseHistory.findOne({
      listingHash: listingHash,
      buyerTbaAddress: buyerTbaAddress.toLowerCase()
    });

    const alreadyBought = record ? record.quantityBought : 0;
    if (alreadyBought + Number(quantity) > limitPerBuyer) {
      return {
        valid: false,
        status: 400,
        error: `Purchase exceeds merchant limit! Buyer has already bought ${alreadyBought}/${limitPerBuyer} units of this item.`
      };
    }
  }
  return { valid: true };
}

// ============================================================
// API Routes
// ============================================================

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Backend is running!' });
});

// GET all characters
app.get('/api/characters', async (req, res) => {
  try {
    const characters = await Character.find().sort({ tokenId: 1 });
    res.json(characters);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch characters' });
  }
});

// GET a single character by their TBA address (EXCLUDES INVENTORY FOR PERFORMANCE)
app.get('/api/characters/:tbaAddress', async (req, res) => {
  try {
    const character = await Character.findOne({ tbaAddress: req.params.tbaAddress.toLowerCase() }).select('-inventory');
    if (!character) return res.status(404).json({ error: 'Character not found' });
    res.json(character);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch character' });
  }
});

// GET only the inventory for a character (LAZY LOADED)
app.get('/api/characters/:tbaAddress/inventory', async (req, res) => {
  try {
    const character = await Character.findOne({ tbaAddress: req.params.tbaAddress.toLowerCase() }).select('inventory');
    if (!character) return res.status(404).json({ error: 'Character not found' });
    res.json(character.inventory || []);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch character inventory' });
  }
});

// GET all roles seeded in database
app.get('/api/roles', async (req, res) => {
  try {
    const roles = await Role.find().sort({ name: 1 });
    res.json(roles);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch roles' });
  }
});

// GET all proposals from MongoDB
app.get('/api/proposals', async (req, res) => {
  try {
    const proposals = await Proposal.find().sort({ createdBlock: -1 });
    res.json(proposals);
  } catch (err) {
    console.error("❌ Failed to fetch proposals:", err);
    res.status(500).json({ error: 'Failed to fetch proposals' });
  }
});

// POST /api/upload-image - Upload an image to Pinata IPFS
app.post('/api/upload-image', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    if (!PINATA_JWT) {
      return res.status(500).json({ error: 'Pinata JWT missing in .env' });
    }

    const formData = new FormData();
    // req.file.buffer is the raw binary image data from memory
    formData.append('file', req.file.buffer, {
      filename: req.file.originalname,
      contentType: req.file.mimetype,
    });

    formData.append('name', 'ShopItem_' + Date.now());
    formData.append('network', 'public');

    console.log(`☁️ Uploading ${req.file.originalname} to Pinata v3...`);
    const response = await axios.post('https://uploads.pinata.cloud/v3/files', formData, {
      maxBodyLength: 'Infinity',
      headers: {
        ...formData.getHeaders(),
        'Authorization': `Bearer ${PINATA_JWT}`
      }
    });

    // Pinata v3 returns the CID inside response.data.data.cid
    const ipfsHash = response.data.data ? response.data.data.cid : (response.data.cid || response.data.IpfsHash);
    const imageUri = `https://moccasin-major-pig-829.mypinata.cloud/ipfs/${ipfsHash}`;
    console.log(`✅ Upload successful: ${imageUri}`);

    res.status(200).json({ imageUri });
  } catch (error) {
    console.error("❌ Pinata Upload Error:", error.response ? error.response.data : error.message);
    res.status(500).json({ error: 'Failed to upload to Pinata' });
  }
});

// GET /api/shop/items - Get items from a specific shop by tbaAddress
app.get('/api/shop/items', async (req, res) => {
  try {
    const { tbaAddress } = req.query;
    if (!tbaAddress) {
      return res.status(400).json({ error: 'Missing tbaAddress query parameter' });
    }
    const shop = await Shop.findOne({ merchantTbaAddress: tbaAddress.toLowerCase() });
    if (!shop) {
      return res.status(200).json({ items: [] });
    }
    const now = Math.floor(Date.now() / 1000);
    const validItems = [];
    let hasExpiredItems = false;

    shop.inventory.forEach(item => {
      if (!item.deadline || item.deadline === "115792089237316195423570985008687907853269984665640564039457584007913129639935") {
        validItems.push(item);
      } else if (Number(item.deadline) > now) {
        validItems.push(item);
      } else {
        hasExpiredItems = true; // Flag that we found dead items
      }
    });

    // If we found expired items, delete them from the database permanently!
    if (hasExpiredItems) {
      shop.inventory = validItems;
      await shop.save();
      console.log(`🗑️ Garbage Collection: Removed expired items from shop ${shop.merchantTbaAddress}`);
    }

    const items = validItems.map(item => ({
      ...item.toObject(),
      merchantName: shop.merchantName,
      shopName: shop.shopName || "",
      merchantTbaAddress: shop.merchantTbaAddress,
      tokenId: shop.tokenId
    }));
    res.status(200).json({ items, shopName: shop.shopName || "" });
  } catch (error) {
    console.error("❌ /api/shop/items Error:", error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// POST /api/upload-metadata - Upload JSON metadata to Pinata IPFS
app.post('/api/upload-metadata', async (req, res) => {
  try {
    const metadata = req.body;
    if (!metadata || !metadata.name) {
      return res.status(400).json({ error: 'Invalid metadata payload' });
    }

    if (!PINATA_JWT) {
      return res.status(500).json({ error: 'Pinata JWT missing in .env' });
    }

    const formData = new FormData();
    const jsonBuffer = Buffer.from(JSON.stringify(metadata, null, 2));
    formData.append('file', jsonBuffer, {
      filename: 'metadata.json',
      contentType: 'application/json',
    });
    formData.append('name', 'ShopItemMetadata_' + Date.now());
    formData.append('network', 'public');

    console.log(`☁️ Uploading Metadata JSON to Pinata v3...`);
    const response = await axios.post('https://uploads.pinata.cloud/v3/files', formData, {
      maxBodyLength: 'Infinity',
      headers: {
        ...formData.getHeaders(),
        'Authorization': `Bearer ${PINATA_JWT}`
      }
    });

    const ipfsHash = response.data.data ? response.data.data.cid : (response.data.cid || response.data.IpfsHash);
    const tokenURI = `https://moccasin-major-pig-829.mypinata.cloud/ipfs/${ipfsHash}`;
    console.log(`✅ Metadata upload successful: ${tokenURI}`);

    res.status(200).json({ tokenURI });
  } catch (error) {
    console.error("❌ Pinata Metadata Upload Error:", error.response ? error.response.data : error.message);
    res.status(500).json({ error: 'Failed to upload metadata to Pinata' });
  }
});

// POST /api/shop/rename - Securely rename shop in MongoDB
app.post('/api/shop/rename', async (req, res) => {
  try {
    const { shopName, merchantTbaAddress, signature } = req.body;
    if (!shopName || !merchantTbaAddress || !signature) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const character = await Character.findOne({ tbaAddress: merchantTbaAddress.toLowerCase() });
    if (!character) {
      return res.status(404).json({ error: 'Character not found for this TBA address.' });
    }

    const domain = {
      name: 'Kingdom of Chains Shop',
      version: '1',
    };

    const types = {
      RenameShop: [
        { name: 'shopName', type: 'string' },
        { name: 'merchantTbaAddress', type: 'address' }
      ]
    };

    const message = {
      shopName: shopName.trim(),
      merchantTbaAddress: merchantTbaAddress
    };

    const isValid = await verifyTypedData({
      address: character.playerAddress,
      domain,
      types,
      primaryType: 'RenameShop',
      message,
      signature,
    });

    if (!isValid) {
      return res.status(401).json({ error: 'Invalid signature! Renaming unauthorized.' });
    }

    let shop = await Shop.findOne({ merchantTbaAddress: merchantTbaAddress.toLowerCase() });
    if (!shop) {
      shop = new Shop({
        merchantTbaAddress: merchantTbaAddress.toLowerCase(),
        merchantName: character.name,
        tokenId: character.tokenId,
        shopName: shopName.trim(),
        inventory: []
      });
    } else {
      shop.shopName = shopName.trim();
    }
    await shop.save();

    res.status(200).json({ message: 'Shop renamed successfully!', shopName: shop.shopName });
  } catch (error) {
    console.error("❌ /api/shop/rename Error:", error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});


// POST /api/shop/add-item - Verify signature and add item to Shop inventory
app.post('/api/shop/add-item', async (req, res) => {

  try {
    const { itemData, signature, merchantTbaAddress, chainId: reqChainId } = req.body;

    if (!itemData || !signature || !merchantTbaAddress || !reqChainId) {
      return res.status(400).json({ error: 'Missing required fields (itemData, signature, merchantTbaAddress, chainId)' });
    }

    // 1. Database Lookup for Ownership Security
    // Find the character associated with this TBA to get the playerAddress (the actual human wallet)
    const character = await Character.findOne({ tbaAddress: merchantTbaAddress.toLowerCase() });

    if (!character) {
      return res.status(404).json({ error: 'Merchant character not found in database. Is the TBA address correct?' });
    }



    // 2. Define the EIP-712 Domain and Types
    // MUST exactly match the frontend signing domain and Marketplace.sol __EIP712_init.
    console.log("chainid: ", reqChainId)
    const verifyingContract = ADDRESSES[Number(reqChainId)]?.MARKETPLACE;
    console.log("verifying contract: ", verifyingContract)
    const domain = {
      name: 'KingdomMarketplace',
      version: '1',
      chainId: Number(reqChainId),
      verifyingContract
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

    // 3. Reconstruct the message object exactly as the frontend signed it
    const message = {
      sellerTBA: getAddress(merchantTbaAddress),
      sellerTokenId: BigInt(character.tokenId),
      tokenURI: itemData.tokenURI,
      price: BigInt(itemData.price),
      amount: BigInt(itemData.amount || 1),
      haggleRepBonus: BigInt(itemData.haggleRepBonus || 0),
      haggleRepPenalty: BigInt(itemData.haggleRepPenalty || 0),
      nonce: BigInt(itemData.nonce),
      deadline: BigInt(itemData.deadline)
    };

    // 4. Verify the cryptographic signature using viem
    // We check if the signature was generated by the character.playerAddress (the true owner)
    const isValid = await verifyTypedData({
      address: character.playerAddress,
      domain,
      types,
      primaryType: 'Listing',
      message,
      signature,
    });

    if (!isValid) {
      return res.status(401).json({ error: 'Invalid Signature! You do not own this shop character.' });
    }

    // 5. Success! The signature is valid. Let's add the item to MongoDB.
    const initialAmount = Number(itemData.amount || 1);
    const itemToStore = {
      name: itemData.name,
      description: itemData.description,
      type: itemData.type,
      stats: itemData.stats || {},
      amount: initialAmount,
      // originalAmount is frozen at listing time and NEVER changed after sales.
      // The EIP-712 listing hash is always computed from originalAmount to match the merchant's signature.
      originalAmount: initialAmount,
      price: String(itemData.price), // Precise price string in Groschen
      imageUri: itemData.imageUri,
      tokenURI: itemData.tokenURI,
      allowedRoles: itemData.allowedRoles || [],

      haggleRepBonus: String(itemData.haggleRepBonus || 0),
      haggleRepPenalty: String(itemData.haggleRepPenalty || 0),
      limitPerBuyer: Number(itemData.limitPerBuyer || 0),
      nonce: String(itemData.nonce), // Stringified nonce salt
      deadline: String(itemData.deadline), // Stringified deadline to support uint256 max
      signature
    };

    let shop = await Shop.findOne({ merchantTbaAddress: merchantTbaAddress.toLowerCase() });

    if (!shop) {
      console.log("creating new shop");
      shop = new Shop({
        merchantTbaAddress: merchantTbaAddress.toLowerCase(),
        merchantName: character.name, // The on-chain character name e.g. "Vincent Lorento"
        tokenId: character.tokenId, // Store the on-chain Token ID of this merchant
        inventory: [itemToStore],
        chainId: reqChainId
      });
    } else {
      shop.inventory.push(itemToStore);
    }

    await shop.save();

    res.status(200).json({ message: 'Item successfully cryptographically verified and added to shop!', shop });

  } catch (error) {
    console.error("❌ /api/shop/add-item Error:", error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

// GET /api/shops - Retrieve all registered merchant shops and their inventories
app.get('/api/shops', async (req, res) => {
  try {
    const now = Math.floor(Date.now() / 1000);
    const rawShops = await Shop.find();
    const shops = [];

    for (const shop of rawShops) {
      let hasExpiredItems = false;
      const validItems = [];

      shop.inventory.forEach(item => {
        if (!item.deadline || item.deadline === "115792089237316195423570985008687907853269984665640564039457584007913129639935") {
          validItems.push(item);
        } else if (Number(item.deadline) > now) {
          validItems.push(item);
        } else {
          hasExpiredItems = true;
        }
      });

      if (hasExpiredItems) {
        shop.inventory = validItems;
        await shop.save();
        console.log(`🗑️ Garbage Collection: Removed expired items from shop ${shop.merchantTbaAddress}`);
      }

      if (validItems.length > 0) {
        shops.push({
          ...shop.toObject(),
          inventory: validItems
        });
      }
    }

    res.status(200).json(shops);
  } catch (error) {
    console.error("❌ /api/shops Error:", error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

// Helper: Calculate EIP-712 Listing Hash identical to Solidity hashListing
const getListingHash = (listing) => {
  const LISTING_TYPEHASH = keccak256(
    stringToBytes(
      "Listing(address sellerTBA,uint256 sellerTokenId,string tokenURI,uint256 price,uint256 amount,uint256 haggleRepBonus,uint256 haggleRepPenalty,uint256 nonce,uint256 deadline)"
    )
  );

  const tokenURIHash = keccak256(stringToBytes(listing.tokenURI));

  const encodedData = encodeAbiParameters(
    [
      { name: 'typehash', type: 'bytes32' },
      { name: 'sellerTBA', type: 'address' },
      { name: 'sellerTokenId', type: 'uint256' },
      { name: 'tokenURIHash', type: 'bytes32' },
      { name: 'price', type: 'uint256' },
      { name: 'amount', type: 'uint256' },
      { name: 'haggleRepBonus', type: 'uint256' },
      { name: 'haggleRepPenalty', type: 'uint256' },
      { name: 'nonce', type: 'uint256' },
      { name: 'deadline', type: 'uint256' }
    ],
    [
      LISTING_TYPEHASH,
      listing.sellerTBA,
      BigInt(listing.sellerTokenId),
      tokenURIHash,
      BigInt(listing.price),
      BigInt(listing.amount),
      BigInt(listing.haggleRepBonus || 0),
      BigInt(listing.haggleRepPenalty || 0),
      BigInt(listing.nonce),
      BigInt(listing.deadline)
    ]
  );

  return keccak256(encodedData);
};

// POST /api/shop/checkout - Enforce limits off-chain and sign checkout voucher EIP-712
app.post('/api/shop/checkout', async (req, res) => {
  try {
    const { buyerTbaAddress, signature, quantity, marketplaceAddress, merchantTbaAddress, chainId } = req.body;

    if (!buyerTbaAddress || !signature || !quantity || !marketplaceAddress || !merchantTbaAddress || !chainId) {
      return res.status(400).json({ error: 'Missing required fields in checkout request!' });
    }

    const publicClient = clients[chainId]?.public;
    if (!publicClient) return res.status(400).json({ error: 'Unsupported chainId' });

    // 1. Locate the Shop Item directly via the unique merchantTbaAddress index
    const shop = await Shop.findOne({ merchantTbaAddress: merchantTbaAddress.toLowerCase() });
    if (!shop) {
      return res.status(404).json({ error: 'Merchant shop profile not found!' });
    }

    const foundItem = shop.inventory.find(inv => inv.signature === signature);
    if (!foundItem) {
      return res.status(404).json({ error: 'Merchant listing not found in shop database!' });
    }

    // 1.5. Validate Listing Expiration
    const now = Math.floor(Date.now() / 1000);
    const listingDeadline = foundItem.deadline && foundItem.deadline !== "115792089237316195423570985008687907853269984665640564039457584007913129639935" ? Number(foundItem.deadline) : Infinity;
    if (listingDeadline < now) {
      return res.status(400).json({ error: 'This shop listing has expired!' });
    }

    // 2. Validate Stock Availability
    if (Number(quantity) > foundItem.amount) {
      return res.status(400).json({ error: `Not enough stock! Merchant only has ${foundItem.amount} units left.` });
    }

    // 3. Enforce limitPerBuyer (if configured)
    const limitCheck = await validateLimitPerBuyer(signature, buyerTbaAddress, quantity, foundItem.limitPerBuyer);
    if (!limitCheck.valid) {
      return res.status(limitCheck.status).json({ error: limitCheck.error });
    }

    // 4. Retrieve Buyer Character (Needed for Stats, Roles, and Groschen Balance check)
    const buyerCharacter = await Character.findOne({ tbaAddress: buyerTbaAddress.toLowerCase() });
    if (!buyerCharacter) {
      return res.status(404).json({ error: 'Buyer character not found!' });
    }

    // 4.1. Validate Buyer Eligibility (Roles & RPG Stats)
    const eligibilityCheck = await validateBuyerEligibility(buyerCharacter, foundItem, buyerTbaAddress, publicClient, chainId);
    if (!eligibilityCheck.valid) {
      return res.status(eligibilityCheck.status).json({ error: eligibilityCheck.error });
    }
    const requiredMinReputation = (foundItem.stats && foundItem.stats["Min. Repu"]) ? foundItem.stats["Min. Repu"].toString() : "0";

    // 4.5. Verify Groschen Balance (Groschen is held by the buyer's TBA)
    try {
      const groschenBalance = await publicClient.readContract({
        address: ADDRESSES[chainId]?.GROSCHEN_TOKEN,
        abi: groschenTokenABI,
        functionName: 'balanceOf',
        args: [buyerTbaAddress]
      });

      const totalPrice = BigInt(foundItem.price) * BigInt(quantity);
      if (groschenBalance < totalPrice) {
        return res.status(400).json({ error: `Not enough Groschen in your character's TBA! Required: ${formatEther(totalPrice)}g` });
      }
    } catch (err) {
      console.error("Failed to fetch Groschen balance:", err);
      return res.status(500).json({ error: 'Failed to verify Groschen balance with blockchain.' });
    }

    // 5. Generate Solidity-compatible Listing Hash
    // CRITICAL: Use originalAmount (the frozen initial stock), NOT the current decremented amount.
    // The merchant signed over originalAmount. Using the decremented amount produces a different hash -> InvalidSignature.
    const listing = {
      sellerTBA: getAddress(shop.merchantTbaAddress),
      sellerTokenId: shop.tokenId,
      tokenURI: foundItem.tokenURI,
      price: foundItem.price,
      amount: foundItem.originalAmount !== undefined ? foundItem.originalAmount : foundItem.amount,
      haggleRepBonus: foundItem.haggleRepBonus,
      haggleRepPenalty: foundItem.haggleRepPenalty,
      nonce: foundItem.nonce,
      deadline: foundItem.deadline
    };
    console.log("listing amount :", listing.amount)
    const listingHash = getListingHash(listing);

    // 5. Generate secure checkout nonce and deadline (10 minutes)
    const nonce = Math.floor(Math.random() * 1000000000);
    const deadline = Math.floor(Date.now() / 1000) + 600;

    // 6. Sign EIP-712 CheckoutVoucher using the Server Operator Key
    const voucherSignature = await operatorAccount.signTypedData({
      domain: {
        name: 'KingdomMarketplace',
        version: '1',
        chainId: chainId,
        verifyingContract: ADDRESSES[chainId]?.MARKETPLACE
      },
      types: {
        CheckoutVoucher: [
          { name: 'buyer', type: 'address' },
          { name: 'listingHash', type: 'bytes32' },
          { name: 'quantity', type: 'uint256' },
          { name: 'minReputation', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
          { name: 'deadline', type: 'uint256' }
        ]
      },
      primaryType: 'CheckoutVoucher',
      message: {
        // CRITICAL: buyer must be checksummed (EIP-55). The contract checks voucher.buyer == tokenBoundAccount(buyerTokenId).
        buyer: buyerTbaAddress,
        listingHash: listingHash,
        quantity: BigInt(quantity),
        minReputation: BigInt(requiredMinReputation),
        nonce: BigInt(nonce),
        deadline: BigInt(deadline)
      }
    });

    // 7. Return Signed Voucher to Frontend
    res.status(200).json({
      voucher: {
        buyer: buyerTbaAddress,
        listingHash: listingHash,
        quantity: quantity,
        minReputation: requiredMinReputation,
        nonce: nonce,
        deadline: deadline
      },
      operatorSignature: voucherSignature
    });

  } catch (error) {
    console.error("❌ /api/shop/checkout Error:", error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

// POST /api/offers/accept-checkout - Merchant pre-flight check and EIP-712 operator signature generation for offer acceptance
app.post('/api/offers/accept-checkout', async (req, res) => {
  try {
    const { offerId, chainId } = req.body;

    if (!offerId || !chainId) {
      return res.status(400).json({ error: 'Missing offerId or chainId in accept-checkout request!' });
    }

    const publicClient = clients[chainId]?.public;
    if (!publicClient) return res.status(400).json({ error: 'Unsupported chainId' });

    // 1. Locate the Offer
    const offer = await Offer.findById(offerId);
    if (!offer) {
      return res.status(404).json({ error: 'Offer not found!' });
    }

    const buyerTbaAddress = offer.buyerTbaAddress;
    const merchantTbaAddress = offer.merchantTbaAddress;
    const listingHash = offer.listingHash;
    const quantity = offer.quantity;
    const offeredGroschen = offer.offeredGroschen;
    const items = offer.items;
    const nonce = offer.nonce;
    const deadline = offer.deadline;

    // 2. Locate the Shop profile
    const shop = await Shop.findOne({ merchantTbaAddress: merchantTbaAddress.toLowerCase() });
    if (!shop) {
      return res.status(404).json({ error: 'Merchant shop profile not found!' });
    }

    // 3. Locate the inventory listing
    const foundItem = shop.inventory.find(inv => inv.nonce === offer.originalListing.nonce);
    if (!foundItem) {
      return res.status(404).json({ error: 'Merchant listing not found in shop database!' });
    }

    // 4. Validate Offer Expiration
    // (Note: offer deadline is guaranteed <= listing deadline due to submission constraints)
    const now = Math.floor(Date.now() / 1000);
    if (Number(deadline) < now) {
      return res.status(400).json({ error: 'This trade offer has expired!' });
    }

    // 5. Validate Stock Availability
    if (Number(quantity) > foundItem.amount) {
      return res.status(400).json({ error: `Not enough stock! Merchant only has ${foundItem.amount} units left.` });
    }

    // 6. Enforce limitPerBuyer (using merchant signature)
    const limitCheck = await validateLimitPerBuyer(foundItem.signature, buyerTbaAddress, quantity, foundItem.limitPerBuyer);
    if (!limitCheck.valid) {
      return res.status(limitCheck.status).json({ error: limitCheck.error });
    }

    // 7. Retrieve Buyer Character
    const buyerCharacter = await Character.findOne({ tbaAddress: buyerTbaAddress.toLowerCase() });
    if (!buyerCharacter) {
      return res.status(404).json({ error: 'Buyer character not found!' });
    }

    // 7.1. Validate Buyer Eligibility (Roles & RPG Stats)
    const eligibilityCheck = await validateBuyerEligibility(buyerCharacter, foundItem, buyerTbaAddress, publicClient, chainId);
    if (!eligibilityCheck.valid) {
      return res.status(eligibilityCheck.status).json({ error: eligibilityCheck.error });
    }

    // 8. Verify Buyer's TBA Groschen Balance
    try {
      const groschenBalance = await publicClient.readContract({
        address: ADDRESSES[chainId]?.GROSCHEN_TOKEN,
        abi: groschenTokenABI,
        functionName: 'balanceOf',
        args: [buyerTbaAddress]
      });

      if (groschenBalance < BigInt(offeredGroschen)) {
        return res.status(400).json({ error: `Insufficient Groschen in Buyer's TBA! Buyer has ${formatEther(groschenBalance)}g, but offered ${formatEther(BigInt(offeredGroschen))}g.` });
      }
    } catch (err) {
      console.error("Failed to verify TBA Groschen balance:", err);
      return res.status(500).json({ error: 'Failed to verify TBA Groschen balance with blockchain.' });
    }

    // 9. Verify Trade Items Ownership in MongoDB
    const itemsCheck = validateTradeItemsOwnership(buyerCharacter, items);
    if (!itemsCheck.valid) {
      return res.status(itemsCheck.status).json({ error: itemsCheck.error });
    }

    // 11. Sign EIP-712 Offer using the Server Operator Key
    const operatorSig = await operatorAccount.signTypedData({
      domain: {
        name: 'KingdomMarketplace',
        version: '1',
        chainId: Number(chainId),
        verifyingContract: ADDRESSES[chainId]?.MARKETPLACE
      },
      types: {
        Offer: [
          { name: 'buyerTBA', type: 'address' },
          { name: 'listingHash', type: 'bytes32' },
          { name: 'quantity', type: 'uint256' },
          { name: 'offeredGroschen', type: 'uint256' },
          { name: 'items', type: 'TradeItem[]' },
          { name: 'nonce', type: 'uint256' },
          { name: 'deadline', type: 'uint256' }
        ],
        TradeItem: [
          { name: 'tokenId', type: 'uint256' }
        ]
      },
      primaryType: 'Offer',
      message: {
        buyerTBA: getAddress(buyerTbaAddress),
        listingHash: listingHash,
        quantity: BigInt(quantity),
        offeredGroschen: BigInt(offeredGroschen),
        items: (items || []).map(item => ({ tokenId: BigInt(item.tokenId) })),
        nonce: BigInt(nonce),
        deadline: BigInt(deadline)
      }
    });

    res.status(200).json({
      operatorSignature: operatorSig
    });

  } catch (error) {
    console.error("❌ /api/offers/accept-checkout Error:", error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

// POST /api/shop/confirm-purchase - Decrement inventory stock and update purchase history
app.post('/api/shop/confirm-purchase', async (req, res) => {
  try {
    const { buyerTbaAddress, signature, quantity, merchantTbaAddress, txHash, chainId } = req.body;

    if (!buyerTbaAddress || !signature || !quantity || !merchantTbaAddress || !txHash || !chainId) {
      return res.status(400).json({ error: 'Missing required parameters! (txHash and chainId are required)' });
    }

    const publicClient = clients[chainId]?.public;
    if (!publicClient) return res.status(400).json({ error: 'Unsupported chainId' });

    // 1. Locate the Shop Item directly via the unique merchantTbaAddress index
    const shop = await Shop.findOne({ merchantTbaAddress: merchantTbaAddress.toLowerCase() });
    if (!shop) {
      return res.status(404).json({ error: 'Merchant shop profile not found!' });
    }

    const foundItem = shop.inventory.find(inv => inv.signature === signature);
    if (!foundItem) {
      return res.status(404).json({ error: 'Merchant listing not found to update!' });
    }

    // 2. Decrement Dynamic Inventory Stock
    foundItem.amount -= Number(quantity);
    if (foundItem.amount <= 0) {
      // Remove item if fully sold out
      shop.inventory = shop.inventory.filter(inv => inv.signature !== signature);
    } else {
      // Otherwise update stock amount
      shop.inventory = shop.inventory.map(inv => {
        if (inv.signature === signature) {
          inv.amount = foundItem.amount;
        }
        return inv;
      });
    }
    await shop.save();

    // 3. Increment Purchase History log
    await PurchaseHistory.findOneAndUpdate(
      { listingHash: signature, buyerTbaAddress: buyerTbaAddress.toLowerCase() },
      { $inc: { quantityBought: Number(quantity) } },
      { upsert: true, new: true }
    );

    // 4. Extract tokenIds from transaction receipt
    let newlyMintedTokenIds = [];
    try {
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      const transferAbi = [{
        type: 'event',
        name: 'Transfer',
        inputs: [
          { indexed: true, name: 'from', type: 'address' },
          { indexed: true, name: 'to', type: 'address' },
          { indexed: true, name: 'tokenId', type: 'uint256' }
        ]
      }];

      // Filter out Groschen ERC20 logs to avoid viem DecodeLogTopicsMismatchError
      const equipmentNftAddress = ADDRESSES[chainId]?.EQUIPMENT_NFT;
      const equipmentLogs = receipt.logs.filter(log => log.address.toLowerCase() === equipmentNftAddress.toLowerCase());

      const parsedLogs = parseEventLogs({
        abi: transferAbi,
        logs: equipmentLogs,
        eventName: 'Transfer'
      });

      // Filter for transfers going to the buyerTbaAddress (which means they were minted or transferred to the buyer)
      const buyerTransfers = parsedLogs.filter(log => log.args.to.toLowerCase() === buyerTbaAddress.toLowerCase());
      newlyMintedTokenIds = buyerTransfers.map(log => Number(log.args.tokenId));

      console.log(`Extracted tokenIds from receipt:`, newlyMintedTokenIds);
    } catch (err) {
      console.error("Failed to parse receipt for tokenIds:", err);
      // We don't abort the whole route if receipt parsing fails, but we should log it.
    }

    console.log(`🛒 Stock updated and history logged for ${buyerTbaAddress} | Quantity: ${quantity}`);
    res.status(200).json({ message: 'Purchase registered successfully!' });

  } catch (error) {
    console.error("❌ /api/shop/confirm-purchase Error:", error);
    res.status(500).json({ error: 'Internal Server Error', details: error.message });
  }
});

// ============================================================
// Blockchain Event Listener
// ============================================================

const startBlockchainListener = () => {
  for (const [chainId, clientObj] of Object.entries(clients)) {
    const publicClient = clientObj.public;
    const characterNftAddress = ADDRESSES[chainId].CHARACTER_NFT;
    const equipmentNftAddress = ADDRESSES[chainId].EQUIPMENT_NFT;
    const governorAddress = ADDRESSES[chainId].KINGDOM_GOVERNOR;
    const jobBoardAddress = ADDRESSES[chainId].JOB_BOARD;

    const addressesToWatch = [];
    if (characterNftAddress) addressesToWatch.push(characterNftAddress);
    if (equipmentNftAddress) addressesToWatch.push(equipmentNftAddress);
    if (governorAddress) addressesToWatch.push(governorAddress);
    if (jobBoardAddress && jobBoardAddress !== "0x0000000000000000000000000000000000000000") addressesToWatch.push(jobBoardAddress);

    if (addressesToWatch.length > 0) {
      console.log(`🎧 Listening for events on Chain ${chainId} for addresses:`, addressesToWatch);
      publicClient.watchEvent({
        address: addressesToWatch,
        onLogs: async (rawLogs) => {
          // --- 1. PROCESS EQUIPMENT NFT LOGS ---
          if (equipmentNftAddress) {
            try {
              const equipLogs = parseEventLogs({
                abi: equipmentNFTABI,
                eventName: 'Transfer',
                logs: rawLogs.filter(l => l.address.toLowerCase() === equipmentNftAddress.toLowerCase()),
                strict: false
              });
              for (const log of equipLogs) {
                if (log.eventName === 'Transfer') {
                  const { from, to, tokenId } = log.args;
                  const tokenIdNum = Number(tokenId);
                  const fromAddr = from.toLowerCase();
                  const toAddr = to.toLowerCase();
                  const zeroAddress = "0x0000000000000000000000000000000000000000";

                  console.log(`\n📦 [Equipment Transfer] Token #${tokenIdNum}: ${fromAddr} → ${toAddr} on Chain ${chainId}`);

                  let sellerName = "Unknown";
                  let sellerTokenIdStr = "0";
                  let priceStr = "0";
                  let originalType = "";

                  // --- 1. REMOVE FROM SENDER (if sender is a Character TBA) ---
                  if (fromAddr !== zeroAddress) {
                    try {
                      const senderChar = await Character.findOne({ tbaAddress: fromAddr });
                      if (senderChar) {
                        const itemIndex = senderChar.inventory.findIndex(inv => inv.tokenIds.includes(tokenIdNum));
                        if (itemIndex > -1) {
                          const originalItem = senderChar.inventory[itemIndex];
                          sellerName = originalItem.seller || "Unknown";
                          sellerTokenIdStr = originalItem.sellerTokenId ? originalItem.sellerTokenId.toString() : "0";
                          priceStr = originalItem.price ? originalItem.price.toString() : "0";
                          originalType = originalItem.type || "";

                          senderChar.inventory[itemIndex].tokenIds = senderChar.inventory[itemIndex].tokenIds.filter(id => id !== tokenIdNum);
                          senderChar.inventory[itemIndex].amount = senderChar.inventory[itemIndex].tokenIds.length;

                          if (senderChar.inventory[itemIndex].amount <= 0) {
                            senderChar.inventory.splice(itemIndex, 1);
                          }

                          senderChar.markModified('inventory');
                          await senderChar.save();
                          console.log(`✅ Removed Token #${tokenIdNum} from ${senderChar.name}'s inventory.`);
                        }
                      }
                    } catch (err) {
                      console.error(`❌ Error removing item from sender TBA (${fromAddr}):`, err.message);
                    }
                  }

                  // --- 2. ADD TO RECEIVER (if receiver is a Character TBA) ---
                  if (toAddr !== zeroAddress) {
                    try {
                      const receiverChar = await Character.findOne({ tbaAddress: toAddr });
                      if (receiverChar) {
                        const hasToken = receiverChar.inventory.some(inv => inv.tokenIds.includes(tokenIdNum));
                        if (!hasToken) {
                          const tokenURI = await publicClient.readContract({
                            address: equipmentNftAddress,
                            abi: equipmentNFTABI,
                            functionName: 'tokenURI',
                            args: [tokenId]
                          });

                          let finalURI = tokenURI;
                          if (tokenURI.startsWith("ipfs://")) {
                            finalURI = tokenURI.replace("ipfs://", "https://moccasin-major-pig-829.mypinata.cloud/ipfs/");
                          }

                          let metadata = { name: `Equipment #${tokenIdNum}`, description: "", attributes: [] };
                          try {
                            const response = await axios.get(finalURI);
                            if (response.data) {
                              metadata = response.data;
                            }
                          } catch (fetchErr) {
                            console.error(`⚠️ Failed to fetch metadata from ${finalURI}:`, fetchErr.message);
                          }

                          const stats = {};
                          if (Array.isArray(metadata.attributes)) {
                            metadata.attributes.forEach(attr => {
                              if (attr.trait_type) {
                                stats[attr.trait_type] = attr.value;
                              }
                            });
                          }

                          let itemType = metadata.type || "Equipment";
                          if (fromAddr !== zeroAddress && originalType) {
                            itemType = originalType;
                          } else if (fromAddr === zeroAddress) {
                            const shopWithItem = await Shop.findOne({ "inventory.tokenURI": tokenURI });
                            if (shopWithItem) {
                              const matchedItem = shopWithItem.inventory.find(inv => inv.tokenURI === tokenURI);
                              if (matchedItem) {
                                sellerName = shopWithItem.merchantName;
                                sellerTokenIdStr = matchedItem.sellerTokenId ? matchedItem.sellerTokenId.toString() : shopWithItem.tokenId.toString();
                                if (matchedItem.type) {
                                  itemType = matchedItem.type;
                                }

                                const itemListing = {
                                  sellerTBA: shopWithItem.merchantTbaAddress,
                                  sellerTokenId: shopWithItem.tokenId,
                                  tokenURI: matchedItem.tokenURI,
                                  price: matchedItem.price,
                                  amount: matchedItem.originalAmount !== undefined ? matchedItem.originalAmount : matchedItem.amount,
                                  haggleRepBonus: matchedItem.haggleRepBonus,
                                  haggleRepPenalty: matchedItem.haggleRepPenalty,
                                  nonce: matchedItem.nonce,
                                  deadline: matchedItem.deadline
                                };
                                const listingHash = getListingHash(itemListing);

                                let isOfferFulfillment = false;
                                let tx = null;
                                let retries = 3;

                                while (retries > 0) {
                                  try {
                                    tx = await publicClient.getTransaction({ hash: log.transactionHash });
                                    break;
                                  } catch (txErr) {
                                    retries--;
                                    if (retries === 0) {
                                      console.error("⚠️ Failed to fetch transaction details after retries:", txErr.message);
                                    } else {
                                      console.log(`⚠️ Rate limited or RPC error fetching transaction. Retrying in 1s... (${retries} attempts left)`);
                                      await new Promise(resolve => setTimeout(resolve, 1000));
                                    }
                                  }
                                }

                                if (tx && tx.input) {
                                  try {
                                    const { functionName } = decodeFunctionData({
                                      abi: marketplaceContractABI,
                                      data: tx.input
                                    });
                                    isOfferFulfillment = (functionName === 'fulfillOffer');
                                  } catch (decodeErr) {
                                    console.error("⚠️ Failed to decode transaction input:", decodeErr.message);
                                  }
                                } else {
                                  const acceptedOffer = await Offer.findOne({
                                    buyerTbaAddress: toAddr,
                                    listingHash: listingHash,
                                    status: 'ACCEPTED'
                                  });
                                  isOfferFulfillment = !!acceptedOffer;
                                }

                                if (isOfferFulfillment) {
                                  const matchingOffer = await Offer.findOne({
                                    buyerTbaAddress: toAddr,
                                    listingHash: listingHash,
                                    status: { $in: ['ACCEPTED', 'PENDING'] }
                                  }).sort({ createdAt: -1 });

                                  if (matchingOffer) {
                                    priceStr = matchingOffer.offeredGroschen;
                                    if (matchingOffer.status === 'PENDING') {
                                      matchingOffer.status = 'ACCEPTED';
                                      await matchingOffer.save();
                                    }
                                  } else {
                                    priceStr = matchedItem.price ? matchedItem.price.toString() : "0";
                                  }
                                } else {
                                  priceStr = matchedItem.price ? matchedItem.price.toString() : "0";
                                }
                              }
                            }
                          }

                          const existingIndex = receiverChar.inventory.findIndex(inv => inv.tokenUri === tokenURI);
                          if (existingIndex > -1) {
                            if (!receiverChar.inventory[existingIndex].tokenIds.includes(tokenIdNum)) {
                              receiverChar.inventory[existingIndex].tokenIds.push(tokenIdNum);
                              receiverChar.inventory[existingIndex].amount = receiverChar.inventory[existingIndex].tokenIds.length;
                            }
                            if (receiverChar.inventory[existingIndex].type === "Equipment" && itemType !== "Equipment") {
                              receiverChar.inventory[existingIndex].type = itemType;
                            }
                          } else {
                            receiverChar.inventory.push({
                              name: metadata.name,
                              description: metadata.description || "",
                              type: itemType,
                              stats: stats,
                              tokenUri: tokenURI,
                              imageUri: metadata.image || "",
                              amount: 1,
                              tokenIds: [tokenIdNum],
                              seller: sellerName,
                              sellerTokenId: Number(sellerTokenIdStr),
                              price: priceStr
                            });
                          }

                          receiverChar.markModified('inventory');
                          await receiverChar.save();

                          console.log(`✅ Added Token #${tokenIdNum} to ${receiverChar.name}'s inventory.`);
                        }
                      }
                    } catch (err) {
                      console.error(`❌ Error adding item to receiver TBA (${toAddr}):`, err.message);
                    }
                  }
                }
              }
            } catch (err) {
              console.error(`❌ Error parsing/processing Equipment logs:`, err);
            }
          }

          // --- 2. PROCESS CHARACTER NFT LOGS ---
          if (characterNftAddress) {
            try {
              const charLogs = parseEventLogs({
                abi: characterNFTABI,
                eventName: ['CharacterMinted', 'RoleGranted', 'RoleRevoked'],
                logs: rawLogs.filter(l => l.address.toLowerCase() === characterNftAddress.toLowerCase()),
                strict: false
              });
              for (const log of charLogs) {
                if (log.eventName === 'CharacterMinted') {
                  const { player, tokenId, tba, name } = log.args;
                  console.log(`\n⚔️  [CharacterMinted] "${name}" (Token #${tokenId}) on Chain ${chainId}`);
                  try {
                    await Character.create({
                      chainId: Number(chainId),
                      tokenId: Number(tokenId),
                      name,
                      playerAddress: player.toLowerCase(),
                      tbaAddress: tba.toLowerCase(),
                      roles: ['CITIZEN'],
                    });
                    console.log(`✅ Saved to MongoDB: "${name}" | TBA: ${tba}`);
                  } catch (err) {
                    if (err.code === 11000) {
                      console.log(`⚠️  Character #${tokenId} already in DB, skipping.`);
                    } else {
                      console.error(`❌ Failed to save character:`, err.message);
                    }
                  }
                } else if (log.eventName === 'RoleGranted') {
                  const { role, account } = log.args;
                  const roleDoc = await Role.findOne({ hash: role.toLowerCase() });
                  const roleName = roleDoc ? roleDoc.name : role;
                  if (roleName === 'CITIZEN') continue;
                  console.log(`\n🎉 [RoleGranted] ${roleName} → ${account} on Chain ${chainId}`);
                  try {
                    await Character.updateOne(
                      { tbaAddress: account.toLowerCase() },
                      { $addToSet: { roles: roleName } },
                      { upsert: false }
                    );
                    console.log(`✅ Role "${roleName}" added to ${account}`);
                  } catch (err) {
                    console.error(`❌ Failed to update role:`, err.message);
                  }
                } else if (log.eventName === 'RoleRevoked') {
                  const { role, account } = log.args;
                  const roleDoc = await Role.findOne({ hash: role.toLowerCase() });
                  const roleName = roleDoc ? roleDoc.name : role;
                  console.log(`\n💔 [RoleRevoked] ${roleName} ← ${account} on Chain ${chainId}`);
                  try {
                    await Character.updateOne(
                      { tbaAddress: account.toLowerCase() },
                      { $pull: { roles: roleName } }
                    );
                    console.log(`✅ Role "${roleName}" removed from ${account}`);
                  } catch (err) {
                    console.error(`❌ Failed to remove role:`, err.message);
                  }
                }
              }
            } catch (err) {
              console.error(`❌ Error parsing/processing Character logs:`, err);
            }
          }

          // --- 3. PROCESS KINGDOM GOVERNOR LOGS ---
          if (governorAddress) {
            try {
              const govLogs = parseEventLogs({
                abi: governorABI,
                eventName: 'ProposalCreated',
                logs: rawLogs.filter(l => l.address.toLowerCase() === governorAddress.toLowerCase()),
                strict: false
              });
              for (const log of govLogs) {
                if (log.eventName === 'ProposalCreated') {
                  const { proposalId, proposer, targets, values, signatures, calldatas, voteStart, voteEnd, description } = log.args;
                  const proposalIdStr = proposalId.toString();
                  const proposerLower = proposer.toLowerCase();
                  const targetsLower = targets.map(t => t.toLowerCase());
                  const valuesStr = values.map(v => v.toString());
                  const calldatasHex = calldatas;
                  const voteStartNum = Number(voteStart);
                  const voteEndNum = Number(voteEnd);
                  const blockNumber = Number(log.blockNumber);
                  const txHash = log.transactionHash.toLowerCase();

                  console.log(`\n📜 [ProposalCreated] ID: ${proposalIdStr} (Chain ${chainId}) at Block ${blockNumber}`);

                  let actionType = 'unknown';
                  if (calldatasHex && calldatasHex.length > 0) {
                    const firstCalldata = calldatasHex[0];
                    if (firstCalldata.startsWith('0x2f2ff15d')) {
                      actionType = 'grantRole';
                    } else if (firstCalldata.startsWith('0xd547741f')) {
                      actionType = 'revokeRole';
                    } else if (firstCalldata.startsWith('0xe38335e5')) {
                      actionType = 'updateDelay';
                    } else {
                      actionType = 'customSpell';
                    }
                  }

                  let parsedTitle = 'Untitled Proposal';
                  let parsedDescription = description || '';

                  if (description && description.includes('\n')) {
                    const parts = description.split('\n');
                    parsedTitle = parts[0];
                    parsedDescription = parts.slice(1).join('\n');
                    if (!parsedDescription) {
                      parsedDescription = description;
                    }
                  } else if (description) {
                    parsedTitle = description.length > 60 ? description.slice(0, 57) + '...' : description;
                  }

                  try {
                    await Proposal.create({
                      proposalId: proposalIdStr,
                      proposer: proposerLower,
                      title: parsedTitle,
                      description: parsedDescription,
                      rawDescription: description,
                      targets: targetsLower,
                      values: valuesStr,
                      calldatas: calldatasHex,
                      voteStart: voteStartNum,
                      voteEnd: voteEndNum,
                      createdBlock: blockNumber,
                      txHash,
                      actionType
                    });
                    console.log(`✅ Saved Proposal #${proposalIdStr} to MongoDB: "${parsedTitle}"`);
                  } catch (err) {
                    if (err.code === 11000) {
                      await Proposal.updateOne({ proposalId: proposalIdStr }, { $set: { rawDescription: description } });
                      console.log(`⚠️  Proposal #${proposalIdStr} updated rawDescription in DB.`);
                    } else {
                      console.error(`❌ Failed to save Proposal #${proposalIdStr}:`, err.message);
                    }
                  }
                }
              }
            } catch (err) {
              console.error(`❌ Error parsing/processing Governor logs:`, err);
            }
          }

          // --- 4. PROCESS JOB BOARD LOGS ---
          const jobBoardAddress = ADDRESSES[chainId].JOB_BOARD;
          if (jobBoardAddress && jobBoardAddress !== "0x0000000000000000000000000000000000000000") {
            try {
              const jobLogs = parseEventLogs({
                abi: jobBoardABI,
                logs: rawLogs.filter(l => l.address.toLowerCase() === jobBoardAddress.toLowerCase()),
                strict: false
              });
              for (const log of jobLogs) {
                const blockNumber = Number(log.blockNumber);
                const txHash = log.transactionHash.toLowerCase();

                if (log.eventName === 'JobCreated') {
                  const { jobId, creator, groschenPerSecond, repPerSecond, initialDeposit, draftId } = log.args;
                  const jobIdStr = jobId.toString();
                  const creatorLower = creator.toLowerCase();

                  console.log(`\n📜 [JobCreated] ID: ${jobIdStr} (Chain ${chainId}) at Block ${blockNumber} | Draft ID: ${draftId}`);

                  let job = null;

                  // Try to find by unique draftId if provided and valid
                  if (draftId && mongoose.Types.ObjectId.isValid(draftId)) {
                    job = await Job.findById(draftId);
                  }

                  if (job) {
                    // Update matching draft to ACTIVE
                    job.jobId = jobIdStr;
                    job.status = 'ACTIVE';
                    job.remainingEscrow = initialDeposit.toString();
                    if (!job.hirers.includes(creatorLower)) {
                      job.hirers.push(creatorLower);
                    }
                    await job.save();
                    console.log(`✅ Activated Job Draft #${jobIdStr} in MongoDB (Title: "${job.title}")`);
                  } else {
                    // 3. Fallback: Job was created directly on the smart contract outside our UI
                    console.log(`⚠️ No matching draft found for Draft ID: ${draftId}. Creating new job listing from on-chain event.`);

                    // Look up character TBA/Name matching player EOA or TBA address
                    const char = await Character.findOne({
                      $or: [
                        { playerAddress: creatorLower },
                        { tbaAddress: creatorLower }
                      ]
                    });
                    const creatorTba = char ? char.tbaAddress : "";
                    const creatorName = char ? char.name : "";

                    job = new Job({
                      jobId: jobIdStr,
                      creator: creatorLower,
                      creatorTba: creatorTba,
                      creatorName: creatorName,
                      title: `On-Chain Contract #${jobIdStr}`,
                      description: `This job listing was created directly on the smart contract.`,
                      groschenPerDay: (BigInt(groschenPerSecond) * 86400n).toString(),
                      repPerDay: (BigInt(repPerSecond) * 86400n).toString(),
                      status: 'ACTIVE',
                      hirers: [creatorLower],
                      remainingEscrow: initialDeposit.toString()
                    });
                    await job.save();
                    console.log(`✅ Created brand new on-chain Job #${jobIdStr} in MongoDB`);
                  }
                }

                if (log.eventName === 'EmployeeHired') {
                  const { jobId, employeeTBA } = log.args;
                  const jobIdStr = jobId.toString();
                  const employeeLower = employeeTBA.toLowerCase();

                  console.log(`\n📜 [EmployeeHired] Job #${jobIdStr} hired Employee ${employeeLower}`);

                  const job = await Job.findOne({ jobId: jobIdStr });
                  if (job) {
                    const isAlreadyEmployed = job.activeEmployees.some(e => {
                      const tba = typeof e === 'string' ? e : e.employeeTba;
                      return tba.toLowerCase() === employeeLower;
                    });

                    if (!isAlreadyEmployed) {
                      const char = await Character.findOne({ tbaAddress: employeeLower });
                      const employeeEoa = char ? char.playerAddress.toLowerCase() : "";
                      const employeeName = char ? char.name : "Unknown Character";

                      job.activeEmployees.push({
                        employeeTba: employeeLower,
                        employeeEoa,
                        employeeName
                      });
                    }
                    const appIndex = job.applicants.findIndex(a => a.applicantTba.toLowerCase() === employeeLower);
                    if (appIndex !== -1) {
                      job.applicants[appIndex].status = 'ACCEPTED';
                    }
                    await job.save();
                    console.log(`✅ Updated Job #${jobIdStr} in DB: Hired employee ${employeeLower}`);
                  }
                }

                if (log.eventName === 'EmployeeRemoved') {
                  const { jobId, employeeTBA } = log.args;
                  const jobIdStr = jobId.toString();
                  const employeeLower = employeeTBA.toLowerCase();

                  console.log(`\n📜 [EmployeeRemoved] Job #${jobIdStr} removed Employee ${employeeLower}`);

                  const job = await Job.findOne({ jobId: jobIdStr });
                  if (job) {
                    job.activeEmployees = job.activeEmployees.filter(e => {
                      const tba = typeof e === 'string' ? e : e.employeeTba;
                      return tba.toLowerCase() !== employeeLower;
                    });
                    await job.save();
                    console.log(`✅ Updated Job #${jobIdStr} in DB: Removed employee ${employeeLower}`);
                  }
                }

                if (log.eventName === 'JobClosed') {
                  const { jobId } = log.args;
                  const jobIdStr = jobId.toString();

                  console.log(`\n📜 [JobClosed] Job #${jobIdStr} closed`);

                  const job = await Job.findOne({ jobId: jobIdStr });
                  if (job) {
                    job.status = 'CLOSED';
                    job.activeEmployees = [];
                    job.remainingEscrow = "0";
                    await job.save();
                    console.log(`✅ Updated Job #${jobIdStr} in DB: Set status to CLOSED`);
                  }
                }

                if (log.eventName === 'EscrowDeposited') {
                  const { jobId, amount } = log.args;
                  const jobIdStr = jobId.toString();
                  const depositAmount = BigInt(amount.toString());

                  console.log(`\n📜 [EscrowDeposited] Job #${jobIdStr} funded with ${depositAmount} Wei`);

                  const job = await Job.findOne({ jobId: jobIdStr });
                  if (job) {
                    const dbEscrow = BigInt(job.remainingEscrow || "0");
                    job.remainingEscrow = (dbEscrow + depositAmount).toString();
                    await job.save();
                    console.log(`✅ Updated Job #${jobIdStr} Escrow in DB: ${job.remainingEscrow}`);
                  }
                }

                if (log.eventName === 'HirerAdded') {
                  const { jobId, newHirer } = log.args;
                  const jobIdStr = jobId.toString();
                  const newHirerLower = newHirer.toLowerCase();

                  console.log(`\n📜 [HirerAdded] Job #${jobIdStr} added manager ${newHirerLower}`);

                  const job = await Job.findOne({ jobId: jobIdStr });
                  if (job) {
                    if (!job.hirers.includes(newHirerLower)) {
                      job.hirers.push(newHirerLower);
                    }
                    await job.save();
                    console.log(`✅ Updated Job #${jobIdStr} in DB: Added manager ${newHirerLower}`);
                  }
                }

                if (log.eventName === 'HirerRevoked') {
                  const { jobId, revokedHirer } = log.args;
                  const jobIdStr = jobId.toString();
                  const revokedHirerLower = revokedHirer.toLowerCase();

                  console.log(`\n📜 [HirerRevoked] Job #${jobIdStr} revoked manager ${revokedHirerLower}`);

                  const job = await Job.findOne({ jobId: jobIdStr });
                  if (job) {
                    job.hirers = job.hirers.filter(h => h.toLowerCase() !== revokedHirerLower);
                    await job.save();
                    console.log(`✅ Updated Job #${jobIdStr} in DB: Revoked manager ${revokedHirerLower}`);
                  }
                }

                if (log.eventName === 'SalaryClaimed') {
                  const { jobId, employeeTBA, groschenAmount, repAmount, timeElapsed } = log.args;
                  const jobIdStr = jobId.toString();
                  const employeeLower = employeeTBA.toLowerCase();
                  const elapsedSeconds = Number(timeElapsed);

                  console.log(`\n📜 [SalaryClaimed] Job #${jobIdStr} claimed by ${employeeLower} for ${elapsedSeconds}s`);

                  const job = await Job.findOne({ jobId: jobIdStr });
                  if (job) {
                    const payout = BigInt(groschenAmount.toString());
                    const dbEscrow = BigInt(job.remainingEscrow || "0");
                    const newEscrow = dbEscrow > payout ? dbEscrow - payout : 0n;
                    job.remainingEscrow = newEscrow.toString();
                    await job.save();

                    const character = await Character.findOne({ tbaAddress: employeeLower });
                    if (character) {
                      const elapsedBig = BigInt(elapsedSeconds);

                      const strRate = BigInt(job.strPerDay || "0") / 86400n;
                      const agiRate = BigInt(job.agiPerDay || "0") / 86400n;
                      const intRate = BigInt(job.intPerDay || "0") / 86400n;

                      const currentStr = BigInt(character.strength || "0");
                      const currentAgi = BigInt(character.agility || "0");
                      const currentInt = BigInt(character.intelligence || "0");

                      character.strength = (currentStr + (strRate * elapsedBig)).toString();
                      character.agility = (currentAgi + (agiRate * elapsedBig)).toString();
                      character.intelligence = (currentInt + (intRate * elapsedBig)).toString();

                      await character.save();
                      console.log(`✅ Updated Character ${employeeLower} stats in DB: +${strRate * elapsedBig} STR, +${agiRate * elapsedBig} AGI, +${intRate * elapsedBig} INT`);
                    } else {
                      console.warn(`⚠️ [SalaryClaimed] Character with TBA ${employeeLower} not found in DB`);
                    }
                  }
                }
              }
            } catch (err) {
              console.error(`❌ Error parsing/processing JobBoard logs:`, err);
            }
          }
        },
        onError: (error) => {
          if (error.message.includes('invalid block range params') || error.message.includes('filter not found')) return;
          console.error(`❌ Error in unified event listener (Chain ${chainId}):`, error);
        }
      });
    }
  }
};

// ============================================================
// Offers API (Hybrid Off-Chain Orderbook)
// ============================================================

// POST /api/offers - Buyer submits an EIP-712 signed offer
app.post('/api/offers', async (req, res) => {
  try {
    const {
      buyerTbaAddress,
      merchantTbaAddress,
      listingHash,
      quantity,
      offeredGroschen,
      items,
      nonce,
      deadline,
      buyerSignature,
      itemName,
      merchantName,
      imageUri,
      originalListing,
      chainId
    } = req.body;

    if (!buyerTbaAddress || !merchantTbaAddress || !listingHash || !quantity || !offeredGroschen || !buyerSignature || !chainId) {
      return res.status(400).json({ error: 'Missing required offer fields!' });
    }

    const publicClient = clients[chainId]?.public;
    if (!publicClient) return res.status(400).json({ error: 'Unsupported chainId' });

    // Fetch the buyer character first to validate ownership and populate buyer info
    const buyerChar = await Character.findOne({ tbaAddress: buyerTbaAddress.toLowerCase() });
    if (!buyerChar) {
      return res.status(404).json({ error: 'Buyer character not found' });
    }

    // 1. Locate the Shop and Item in database
    const shop = await Shop.findOne({ merchantTbaAddress: merchantTbaAddress.toLowerCase() });
    if (!shop) {
      return res.status(404).json({ error: 'Merchant shop profile not found!' });
    }
    const foundItem = shop.inventory.find(inv => inv.nonce === originalListing.nonce);
    if (!foundItem) {
      return res.status(404).json({ error: 'Merchant listing not found!' });
    }

    // 2. Validate Expiration
    const now = Math.floor(Date.now() / 1000);
    const listingDeadline = foundItem.deadline && foundItem.deadline !== "115792089237316195423570985008687907853269984665640564039457584007913129639935" ? Number(foundItem.deadline) : Infinity;
    const offerDeadline = Number(deadline);

    if (offerDeadline < now) {
      return res.status(400).json({ error: 'This trade offer has already expired!' });
    }
    if (offerDeadline > listingDeadline) {
      return res.status(400).json({ error: 'Offer deadline cannot exceed the listing deadline!' });
    }

    // 3. Validate Stock
    if (Number(quantity) > foundItem.amount) {
      return res.status(400).json({ error: `Not enough stock! Merchant only has ${foundItem.amount} units left.` });
    }

    // 4. Validate Limit Per Buyer (using merchant signature)
    const limitCheck = await validateLimitPerBuyer(foundItem.signature, buyerTbaAddress, quantity, foundItem.limitPerBuyer);
    if (!limitCheck.valid) {
      return res.status(limitCheck.status).json({ error: limitCheck.error });
    }

    // 5. Validate Buyer Eligibility (Roles & RPG Stats)
    const eligibilityCheck = await validateBuyerEligibility(buyerChar, foundItem, buyerTbaAddress, publicClient, chainId);
    if (!eligibilityCheck.valid) {
      return res.status(eligibilityCheck.status).json({ error: eligibilityCheck.error });
    }

    // 6. Validate Buyer's TBA Groschen Balance
    try {
      const groschenBalance = await publicClient.readContract({
        address: ADDRESSES[chainId]?.GROSCHEN_TOKEN,
        abi: reputationTokenABI,
        functionName: 'balanceOf',
        args: [buyerTbaAddress]
      });
      if (groschenBalance < BigInt(offeredGroschen)) {
        return res.status(400).json({ error: `Insufficient Groschen in TBA! Your TBA has ${formatEther(groschenBalance)}g, but you offered ${formatEther(BigInt(offeredGroschen))}g.` });
      }
    } catch (err) {
      console.error("Failed to verify TBA Groschen balance:", err);
      return res.status(500).json({ error: 'Failed to verify Groschen balance with blockchain.' });
    }

    // 7. Validate Trade Items Ownership
    const itemsCheck = validateTradeItemsOwnership(buyerChar, items);
    if (!itemsCheck.valid) {
      return res.status(itemsCheck.status).json({ error: itemsCheck.error });
    }

    // 8. Verify buyer signature (Signed by character owner EOA address)
    try {
      const buyerAddress = getAddress(buyerChar.playerAddress);
      const isBuyerSigValid = await verifyTypedData({
        address: buyerAddress,
        domain: {
          name: 'KingdomMarketplace',
          version: '1',
          chainId: Number(chainId),
          verifyingContract: ADDRESSES[chainId]?.MARKETPLACE
        },
        types: {
          Offer: [
            { name: 'buyerTBA', type: 'address' },
            { name: 'listingHash', type: 'bytes32' },
            { name: 'quantity', type: 'uint256' },
            { name: 'offeredGroschen', type: 'uint256' },
            { name: 'items', type: 'TradeItem[]' },
            { name: 'nonce', type: 'uint256' },
            { name: 'deadline', type: 'uint256' }
          ],
          TradeItem: [
            { name: 'tokenId', type: 'uint256' }
          ]
        },
        primaryType: 'Offer',
        message: {
          buyerTBA: getAddress(buyerTbaAddress),
          listingHash: listingHash,
          quantity: BigInt(quantity),
          offeredGroschen: BigInt(offeredGroschen),
          items: (items || []).map(item => ({ tokenId: BigInt(item.tokenId) })),
          nonce: BigInt(nonce),
          deadline: BigInt(deadline)
        },
        signature: buyerSignature
      });
      if (!isBuyerSigValid) {
        return res.status(400).json({ error: 'Invalid buyer signature!' });
      }
    } catch (err) {
      console.error("Failed to verify buyer signature:", err);
      return res.status(500).json({ error: 'Failed to verify buyer signature.' });
    }

    const newOffer = new Offer({
      buyerTbaAddress: buyerTbaAddress.toLowerCase(),
      buyerName: buyerChar.onChainName || buyerChar.name || "Unknown",
      buyerTokenId: buyerChar.tokenId,
      merchantTbaAddress: merchantTbaAddress.toLowerCase(),
      listingHash,
      offeredGroschen,
      items,
      nonce,
      deadline,
      quantity: Number(quantity),
      buyerSignature,
      itemName,
      merchantName,
      imageUri,
      originalListing,
      status: 'PENDING'
    });

    await newOffer.save();
    res.status(201).json({ success: true, offer: newOffer });
  } catch (err) {
    console.error("Error creating offer:", err);
    res.status(500).json({ error: 'Failed to create offer' });
  }
});

// GET /api/offers/:merchantTbaAddress - Merchant fetches all pending offers
app.get('/api/offers/:merchantTbaAddress', async (req, res) => {
  try {
    const queryAddress = req.params.merchantTbaAddress.toLowerCase();
    console.log(`🔍 [GET /api/offers] Fetching offers for merchantTbaAddress: "${queryAddress}" (status: PENDING)`);
    const offers = await Offer.find({
      merchantTbaAddress: queryAddress,
      status: 'PENDING'
    }).sort({ createdAt: -1 }).lean();
    console.log(`🔍 [GET /api/offers] Offers found in database: ${offers.length}`);

    const shop = await Shop.findOne({ merchantTbaAddress: queryAddress }).select('tokenId');
    const merchantTokenId = shop ? shop.tokenId : 0;

    const now = Math.floor(Date.now() / 1000);
    const validOffers = [];
    const expiredOfferIds = [];

    offers.forEach((offer) => {
      if (!offer.deadline || offer.deadline === "115792089237316195423570985008687907853269984665640564039457584007913129639935") {
        validOffers.push(offer);
      } else if (Number(offer.deadline) > now) {
        validOffers.push(offer);
      } else {
        expiredOfferIds.push(offer._id);
      }
    });

    if (expiredOfferIds.length > 0) {
      await Offer.deleteMany({ _id: { $in: expiredOfferIds } });
      console.log(`🗑️ Garbage Collection: Removed ${expiredOfferIds.length} expired pending offers for merchant ${queryAddress}`);
    }

    const enrichedOffers = validOffers.map((offer) => {
      return {
        ...offer,
        buyerName: offer.buyerName || "Unknown",
        buyerTokenId: offer.buyerTokenId !== undefined ? offer.buyerTokenId : null,
        hagglePenalty: offer.originalListing ? offer.originalListing.haggleRepPenalty : 0
      };
    });

    res.json(enrichedOffers);
  } catch (err) {
    console.error("Failed to fetch offers:", err);
    res.status(500).json({ error: 'Failed to fetch offers' });
  }
});

// GET /api/offers/buyer/:buyerTbaAddress - Buyer fetches all offers they made
app.get('/api/offers/buyer/:buyerTbaAddress', async (req, res) => {
  try {
    const queryAddress = req.params.buyerTbaAddress.toLowerCase();
    const offers = await Offer.find({ buyerTbaAddress: queryAddress }).sort({ createdAt: -1 }).lean();

    const now = Math.floor(Date.now() / 1000);
    const validOffers = [];
    const expiredOfferIds = [];

    offers.forEach((offer) => {
      // Only garbage collect PENDING offers
      if (offer.status !== 'PENDING') {
        validOffers.push(offer);
        return;
      }

      if (!offer.deadline || offer.deadline === "115792089237316195423570985008687907853269984665640564039457584007913129639935") {
        validOffers.push(offer);
      } else if (Number(offer.deadline) > now) {
        validOffers.push(offer);
      } else {
        expiredOfferIds.push(offer._id);
      }
    });

    if (expiredOfferIds.length > 0) {
      await Offer.deleteMany({ _id: { $in: expiredOfferIds } });
      console.log(`🗑️ Garbage Collection: Removed ${expiredOfferIds.length} expired pending offers for buyer ${queryAddress}`);
    }

    res.json(validOffers);
  } catch (err) {
    console.error("Failed to fetch buyer offers:", err);
    res.status(500).json({ error: 'Failed to fetch buyer offers' });
  }
});

// POST /api/offers/accept - Merchant accepts an offer
app.post('/api/offers/accept', async (req, res) => {
  try {
    const { offerId } = req.body;
    const offer = await Offer.findById(offerId);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });

    offer.status = 'ACCEPTED';
    await offer.save();

    // Decrement Dynamic Inventory Stock of the listing
    const shop = await Shop.findOne({ merchantTbaAddress: offer.merchantTbaAddress.toLowerCase() });
    if (shop) {
      const foundItem = shop.inventory.find(inv => inv.nonce === offer.originalListing.nonce);
      if (foundItem) {
        foundItem.amount -= Number(offer.quantity || 1);
        if (foundItem.amount <= 0) {
          shop.inventory = shop.inventory.filter(inv => inv.nonce !== offer.originalListing.nonce);
        } else {
          shop.inventory = shop.inventory.map(inv => {
            if (inv.nonce === offer.originalListing.nonce) {
              inv.amount = foundItem.amount;
            }
            return inv;
          });
        }
        await shop.save();

        // Increment Purchase History log (using merchant signature)
        await PurchaseHistory.findOneAndUpdate(
          { listingHash: foundItem.signature, buyerTbaAddress: offer.buyerTbaAddress.toLowerCase() },
          { $inc: { quantityBought: Number(offer.quantity || 1) } },
          { upsert: true, new: true }
        );
      }
    }

    res.json({ success: true });
  } catch (err) {
    console.error("Error accepting offer:", err);
    res.status(500).json({ error: 'Failed to accept offer' });
  }
});

// POST /api/offers/decline - Merchant declines an offer (triggers slashReputation on-chain)
app.post('/api/offers/decline', async (req, res) => {
  try {
    const { offerId, penalty, chainId } = req.body;
    const offer = await Offer.findById(offerId);
    if (!offer) return res.status(404).json({ error: 'Offer not found' });

    if (penalty && Number(penalty) > 0 && !chainId) {
      return res.status(400).json({ error: 'Missing chainId for slashing reputation' });
    }

    offer.status = 'DECLINED';
    await offer.save();

    // If there is a penalty, execute slashReputation via Server Operator wallet
    if (penalty && Number(penalty) > 0) {
      console.log(`🗡️ Slashing ${penalty} REP from ${offer.buyerTbaAddress} on chain ${chainId}...`);

      const publicClient = clients[chainId]?.public;
      const walletClient = clients[chainId]?.wallet;

      if (publicClient && walletClient) {
        const { request } = await publicClient.simulateContract({
          address: ADDRESSES[chainId]?.MARKETPLACE,
          abi: MARKETPLACE_ABI,
          functionName: 'slashReputation',
          args: [offer.buyerTbaAddress, BigInt(penalty)],
          account: operatorAccount
        });

        const hash = await walletClient.writeContract(request);
        console.log(`✅ Reputation slashed! Tx: ${hash}`);
      }
    }

    res.json({ success: true });
  } catch (err) {
    console.error("Error declining offer:", err);

    // Try to extract the specific smart contract revert reason from viem
    let errorMessage = 'Failed to decline offer';
    if (err.shortMessage) {
      errorMessage = err.shortMessage;
    } else if (err.details) {
      errorMessage = err.details;
    } else if (err.message) {
      errorMessage = err.message;
    }

    res.status(500).json({ error: errorMessage });
  }
});

// ============================================================
// Job Board API
// ============================================================

// POST /api/jobs - Create a new job draft
app.post('/api/jobs', async (req, res) => {
  try {
    const { creator, creatorTba, creatorName, title, description, groschenPerDay, repPerDay, strPerDay, agiPerDay, intPerDay, minSTR, minAGI, minINT, minREP, deadline } = req.body;

    if (!creator || !title || !description || !groschenPerDay || !repPerDay) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const newJob = new Job({
      creator: creator.toLowerCase(),
      creatorTba: (creatorTba || "").toLowerCase(),
      creatorName: creatorName || "",
      title: title.trim(),
      description: description.trim(),
      groschenPerDay: groschenPerDay.toString(),
      repPerDay: repPerDay.toString(),
      strPerDay: (strPerDay || "0").toString(),
      agiPerDay: (agiPerDay || "0").toString(),
      intPerDay: (intPerDay || "0").toString(),
      minSTR: (minSTR || "0").toString(),
      minAGI: (minAGI || "0").toString(),
      minINT: (minINT || "0").toString(),
      minREP: (minREP || "0").toString(),
      deadline: deadline ? new Date(deadline) : null,
      status: 'DRAFT',
      hirers: creatorTba ? [creatorTba.toLowerCase()] : [creator.toLowerCase()],
      activeEmployees: [],
      applicants: []
    });

    await newJob.save();
    console.log(`💼 [API] Created Job Draft: "${newJob.title}" by ${newJob.creator}`);
    res.status(201).json({ success: true, job: newJob });
  } catch (err) {
    console.error("Error creating job draft:", err.message);
    res.status(500).json({ error: 'Failed to create job draft' });
  }
});

// DELETE /api/jobs/:id - Delete a job draft or closed listing (only allowed if status is DRAFT or CLOSED)
app.delete('/api/jobs/:id', async (req, res) => {
  try {
    const job = await Job.findById(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    if (job.status !== 'DRAFT' && job.status !== 'CLOSED') {
      return res.status(400).json({ error: 'Only drafts or closed jobs can be deleted' });
    }

    await Job.findByIdAndDelete(req.params.id);
    console.log(`🗑️ [API] Deleted Job Listing: "${job.title}" (Status: ${job.status}, ID: ${job._id})`);
    res.json({ success: true, message: 'Job deleted successfully' });
  } catch (err) {
    console.error("Error deleting job listing:", err.message);
    res.status(500).json({ error: 'Failed to delete job listing' });
  }
});

// GET /api/jobs - List all active jobs (or all drafts/active by a specific creator EOA or TBA)
app.get('/api/jobs', async (req, res) => {
  try {
    const { creator, creatorTba, employeeTba, status } = req.query;
    const filter = {};

    if (status && status !== 'all') {
      filter.status = status;
    } else if (!status && !creator && !creatorTba && !employeeTba) {
      filter.status = 'ACTIVE';
    }

    if (creator) {
      filter.creator = creator.toLowerCase();
    }
    if (creatorTba) {
      filter.creatorTba = creatorTba.toLowerCase();
    }
    if (employeeTba) {
      filter['activeEmployees.employeeTba'] = employeeTba.toLowerCase();
    }

    // If public query (no creator or creatorTba or employeeTba filter), only show active recruiting jobs
    if (!creator && !creatorTba && !employeeTba && filter.status === 'ACTIVE') {
      filter.recruiting = true;
    }

    const jobs = await Job.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ success: true, jobs });
  } catch (err) {
    console.error("Error listing jobs:", err.message);
    res.status(500).json({ error: 'Failed to fetch jobs list' });
  }
});
// GET /api/jobs/my-applications/:tba - Get all jobs the character (TBA) applied to
app.get('/api/jobs/my-applications/:tba', async (req, res) => {
  try {
    const { tba } = req.params;
    if (!tba) return res.status(400).json({ error: "TBA required" });

    // Use the newly added index to query natively without Javascript loops
    const appliedJobs = await Job.find({
      "applicants.applicantTba": tba.toLowerCase()
    }).sort({ createdAt: -1 }).lean();

    res.json({ success: true, jobs: appliedJobs });
  } catch (err) {
    console.error("Error fetching my applications:", err.message);
    res.status(500).json({ error: 'Failed to fetch applied jobs' });
  }
});

// GET /api/jobs/:id - Get a specific job detail (enriched with applicant character details)
app.get('/api/jobs/:id', async (req, res) => {
  try {
    const job = await Job.findById(req.params.id).lean();
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    // Fetch character info for all applicants and activeEmployees
    const activeTbas = job.activeEmployees.map(e => typeof e === 'string' ? e : e.employeeTba);
    const applicantTbas = job.applicants.map(a => a.applicantTba);
    const tbasToFetch = [...activeTbas, ...applicantTbas];

    const characters = await Character.find({ tbaAddress: { $in: tbasToFetch } }).lean();
    const charMap = {};
    characters.forEach(c => {
      charMap[c.tbaAddress.toLowerCase()] = c;
    });

    // Enrich activeEmployees
    const enrichedActiveEmployees = job.activeEmployees.map(e => {
      const tba = typeof e === 'string' ? e : e.employeeTba;
      const eoa = typeof e === 'string' ? "" : e.employeeEoa;
      const name = typeof e === 'string' ? "" : e.employeeName;
      const char = charMap[tba.toLowerCase()];
      return {
        tbaAddress: tba,
        employeeEoa: eoa || (char ? char.playerAddress.toLowerCase() : ""),
        employeeName: name || (char ? char.name : "Unknown Character"),
        tokenId: char ? char.tokenId : null,
        roles: char ? char.roles : []
      };
    });

    // Enrich applicants
    const enrichedApplicants = job.applicants.map(app => {
      const char = charMap[app.applicantTba.toLowerCase()];
      return {
        ...app,
        applicantEoa: app.applicantEoa || (char ? char.playerAddress.toLowerCase() : ""),
        applicantName: app.applicantName || (char ? char.name : "Unknown Character"),
        tokenId: char ? char.tokenId : null,
        strength: char ? char.strength : "0",
        agility: char ? char.agility : "0",
        intelligence: char ? char.intelligence : "0",
        roles: char ? char.roles : []
      };
    });

    res.json({
      success: true,
      job: {
        ...job,
        activeEmployees: enrichedActiveEmployees,
        applicants: enrichedApplicants
      }
    });
  } catch (err) {
    console.error("Error fetching job:", err.message);
    res.status(500).json({ error: 'Failed to fetch job details' });
  }
});

// POST /api/jobs/:id/apply - Apply to an active job
app.post('/api/jobs/:id/apply', async (req, res) => {
  try {
    const { applicantTba, coverLetter } = req.body;
    if (!applicantTba) {
      return res.status(400).json({ error: 'Missing applicantTba' });
    }

    const job = await Job.findById(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    if (job.status !== 'ACTIVE') {
      return res.status(400).json({ error: 'Job is not open for applications' });
    }

    if (!job.recruiting) {
      return res.status(400).json({ error: 'Recruitment for this job is currently paused' });
    }

    // Verify character exists and meets requirements
    const character = await Character.findOne({ tbaAddress: applicantTba.toLowerCase() });
    if (!character) {
      return res.status(404).json({ error: 'Character not found for this TBA address' });
    }

    // Requirements check (stats comparison using BigInt)
    const charSTR = BigInt(character.strength || "0");
    const charAGI = BigInt(character.agility || "0");
    const charINT = BigInt(character.intelligence || "0");

    const reqSTR = BigInt(job.minSTR || "0");
    const reqAGI = BigInt(job.minAGI || "0");
    const reqINT = BigInt(job.minINT || "0");

    if (charSTR < reqSTR || charAGI < reqAGI || charINT < reqINT) {
      return res.status(400).json({ error: 'Character does not meet the minimum attribute requirements for this job.' });
    }

    // Check if already applied
    const alreadyApplied = job.applicants.some(a => a.applicantTba.toLowerCase() === applicantTba.toLowerCase());
    if (alreadyApplied) {
      return res.status(400).json({ error: 'You have already applied to this job' });
    }

    job.applicants.push({
      applicantTba: applicantTba.toLowerCase(),
      applicantEoa: character.playerAddress.toLowerCase(),
      applicantName: character.name,
      coverLetter: (coverLetter || "").trim().slice(0, 1000), // Enforce length limit to prevent large payload DoS
      status: 'PENDING'
    });

    await job.save();
    console.log(`💼 [API] Character ${applicantTba} applied to Job "${job.title}"`);
    res.json({ success: true, job });
  } catch (err) {
    console.error("Error submitting application:", err.message);
    res.status(500).json({ error: 'Failed to submit application' });
  }
});

// POST /api/jobs/:id/reject - Reject a candidate
app.post('/api/jobs/:id/reject', async (req, res) => {
  try {
    const { applicantTba, hirer } = req.body;
    if (!applicantTba || !hirer) {
      return res.status(400).json({ error: 'Missing applicantTba or hirer' });
    }

    const job = await Job.findById(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    if (!job.hirers.includes(hirer.toLowerCase())) {
      return res.status(403).json({ error: 'Only authorized hirers can manage applications' });
    }

    const appIndex = job.applicants.findIndex(a => a.applicantTba.toLowerCase() === applicantTba.toLowerCase());
    if (appIndex === -1) {
      return res.status(404).json({ error: 'Application not found' });
    }

    job.applicants[appIndex].status = 'REJECTED';
    await job.save();

    console.log(`💼 [API] Hirer ${hirer} rejected application of ${applicantTba} for Job "${job.title}"`);
    res.json({ success: true, job });
  } catch (err) {
    console.error("Error rejecting application:", err.message);
    res.status(500).json({ error: 'Failed to process application rejection' });
  }
});

// POST /api/jobs/:id/toggle-recruiting - Toggle recruiting status (gas-free visibility toggle)
app.post('/api/jobs/:id/toggle-recruiting', async (req, res) => {
  try {
    const { hirer } = req.body;
    if (!hirer) {
      return res.status(400).json({ error: 'Missing hirer address' });
    }

    const job = await Job.findById(req.params.id);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    if (!job.hirers.includes(hirer.toLowerCase())) {
      return res.status(403).json({ error: 'Only authorized hirers can manage this listing' });
    }

    job.recruiting = !job.recruiting;
    await job.save();

    console.log(`💼 [API] Hirer ${hirer} toggled recruitment visibility for "${job.title}" to: ${job.recruiting}`);
    res.json({ success: true, job });
  } catch (err) {
    console.error("Error toggling recruiting status:", err.message);
    res.status(500).json({ error: 'Failed to toggle recruiting status' });
  }
});

// ============================================================
// Start Server
// ============================================================

const startServer = async () => {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log("✅ Connected to MongoDB (KingDomChain)");

    app.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
    });

    startBlockchainListener();

  } catch (error) {
    console.error("❌ Failed to start server:", error.message);
    process.exit(1);
  }
};

startServer();
