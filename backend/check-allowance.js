import { createPublicClient, http } from 'viem';
import { arbitrumSepolia } from 'viem/chains';
import dotenv from 'dotenv';

dotenv.config();

const ERC20_ABI = [
  {
    "inputs": [
      { "name": "owner", "type": "address" },
      { "name": "spender", "type": "address" }
    ],
    "name": "allowance",
    "outputs": [{ "name": "", "type": "uint256" }],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [{ "name": "account", "type": "address" }],
    "name": "balanceOf",
    "outputs": [{ "name": "", "type": "uint256" }],
    "stateMutability": "view",
    "type": "function"
  }
];

async function run() {
  try {
    const publicClient = createPublicClient({
      chain: arbitrumSepolia,
      transport: http(process.env.ARB_SEPOLIA_RPC_URL)
    });

    const buyerTBA = "0xc7b72f78d99d5e67c16f83ac87e3a6cb0fe2a721";
    const marketplace = "0xB0f804C37Dc18B9838E146F8e409A17fd7840437";
    const groschenToken = "0x82D3a892559962322B514fB576DF5f1102138307";

    const balance = await publicClient.readContract({
      address: groschenToken,
      abi: ERC20_ABI,
      functionName: 'balanceOf',
      args: [buyerTBA]
    });

    const allowed = await publicClient.readContract({
      address: groschenToken,
      abi: ERC20_ABI,
      functionName: 'allowance',
      args: [buyerTBA, marketplace]
    });

    console.log(`\n=== Live Chain Info ===`);
    console.log(`Buyer TBA Address: ${buyerTBA}`);
    console.log(`Groschen Balance:  ${Number(balance) / 1e18} g`);
    console.log(`Allowed Spender:   ${marketplace}`);
    console.log(`Allowance:         ${Number(allowed) / 1e18} g`);
  } catch (error) {
    console.error("Error reading blockchain:", error);
  }
}

run();
