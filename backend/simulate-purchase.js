import { createPublicClient, http, getAddress, encodeFunctionData, keccak256, stringToBytes, encodeAbiParameters } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import mongoose from 'mongoose';
import { arbitrumSepolia } from 'viem/chains';
import dotenv from 'dotenv';
import Shop from './models/Shop.js';
import Character from './models/Character.js';

dotenv.config();

const MARKETPLACE_ABI = [
  {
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
    "name": "fulfillListingWithVoucher",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
];

const TBA_ABI = [
  {
    "inputs": [
      { "name": "to", "type": "address" },
      { "name": "value", "type": "uint256" },
      { "name": "data", "type": "bytes" }
    ],
    "name": "executeCall",
    "outputs": [{ "name": "result", "type": "bytes" }],
    "stateMutability": "payable",
    "type": "function"
  }
];

async function run() {
  try {
    const publicClient = createPublicClient({
      chain: arbitrumSepolia,
      transport: http(process.env.ARB_SEPOLIA_RPC_URL)
    });

    console.log("Fetching latest listing from MongoDB...");
    await mongoose.connect(process.env.MONGODB_URI);
    const shop = await Shop.findOne({ merchantTbaAddress: "0x399d2dac34b5f0028637c71c0a66fdebe822dbf6" });
    if (!shop || shop.inventory.length === 0) {
      console.log("No items found in database for Viper Lorento's shop.");
      await mongoose.disconnect();
      return;
    }

    const item = shop.inventory[shop.inventory.length - 1];
    console.log(`Found item: ${item.name}`);
    console.log(`Signature: ${item.signature}`);

    // Call checkout logic directly to sign a new voucher
    console.log("Calling checkout logic locally...");
    const buyerTbaAddress = "0xc7b72f78d99d5e67c16f83ac87e3a6cb0fe2a721";
    const quantity = 1;
    const chainId = 421614;

    // Standard checkout logic replicate
    let requiredMinReputation = "0";
    if (item.stats && item.stats["Min. Repu"]) {
      requiredMinReputation = item.stats["Min. Repu"].toString();
    }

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

    let OPERATOR_PRIVATE_KEY = process.env.OPERATOR_PRIVATE_KEY;
    if (!OPERATOR_PRIVATE_KEY.startsWith('0x')) OPERATOR_PRIVATE_KEY = `0x${OPERATOR_PRIVATE_KEY}`;
    const operatorAccount = privateKeyToAccount(OPERATOR_PRIVATE_KEY);

    const listing = {
      seller: getAddress(item.seller),
      sellerTokenId: item.sellerTokenId,
      tokenURI: item.tokenURI,
      price: item.price,
      amount: item.originalAmount !== undefined ? item.originalAmount : item.amount,
      haggleRepBonus: item.haggleRepBonus,
      haggleRepPenalty: item.haggleRepPenalty,
      nonce: item.nonce,
      deadline: item.deadline
    };
    const listingHash = getListingHash(listing);

    const nonce = Math.floor(Math.random() * 1000000000);
    const deadline = Math.floor(Date.now() / 1000) + 600;

    const voucherSignature = await operatorAccount.signTypedData({
      domain: {
        name: 'KingdomMarketplace',
        version: '1',
        chainId: chainId,
        verifyingContract: getAddress("0xB0f804C37Dc18B9838E146F8e409A17fd7840437")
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
        buyer: getAddress(buyerTbaAddress),
        listingHash: listingHash,
        quantity: BigInt(quantity),
        minReputation: BigInt(requiredMinReputation),
        nonce: BigInt(nonce),
        deadline: BigInt(deadline)
      }
    });

    console.log("Simulating on Arbitrum Sepolia...");

    const contractVoucher = {
      buyer: getAddress(buyerTbaAddress),
      listingHash: listingHash,
      quantity: BigInt(quantity),
      minReputation: BigInt(requiredMinReputation),
      nonce: BigInt(nonce),
      deadline: BigInt(deadline)
    };

    const listingArg = {
      seller: getAddress(item.seller),
      sellerTokenId: BigInt(item.sellerTokenId),
      tokenURI: item.tokenURI,
      price: BigInt(item.price),
      amount: BigInt(item.originalAmount !== undefined ? item.originalAmount : item.amount),
      haggleRepBonus: BigInt(item.haggleRepBonus || 0),
      haggleRepPenalty: BigInt(item.haggleRepPenalty || 0),
      nonce: BigInt(item.nonce),
      deadline: BigInt(item.deadline)
    };

    const encodedData = encodeFunctionData({
      abi: MARKETPLACE_ABI,
      functionName: 'fulfillListingWithVoucher',
      args: [
        listingArg,
        item.signature,
        contractVoucher,
        voucherSignature,
        1n // buyerTokenId
      ]
    });

    // We simulate the call to the TBA's executeCall function
    // The EOA caller is 0xe1F02E0453f0c89AB3f01C1224f1E75520e7b689 (owner of TBA)
    const buyerEOA = "0xe1F02E0453f0c89AB3f01C1224f1E75520e7b689";

    const { result } = await publicClient.simulateContract({
      address: getAddress(buyerTbaAddress),
      abi: TBA_ABI,
      functionName: 'executeCall',
      args: [
        getAddress("0xB0f804C37Dc18B9838E146F8e409A17fd7840437"),
        0n,
        encodedData
      ],
      account: buyerEOA
    });

    console.log("Simulation result:", result);
    await mongoose.disconnect();

  } catch (error) {
    console.error("\n❌ Simulation Failed!");
    if (error.cause) {
      console.error("Cause:", error.cause);
    } else {
      console.error(error);
    }
    await mongoose.disconnect();
  }
}

run();
