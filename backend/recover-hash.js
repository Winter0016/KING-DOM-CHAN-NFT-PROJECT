import { createPublicClient, http, parseAbiItem, keccak256, toHex } from 'viem';
import { arbitrumSepolia } from 'viem/chains';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Proposal from './models/Proposal.js';

dotenv.config();

const client = createPublicClient({
  chain: arbitrumSepolia,
  transport: http()
});

async function run() {
  console.log("Fetching ProposalCreated logs from Arbitrum Sepolia...");
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) throw new Error("MONGODB_URI is missing in .env!");
  await mongoose.connect(mongoUri);

  const blockNumber = await client.getBlockNumber();
  const fromBlock = blockNumber - 200000n;
  console.log(`Current block: ${blockNumber}, querying logs from block: ${fromBlock}`);

  const logs = await client.getLogs({
    address: '0x7545a6b589F46ad072E3b45fB960ca5bbE99C8A7',
    event: parseAbiItem('event ProposalCreated(uint256 proposalId, address proposer, address[] targets, uint256[] values, string[] signatures, bytes[] calldatas, uint256 voteStart, uint256 voteEnd, string description)'),
    fromBlock
  });

  console.log(`Found ${logs.length} proposal logs on-chain.`);

  for (const log of logs) {
    const proposalIdStr = log.args.proposalId.toString();
    const rawDesc = log.args.description;
    const descHash = keccak256(toHex(rawDesc));

    console.log(`\n=========================================`);
    console.log(`Proposal ID: ${proposalIdStr}`);
    console.log(`Exact On-Chain Description: ${JSON.stringify(rawDesc)}`);
    console.log(`Exact Description Hash: ${descHash}`);

    const res = await Proposal.updateOne(
      { proposalId: proposalIdStr },
      { $set: { rawDescription: rawDesc } }
    );
    console.log(`MongoDB Update Result:`, res);
  }

  await mongoose.disconnect();
  console.log("\n✅ All proposals updated with exact rawDescription from blockchain!");
}
run();
