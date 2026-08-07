import React, { createContext, useContext, useState, useEffect } from 'react';
import { formatEther } from 'viem';

const DecimalContext = createContext();

export const DecimalProvider = ({ children }) => {
  const [decimals, setDecimals] = useState(localStorage.getItem('decimal_setting') || "FULL");

  useEffect(() => {
    localStorage.setItem('decimal_setting', decimals);
  }, [decimals]);

  // Helper to globally format numbers based on the user's setting
  const formatValue = (rawValue) => {
    if (rawValue === undefined || rawValue === null) return "0";
    const ethValue = formatEther(BigInt(rawValue));
    
    if (decimals === "FULL") {
      return parseFloat(ethValue).toString();
    }
    
    // Fallback to fixed precision
    return parseFloat(ethValue).toFixed(Number(decimals));
  };

  return (
    <DecimalContext.Provider value={{ decimals, setDecimals, formatValue }}>
      {children}
    </DecimalContext.Provider>
  );
};

export const useDecimal = () => useContext(DecimalContext);
