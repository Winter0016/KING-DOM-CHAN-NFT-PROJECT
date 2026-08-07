import axios from 'axios';

async function run() {
  try {
    const payload = {
      buyerTbaAddress: "0xc7b72f78d99d5e67c16f83ac87e3a6cb0fe2a721",
      signature: "0xfd51c69fe0f8891d8fb5e4c2ac9b840a31cb4fa7ae63495d72670b1a162bcb3441e41ac36fcf2a86fd595c8eeded69f975034f1804aa3e78fae1a277b334d22e1b",
      quantity: 1,
      marketplaceAddress: "0xB0f804C37Dc18B9838E146F8e409A17fd7840437",
      merchantTbaAddress: "0x399d2dac34b5f0028637c71c0a66fdebe822dbf6",
      chainId: 421614
    };

    console.log("Sending checkout request to local backend...");
    const res = await axios.post('http://localhost:5000/api/shop/checkout', payload);
    console.log("\n=== CHECKOUT RESPONSE ===");
    console.log(JSON.stringify(res.data, null, 2));
  } catch (error) {
    console.error("Error generating checkout voucher:", error.response ? error.response.data : error.message);
  }
}

run();
