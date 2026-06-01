/**
 * sync.js — One-time historical sync script
 * Uses the Etherscan API (no block range limit) to fetch all past
 * CharacterMinted events and save them to MongoDB.
 *
 * Run with: node scripts/sync.js
 */

import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { decodeEventLog } from 'viem';

import characterNFTABI from '../../frontend/src/constants/CharacterNFT.json' with { type: 'json' };
import Character from '../models/Character.js';

dotenv.config();

const CHARACTER_NFT_ADDRESS = "0xE05BA81c137E1e907987a7827F6A3ca8A8aFEeCE";
const DEPLOY_BLOCK = 10918543;

// The keccak256 hash of the CharacterMinted event signature
const CHAR_MINTED_TOPIC = "0x15ccb6a2461ad57b2c6a7b79a36f85d63504e300b34604904e394b05a2192afb";

const sync = async () => {
  console.log('🔄 Connecting to MongoDB...');
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('✅ Connected!\n');

  console.log('🔍 Fetching historical CharacterMinted events via Etherscan API...');

  const apiKey = process.env.ETHERSCAN_API_KEY || 'YourApiKeyToken';
  // Etherscan V2 API - chainid 11155111 = Sepolia
  const url = `https://api.etherscan.io/v2/api?chainid=11155111&module=logs&action=getLogs` +
    `&address=${CHARACTER_NFT_ADDRESS}` +
    `&topic0=${CHAR_MINTED_TOPIC}` +
    `&fromBlock=${DEPLOY_BLOCK}` +
    `&toBlock=latest` +
    `&apikey=${apiKey}`;

  const response = await fetch(url);
  const data = await response.json();

  if (data.status !== '1' && data.message !== 'No records found') {
    console.error('❌ Etherscan API error:', data.message, data.result);
    process.exit(1);
  }

  const rawLogs = data.result || [];
  console.log(`📜 Found ${rawLogs.length} CharacterMinted event(s) on chain.\n`);

  for (const rawLog of rawLogs) {
    // Use viem's decodeEventLog to parse the raw hex into readable values
    const decoded = decodeEventLog({
      abi: characterNFTABI,
      eventName: 'CharacterMinted',
      topics: rawLog.topics,
      data: rawLog.data,
    });

    const { player, tokenId, tba, name } = decoded.args;
    console.log(`⚔️  Processing: "${name}" (Token #${tokenId})`);

    try {
      await Character.create({
        tokenId: Number(tokenId),
        name,
        playerAddress: player.toLowerCase(),
        tbaAddress: tba.toLowerCase(),
        roles: ['CITIZEN_ROLE'],
      });
      console.log(`  ✅ Saved to MongoDB!`);
    } catch (err) {
      if (err.code === 11000) {
        console.log(`  ⚠️  Already in DB, skipping.`);
      } else {
        console.error(`  ❌ Error:`, err.message);
      }
    }
  }

  console.log('\n✅ Sync complete!');
  await mongoose.disconnect();
  process.exit(0);
};

sync().catch(err => {
  console.error('❌ Fatal sync error:', err.message);
  process.exit(1);
});
