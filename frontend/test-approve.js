import { createPublicClient, http } from 'viem'
import { arbitrumSepolia } from 'viem/chains'

const publicClient = createPublicClient({
  chain: arbitrumSepolia,
  transport: http('https://arb-sepolia.g.alchemy.com/v2/JY6c6M1kAluuHkHgAOJY7')
})

const abi = [
  {
    "type": "function",
    "name": "approve",
    "inputs": [
      { "name": "spender", "type": "address" },
      { "name": "value", "type": "uint256" }
    ],
    "outputs": [
      { "name": "", "type": "bool" }
    ],
    "stateMutability": "nonpayable"
  }
];

async function main() {
  try {
    const { request } = await publicClient.simulateContract({
      address: '0x82D3a892559962322B514fB576DF5f1102138307',
      abi,
      functionName: 'approve',
      args: ['0xB0f804C37Dc18B9838E146F8e409A17fd7840437', 100000000000000000000n],
      account: '0xe1F02E0453f0c89AB3f01C1224f1E75520e7b689',
    })
    console.log("Simulation SUCCESS!", request)
  } catch (err) {
    console.error("Simulation FAILED:")
    console.error(err)
  }
}

main()
