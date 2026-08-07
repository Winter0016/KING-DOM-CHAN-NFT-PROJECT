import React from 'react';
import { useDecimal } from '../context/DecimalContext';

export default function DecimalSelector() {
  const { decimals, setDecimals } = useDecimal();

  return (
    <div className="fixed bottom-4 right-4 lg:bottom-6 lg:right-6 z-50 flex items-center gap-2 bg-leather/90 text-parchment px-3 py-1.5 rounded shadow-lg border border-gold/50 text-xs font-sans backdrop-blur-sm">
      <span className="text-gold/80 tracking-widest uppercase text-[10px]">Decimals:</span>
      <select
        value={decimals}
        onChange={(e) => setDecimals(e.target.value)}
        className="bg-wood text-parchment border border-leather px-1.5 py-0.5 rounded outline-none cursor-pointer focus:border-gold hover:border-gold/80 transition-colors"
      >
        <option value="FULL">Full</option>
        <option value="8">8</option>
        <option value="4">4</option>
        <option value="2">2</option>
      </select>
    </div>
  );
}
