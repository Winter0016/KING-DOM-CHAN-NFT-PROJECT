import { createPublicClient, http, parseAbiItem } from "viem";
import { arbitrumSepolia } from "viem/chains";

const client = createPublicClient({
  chain: arbitrumSepolia,
  transport: http("https://sepolia-rollup.arbitrum.io/rpc")
});

async function main() {
  const logs = await client.getLogs({
    address: '0x0E1942515B03DeaA8af6D8Fa791F9f70B993E4eB',
    event: parseAbiItem('event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender)'),
    fromBlock: 277482600n,
    toBlock: 'latest'
  });
  console.log("Logs found:", logs.length);
  if (logs.length > 0) {
    console.log("Log 0 args:", logs[0].args);
  }
}
main();
