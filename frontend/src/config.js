import { createConfig, http, fallback } from 'wagmi'
import { sepolia, arbitrumSepolia } from 'wagmi/chains'
import { injected, metaMask } from 'wagmi/connectors'

export const config = createConfig({
    chains: [sepolia, arbitrumSepolia],
    connectors: [injected(), metaMask()],
    transports: {
        [sepolia.id]: http('https://eth-sepolia.g.alchemy.com/v2/AQ43_Vph6xD7weBaKC5LR'),
        [arbitrumSepolia.id]: fallback([
            http('https://arb-sepolia.g.alchemy.com/v2/AQ43_Vph6xD7weBaKC5LR'),
            http('https://sepolia-rollup.arbitrum.io/rpc')
        ]),
    },
})
