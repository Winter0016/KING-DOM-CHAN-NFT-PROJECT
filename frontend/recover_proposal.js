import { createPublicClient, http } from 'viem';
import { arbitrumSepolia } from 'viem/chains';

const client = createPublicClient({
  chain: arbitrumSepolia,
  transport: http('https://sepolia-rollup.arbitrum.io/rpc')
});

async function recoverDescription() {
  console.log("Fetching transaction data...");
  const txHash = '0xd5425ae14b17c6af7fd3253e9f3488839e47dd0d52a37165c650191c2f253307';
  
  try {
    const tx = await client.getTransaction({ hash: txHash });
    
    // The proposal description is always the very last parameter in the propose() function calldata.
    // In ABI encoding, dynamic strings are appended at the very end of the calldata bytes.
    // We can extract it by decoding the hex!
    
    // Convert hex to text, replacing null bytes with empty strings
    let rawText = '';
    for (let i = 2; i < tx.input.length; i += 2) {
      const charCode = parseInt(tx.input.substr(i, 2), 16);
      if (charCode > 31 && charCode < 127 || charCode === 10) { // Printable characters and newlines
        rawText += String.fromCharCode(charCode);
      }
    }
    
    // The description usually starts with # or the proposal title
    const descriptionStart = rawText.lastIndexOf('#');
    if (descriptionStart !== -1) {
       console.log("\n✅ FOUND EXACT DESCRIPTION (Including hidden spaces/newlines):");
       console.log("--------------------------------------------------");
       console.log(rawText.substring(descriptionStart));
       console.log("--------------------------------------------------");
    } else {
       console.log("\nRaw Extracted Text (Check the end for your description):");
       console.log(rawText);
    }
    
  } catch (error) {
    console.error("Error fetching transaction:", error);
  }
}

recoverDescription();
