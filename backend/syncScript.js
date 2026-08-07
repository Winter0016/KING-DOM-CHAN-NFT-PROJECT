import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { createPublicClient, http } from 'viem';
import { sepolia, arbitrumSepolia } from 'viem/chains';
import characterNFTJSON from '../frontend/src/constants/CharacterNFT.json' assert { type: 'json' };
const characterNFTABI = characterNFTJSON.abi;
import Character from './models/Character.js';

dotenv.config();

const RPC_URL = process.env.RPC_URL;
const ARB_SEPOLIA_RPC_URL = process.env.ARB_SEPOLIA_RPC_URL;
const MONGODB_URI = process.env.MONGODB_URI;

const ADDRESSES = {
  11155111: {
    CHARACTER_NFT: "0xE05BA81c137E1e907987a7827F6A3ca8A8aFEeCE",
  },
  421614: {
    CHARACTER_NFT: "0x0E1942515B03DeaA8af6D8Fa791F9f70B993E4eB",
  }
};

const clients = {
  11155111: createPublicClient({ chain: sepolia, transport: http(RPC_URL) }),
  421614: createPublicClient({ chain: arbitrumSepolia, transport: http(ARB_SEPOLIA_RPC_URL) })
};

async function syncMissingCharacters() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log("✅ Connected to MongoDB");

    try {
      await Character.collection.dropIndex('tokenId_1');
      console.log("✅ Dropped old unique index for tokenId");
    } catch (e) {
      console.log("ℹ️ Index tokenId_1 already dropped or doesn't exist");
    }

    for (const chainId of [11155111, 421614]) {
      const publicClient = clients[chainId];
      const address = ADDRESSES[chainId].CHARACTER_NFT;
      console.log(`\n🔍 Checking Chain ${chainId} (Contract: ${address})...`);

      const currentTokenId = await publicClient.readContract({
        address,
        abi: characterNFTABI,
        functionName: 'currentTokenId',
      });

      console.log(`Current Token ID on Chain ${chainId}: ${currentTokenId}`);

      for (let i = 1; i <= Number(currentTokenId); i++) {
        const tokenId = BigInt(i);

        const tba = await publicClient.readContract({
          address,
          abi: characterNFTABI,
          functionName: 'tokenBoundAccount',
          args: [tokenId]
        });

        const characterData = await publicClient.readContract({
          address,
          abi: characterNFTABI,
          functionName: 'characters',
          args: [tokenId]
        });

        const owner = await publicClient.readContract({
          address,
          abi: characterNFTABI,
          functionName: 'ownerOf',
          args: [tokenId]
        });

        const name = characterData;

        const exists = await Character.findOne({ tokenId: Number(tokenId), tbaAddress: tba.toLowerCase() });
        if (!exists) {
          await Character.create({
            chainId: Number(chainId),
            tokenId: Number(tokenId),
            name,
            playerAddress: owner.toLowerCase(),
            tbaAddress: tba.toLowerCase(),
            roles: ['CITIZEN'],
          });
          console.log(`✨ Added missing character: "${name}" (ID ${tokenId}) to DB.`);
        } else {
          console.log(`✔️ Character "${name}" (ID ${tokenId}) already in DB.`);
        }
      }
    }

    console.log("\n🎉 Sync Complete!");
    process.exit(0);
  } catch (err) {
    console.error("❌ Sync Error:", err);
    process.exit(1);
  }
}

syncMissingCharacters();
