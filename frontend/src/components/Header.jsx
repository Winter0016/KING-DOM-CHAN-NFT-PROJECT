import React, { useState } from 'react'
import { useAccount, useConnect, useDisconnect, useSwitchChain } from 'wagmi'
import { Link, useLocation, useNavigate } from 'react-router-dom'

export default function Header() {
  const { address, isConnected, chainId } = useAccount()
  const { connect, connectors } = useConnect()
  const { disconnect } = useDisconnect()
  const { chains, switchChain } = useSwitchChain()

  const location = useLocation()
  const navigate = useNavigate()
  const currentPath = location.pathname

  const [isOpen, setIsOpen] = useState(false)

  // Use the injected connector (usually MetaMask)
  const connector = connectors[0]
  // console.log(chains)

  const getActiveLabel = () => {
    if (currentPath === "/market") return "Market";
    if (currentPath === "/shop") return "Shop";
    if (currentPath === "/jobs") return "Job Board";
    if (currentPath === "/create") return "Create Character";
    if (currentPath === "/governor") return "Governance";
    return "Dashboard";
  };

  return (
    <header className="bg-wood border-b-2 border-gold py-4 px-4 md:px-8 shadow-md">
      <div className="max-w-[1600px] mx-auto flex flex-col md:flex-row justify-between items-center gap-4 md:gap-0">

        {/* 1. Logo (Top on Mobile, Left on Desktop) */}
        <h1 className="text-gold font-serif text-2xl lg:text-3xl tracking-widest uppercase text-center shrink-0 lg:order-1">
          Kingdom of Chains
        </h1>

        {/* 2. Wallet Connection (Middle on Mobile, Right on Desktop) */}
        <div className="flex items-center lg:order-3 w-full lg:w-auto justify-center">
          {isConnected ? (
            <div className="flex sm:flex-row items-center gap-2 sm:gap-3 bg-black/30 border border-gold/30 p-2 sm:p-1 sm:pl-3 shadow-inner shrink-0 w-full sm:w-auto justify-center">
              {/* Network Switcher */}
              <select
                value={chainId || ""}
                onChange={(e) => switchChain({ chainId: Number(e.target.value) })}
                className="bg-transparent text-gold hover:text-yellow-400 font-bold text-sm outline-none cursor-pointer font-sans text-center sm:text-left max-w-30 sm:max-w-none"
              >
                {chains.map((c) => (
                  <option key={c.id} value={c.id} className="bg-wood text-parchment">
                    {c.name}
                  </option>
                ))}
              </select>

              {/* Vertical divider for desktop, Horizontal for mobile */}
              <div className="hidden sm:block w-px h-5 bg-gold/30"></div>
              <div className="sm:hidden w-full h-px bg-gold/30"></div>

              <div className="flex items-center gap-2">
                {/* Address */}
                <span className="text-sm font-sans text-parchment/90" title={address}>
                  {address?.slice(0, 6)}...{address?.slice(-4)}
                </span>

                {/* Disconnect Button */}
                <button
                  onClick={() => disconnect()}
                  className="bg-red-950/60 text-red-400 hover:bg-red-900 hover:text-white px-3 py-1 text-xs uppercase tracking-wider transition-colors border border-red-900/50"
                  title="Disconnect Wallet"
                >
                  Disconnect
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => connect({ connector })}
              className="bg-leather text-parchment hover:bg-gold hover:text-wood px-4 py-2 border border-gold transition-colors text-sm font-bold uppercase tracking-wider"
            >
              Connect Wallet
            </button>
          )}
        </div>

        {/* 3. Mobile Navigation Dropdown (Only visible on Mobile/Tablet) */}
        <div className="w-full xl:hidden mt-3 border-t border-gold/20 pt-3 relative">
          <button
            onClick={() => setIsOpen(!isOpen)}
            className="w-full bg-wood text-gold hover:text-yellow-400 py-2 px-3 border border-gold font-serif text-sm focus:outline-none flex justify-between items-center cursor-pointer"
          >
            <span className="mx-auto pl-4">{getActiveLabel()}</span>
            <span className="text-xs transition-transform duration-200 pr-1" style={{ transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
          </button>

          {isOpen && (
            <div className="absolute left-0 right-0 mt-1 bg-wood border-2 border-gold shadow-2xl z-50 flex flex-col font-serif text-sm">
              <button
                onClick={() => { navigate("/dashboard"); setIsOpen(false); }}
                className={`py-2.5 px-4 text-center border-b border-gold/10 hover:bg-gold/10 hover:text-gold transition-colors ${currentPath === "/dashboard" || currentPath === "/" ? "text-gold font-bold bg-black/20" : "text-parchment"}`}
              >
                Dashboard
              </button>
              <button
                onClick={() => { navigate("/market"); setIsOpen(false); }}
                className={`py-2.5 px-4 text-center border-b border-gold/10 hover:bg-gold/10 hover:text-gold transition-colors ${currentPath === "/market" ? "text-gold font-bold bg-black/20" : "text-parchment"}`}
              >
                Market
              </button>
              <button
                onClick={() => { navigate("/shop"); setIsOpen(false); }}
                className={`py-2.5 px-4 text-center border-b border-gold/10 hover:bg-gold/10 hover:text-gold transition-colors ${currentPath === "/shop" ? "text-gold font-bold bg-black/20" : "text-parchment"}`}
              >
                Shop
              </button>
              <button
                onClick={() => { navigate("/jobs"); setIsOpen(false); }}
                className={`py-2.5 px-4 text-center border-b border-gold/10 hover:bg-gold/10 hover:text-gold transition-colors ${currentPath === "/jobs" ? "text-gold font-bold bg-black/20" : "text-parchment"}`}
              >
                Job Board
              </button>
              <button
                onClick={() => { navigate("/governor"); setIsOpen(false); }}
                className={`py-2.5 px-4 text-center border-b border-gold/10 hover:bg-gold/10 hover:text-gold transition-colors ${currentPath === "/governor" ? "text-gold font-bold bg-black/20" : "text-parchment"}`}
              >
                Governance
              </button>
              {isConnected && (
                <button
                  onClick={() => { navigate("/create"); setIsOpen(false); }}
                  className={`py-2.5 px-4 text-center hover:bg-gold/10 hover:text-gold transition-colors ${currentPath === "/create" ? "text-gold font-bold bg-black/20" : "text-parchment"}`}
                >
                  Create Character
                </button>
              )}
            </div>
          )}
        </div>

        {/* 4. Desktop Navigation Links (Hidden on Mobile/Tablet) */}
        <nav className="hidden xl:flex space-x-3 lg:space-x-5 text-parchment font-serif text-sm xl:text-base items-center lg:order-2 w-auto justify-center flex-wrap">
          <Link to="/dashboard" className={`${currentPath === "/dashboard" || currentPath === "/" ? "text-gold font-bold" : "hover:text-gold"} transition-colors pb-1 whitespace-nowrap`}>Dashboard</Link>
          <Link to="/market" className={`${currentPath === "/market" ? "text-gold font-bold" : "hover:text-gold"} transition-colors pb-1 whitespace-nowrap`}>Market</Link>
          <Link to="/shop" className={`${currentPath === "/shop" ? "text-gold font-bold" : "hover:text-gold"} transition-colors pb-1 whitespace-nowrap`}>Shop</Link>
          <Link to="/jobs" className={`${currentPath === "/jobs" ? "text-gold font-bold" : "hover:text-gold"} transition-colors pb-1 whitespace-nowrap`}>Job Board</Link>
          <Link to="/governor" className={`${currentPath === "/governor" ? "text-gold font-bold" : "hover:text-gold"} transition-colors pb-1 whitespace-nowrap`}>Governance</Link>
          {isConnected && (
            <Link to="/create" className={`${currentPath === "/create" ? "text-gold font-bold" : "hover:text-gold"} transition-colors pb-1 whitespace-nowrap`}>Create Character</Link>
          )}
        </nav>

      </div>
    </header>
  );
}
