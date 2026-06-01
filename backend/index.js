import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import multer from 'multer';
import axios from 'axios';
import FormData from 'form-data';
import { createPublicClient, createWalletClient, http, verifyTypedData, keccak256, encodeAbiParameters, stringToBytes } from 'viem';
import { sepolia, arbitrumSepolia } from 'viem/chains';

import characterNFTABI from '../frontend/src/constants/CharacterNFT.json' with { type: 'json' };
import Character from './models/Character.js';
import Role from './models/Role.js';
import Shop from './models/Shop.js';
import Offer from './models/Offer.js';
import { privateKeyToAccount } from 'viem/accounts';
import PurchaseHistory from './models/PurchaseHistory.js';

// Load environment variables from .env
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
    EQUIPMENT_NFT: "0x3f2d431bbEeea1F29ac1a532d44368f6bF053279",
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

// GET a single character by their TBA address
app.get('/api/characters/:tbaAddress', async (req, res) => {
  try {
    const character = await Character.findOne({ tbaAddress: req.params.tbaAddress.toLowerCase() });
    if (!character) return res.status(404).json({ error: 'Character not found' });
    res.json(character);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch character' });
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
    const items = shop.inventory.map(item => ({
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

console.log("marketplace address", process.env.MARKETPLACE_ADDRESS);

// POST /api/shop/add-item - Verify signature and add item to Shop inventory
app.post('/api/shop/add-item', async (req, res) => {

  try {
    const { itemData, signature, merchantTbaAddress } = req.body;

    if (!itemData || !signature || !merchantTbaAddress) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // 1. Database Lookup for Ownership Security
    // Find the character associated with this TBA to get the playerAddress (the actual human wallet)
    const character = await Character.findOne({ tbaAddress: merchantTbaAddress.toLowerCase() });

    if (!character) {
      return res.status(404).json({ error: 'Merchant character not found in database. Is the TBA address correct?' });
    }

    // 2. Define the EIP-712 Domain and Types
    // This MUST exactly match what the frontend signs and what Marketplace.sol expects!
    const domain = {
      name: 'KingdomMarketplace',
      version: '1',
      chainId: 11155111, // Sepolia testnet
      verifyingContract: process.env.MARKETPLACE_ADDRESS || '0x0000000000000000000000000000000000000000'
    };

    const types = {
      Listing: [
        { name: 'seller', type: 'address' },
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
      seller: itemData.seller,
      sellerTokenId: BigInt(itemData.sellerTokenId),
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
    const itemToStore = {
      name: itemData.name,
      description: itemData.description,
      type: itemData.type,
      stats: itemData.stats || {},
      amount: Number(itemData.amount || 1),
      price: String(itemData.price), // Precise price string in Groschen
      imageUri: itemData.imageUri,
      tokenURI: itemData.tokenURI,
      allowedRoles: itemData.allowedRoles || [],
      seller: itemData.seller.toLowerCase(),
      sellerTokenId: Number(itemData.sellerTokenId),
      haggleRepBonus: String(itemData.haggleRepBonus || 0),
      haggleRepPenalty: String(itemData.haggleRepPenalty || 0),
      limitPerBuyer: Number(itemData.limitPerBuyer || 0),
      nonce: String(itemData.nonce), // Stringified nonce salt
      deadline: String(itemData.deadline), // Stringified deadline to support uint256 max
      signature
    };

    let shop = await Shop.findOne({ merchantTbaAddress: merchantTbaAddress.toLowerCase() });

    if (!shop) {
      shop = new Shop({
        merchantTbaAddress: merchantTbaAddress.toLowerCase(),
        merchantName: character.name, // The on-chain character name e.g. "Vincent Lorento"
        tokenId: character.tokenId, // Store the on-chain Token ID of this merchant
        inventory: [itemToStore]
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
    const shops = await Shop.find().sort({ updatedAt: -1 });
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
      "Listing(address seller,uint256 sellerTokenId,string tokenURI,uint256 price,uint256 amount,uint256 haggleRepBonus,uint256 haggleRepPenalty,uint256 nonce,uint256 deadline)"
    )
  );

  const tokenURIHash = keccak256(stringToBytes(listing.tokenURI));

  const encodedData = encodeAbiParameters(
    [
      { name: 'typehash', type: 'bytes32' },
      { name: 'seller', type: 'address' },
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
      listing.seller,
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

    // 2. Validate Stock Availability
    if (quantity > foundItem.amount) {
      return res.status(400).json({ error: `Not enough stock! Merchant only has ${foundItem.amount} units left.` });
    }

    // 3. Enforce limitPerBuyer (if configured)
    if (foundItem.limitPerBuyer > 0) {
      const record = await PurchaseHistory.findOne({
        listingHash: signature,
        buyerTbaAddress: buyerTbaAddress.toLowerCase()
      });

      const alreadyBought = record ? record.quantityBought : 0;
      if (alreadyBought + Number(quantity) > foundItem.limitPerBuyer) {
        return res.status(400).json({
          error: `Purchase exceeds merchant limit! You have already bought ${alreadyBought}/${foundItem.limitPerBuyer} units of this item.`
        });
      }
    }

    // 4. Verify Stat Requirements
    let requiredMinReputation = "0";
    if (foundItem.stats) {
      const buyerCharacter = await Character.findOne({ tbaAddress: buyerTbaAddress.toLowerCase() });
      if (!buyerCharacter) {
        return res.status(404).json({ error: 'Buyer character not found!' });
      }

      // Check DB Stats (strength, agility, intelligence)
      const minStrength = foundItem.stats["Min. Streg"];
      if (minStrength && BigInt(buyerCharacter.strength || "0") < BigInt(minStrength)) {
        return res.status(400).json({ error: `Not enough strength! Required: ${minStrength}` });
      }

      const minAgility = foundItem.stats["Min. Agil"];
      if (minAgility && BigInt(buyerCharacter.agility || "0") < BigInt(minAgility)) {
        return res.status(400).json({ error: `Not enough agility! Required: ${minAgility}` });
      }

      const minIntelligence = foundItem.stats["Min. Intel"];
      if (minIntelligence && BigInt(buyerCharacter.intelligence || "0") < BigInt(minIntelligence)) {
        return res.status(400).json({ error: `Not enough intelligence! Required: ${minIntelligence}` });
      }

      // Check On-Chain Reputation via viem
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
            return res.status(400).json({ error: `Not enough reputation! Required: ${minReputation}` });
          }
          requiredMinReputation = minReputation.toString();
        } catch (err) {
          console.error("Failed to fetch reputation balance:", err);
          return res.status(500).json({ error: 'Failed to verify reputation balance with blockchain.' });
        }
      }
    }

    // 5. Generate Solidity-compatible Listing Hash
    const listing = {
      seller: foundItem.seller,
      sellerTokenId: foundItem.sellerTokenId,
      tokenURI: foundItem.tokenURI,
      price: foundItem.price,
      amount: foundItem.amount,
      haggleRepBonus: foundItem.haggleRepBonus,
      haggleRepPenalty: foundItem.haggleRepPenalty,
      nonce: foundItem.nonce,
      deadline: foundItem.deadline
    };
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
        buyer: buyerTbaAddress.toLowerCase(),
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
        buyer: buyerTbaAddress.toLowerCase(),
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

// POST /api/shop/confirm-purchase - Decrement inventory stock and update purchase history
app.post('/api/shop/confirm-purchase', async (req, res) => {
  try {
    const { buyerTbaAddress, signature, quantity, merchantTbaAddress } = req.body;

    if (!buyerTbaAddress || !signature || !quantity || !merchantTbaAddress) {
      return res.status(400).json({ error: 'Missing required parameters!' });
    }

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

    console.log(`🛒 Stock updated & purchase history logged for ${buyerTbaAddress} | Quantity: ${quantity}`);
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
    
    console.log(`🎧 Listening for events on CharacterNFT at ${characterNftAddress} (Chain ${chainId})...`);

    // Listen for CharacterMinted -> create a new doc in MongoDB
    publicClient.watchContractEvent({
      address: characterNftAddress,
      abi: characterNFTABI,
      eventName: 'CharacterMinted',
      onLogs: async (logs) => {
        for (const log of logs) {
          const { player, tokenId, tba, name } = log.args;
          console.log(`\n⚔️  [CharacterMinted] "${name}" (Token #${tokenId}) on Chain ${chainId}`);
          try {
            await Character.create({
              tokenId: Number(tokenId),
              name,
              playerAddress: player.toLowerCase(),
              tbaAddress: tba.toLowerCase(),
              roles: ['CITIZEN'], // CITIZEN is always granted at mint time
            });
            console.log(`✅ Saved to MongoDB: "${name}" | TBA: ${tba}`);
          } catch (err) {
            if (err.code === 11000) {
              console.log(`⚠️  Character #${tokenId} already in DB, skipping.`);
            } else {
              console.error(`❌ Failed to save character:`, err.message);
            }
          }
        }
      }
    });

    // Listen for RoleGranted -> push the role name into the character's roles array
    publicClient.watchContractEvent({
      address: characterNftAddress,
      abi: characterNFTABI,
      eventName: 'RoleGranted',
      onLogs: async (logs) => {
        for (const log of logs) {
          const { role, account } = log.args;
          const roleDoc = await Role.findOne({ hash: role.toLowerCase() });
          const roleName = roleDoc ? roleDoc.name : role;
          // Skip CITIZEN — it's already set during CharacterMinted to avoid race condition
          if (roleName === 'CITIZEN') return;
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
        }
      }
    });

    // Listen for RoleRevoked -> pull the role name from the character's roles array
    publicClient.watchContractEvent({
      address: characterNftAddress,
      abi: characterNFTABI,
      eventName: 'RoleRevoked',
      onLogs: async (logs) => {
        for (const log of logs) {
          const { role, account } = log.args;
          const roleDoc = await Role.findOne({ hash: role.toLowerCase() });
          const roleName = roleDoc ? roleDoc.name : role;
          console.log(`\n💔 [RoleRevoked] ${roleName} ← ${account} on Chain ${chainId}`);
          try {
            await Character.updateOne(
              { tbaAddress: account.toLowerCase() },
              { $pull: { roles: roleName } } // $pull removes the role
            );
            console.log(`✅ Role "${roleName}" removed from ${account}`);
          } catch (err) {
            console.error(`❌ Failed to remove role:`, err.message);
          }
        }
      }
    });
  }
};

// ============================================================
// Offers API (Hybrid Off-Chain Orderbook)
// ============================================================

// POST /api/offers - Buyer submits an EIP-712 signed offer
app.post('/api/offers', async (req, res) => {
  try {
    const { buyerTbaAddress, merchantTbaAddress, listingHash, offeredGroschen, items, nonce, deadline, buyerSignature } = req.body;
    
    const newOffer = new Offer({
      buyerTbaAddress,
      merchantTbaAddress,
      listingHash,
      offeredGroschen,
      items,
      nonce,
      deadline,
      buyerSignature,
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
    const offers = await Offer.find({ 
      merchantTbaAddress: req.params.merchantTbaAddress,
      status: 'PENDING'
    }).sort({ createdAt: -1 }).lean();
    
    const shop = await Shop.findOne({ merchantTbaAddress: req.params.merchantTbaAddress.toLowerCase() });
    
    const enrichedOffers = await Promise.all(offers.map(async (offer) => {
      const buyerCharacter = await Character.findOne({ tbaAddress: offer.buyerTbaAddress.toLowerCase() });
      const buyerTokenId = buyerCharacter ? buyerCharacter.tokenId : null;
      const buyerName = buyerCharacter ? buyerCharacter.onChainName : "Unknown";
      
      let originalListing = null;
      let itemName = "Unknown Item";
      let hagglePenalty = 0;
      
      if (shop) {
        for (const item of shop.inventory) {
          const itemListing = {
            seller: item.seller,
            sellerTokenId: item.sellerTokenId,
            tokenURI: item.tokenURI,
            price: item.price,
            amount: item.amount,
            haggleRepBonus: item.haggleRepBonus,
            haggleRepPenalty: item.haggleRepPenalty,
            nonce: item.nonce,
            deadline: item.deadline
          };
          const hash = getListingHash(itemListing);
          if (hash === offer.listingHash) {
            originalListing = itemListing;
            itemName = item.name;
            hagglePenalty = item.haggleRepPenalty;
            break;
          }
        }
      }
      
      return {
        ...offer,
        buyerTokenId,
        buyerName,
        originalListing,
        itemName,
        hagglePenalty
      };
    }));
    
    res.json(enrichedOffers);
  } catch (err) {
    console.error("Failed to fetch offers:", err);
    res.status(500).json({ error: 'Failed to fetch offers' });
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
    
    res.json({ success: true });
  } catch (err) {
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
    res.status(500).json({ error: 'Failed to decline offer' });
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
