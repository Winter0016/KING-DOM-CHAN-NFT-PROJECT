import { createPublicClient, http } from 'viem'
import { arbitrumSepolia } from 'viem/chains'

const publicClient = createPublicClient({
  chain: arbitrumSepolia,
  transport: http('https://arb-sepolia.g.alchemy.com/v2/JY6c6M1kAluuHkHgAOJY7')
})

const abi = [
  {
    "type": "function",
    "name": "fulfillListingWithVoucher",
    "inputs": [
      {
        "components": [
          { "name": "seller", "type": "address" },
          { "name": "sellerTokenId", "type": "uint256" },
          { "name": "tokenURI", "type": "string" },
          { "name": "price", "type": "uint256" },
          { "name": "amount", "type": "uint256" },
          { "name": "haggleRepBonus", "type": "uint256" },
          { "name": "haggleRepPenalty", "type": "uint256" },
          { "name": "nonce", "type": "uint256" },
          { "name": "deadline", "type": "uint256" }
        ],
        "name": "listing",
        "type": "tuple"
      },
      { "name": "merchantSignature", "type": "bytes" },
      {
        "components": [
          { "name": "buyer", "type": "address" },
          { "name": "listingHash", "type": "bytes32" },
          { "name": "quantity", "type": "uint256" },
          { "name": "minReputation", "type": "uint256" },
          { "name": "nonce", "type": "uint256" },
          { "name": "deadline", "type": "uint256" }
        ],
        "name": "voucher",
        "type": "tuple"
      },
      { "name": "operatorSignature", "type": "bytes" },
      { "name": "buyerTokenId", "type": "uint256" }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  }
];

const listing = {
  seller: "0xe1F02E0453f0c89AB3f01C1224f1E75520e7b689",
  sellerTokenId: 2n,
  tokenURI: "https://moccasin-major-pig-829.mypinata.cloud/ipfs/bafkreicgvzowga6ieksaihdzeqneveqgoqwjhu3q6cdbad4qiit4gj7nuy",
  price: 100000000000000000000n,
  amount: 8n,
  haggleRepBonus: 0n,
  haggleRepPenalty: 0n,
  nonce: 1780411146176n,
  deadline: 115792089237316195423570985008687907853269984665640564039457584007913129639935n
};

const merchantSignature = "0x3cb2bd606920d6760f17e1f043b95e6de7721042ca4e3db6ff20a3f7c2b5884f61ad4e01ec1625777c24aeda7a7ee9adab3143b97eb4315087fa07d90dcc34b31b";

const voucher = {
  buyer: "0xc7B72F78D99D5e67C16f83AC87E3A6CB0Fe2a721",
  listingHash: "0x741c2fa2915a4b2664b05cd016fc506adfad363a1ffc815e843af58b2ab0946e",
  quantity: 1n,
  minReputation: 0n,
  nonce: 631764193n,
  deadline: 1781101125n
};

const operatorSignature = "0xc07d34f614ada6c560c1d39e915947780006323a67232143c4e7556365666403461e4690ff0b93b0167a640e84346ac4003904216e1268953453daaffafee7141c";

async function main() {
  try {
    const { request } = await publicClient.simulateContract({
      address: '0xB0f804C37Dc18B9838E146F8e409A17fd7840437',
      abi,
      functionName: 'fulfillListingWithVoucher',
      args: [listing, merchantSignature, voucher, operatorSignature, 1n],
      account: '0xe1F02E0453f0c89AB3f01C1224f1E75520e7b689',
    });
    console.log("Simulation SUCCESS!", request);
    console.log("Estimated Gas:", request.gas);
  } catch (err) {
    console.error("Simulation FAILED:");
    console.dir(err, { depth: null });
  }
}

main();
