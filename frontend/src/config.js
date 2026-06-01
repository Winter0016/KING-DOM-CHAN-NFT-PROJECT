import { createConfig, http } from 'wagmi'
import { sepolia, arbitrumSepolia } from 'wagmi/chains'
import { injected, metaMask } from 'wagmi/connectors'

export const config = createConfig({
    chains: [sepolia, arbitrumSepolia],
    connectors: [injected(), metaMask()],
    transports: {
        [sepolia.id]: http(),
        [arbitrumSepolia.id]: http(),
    },
})
