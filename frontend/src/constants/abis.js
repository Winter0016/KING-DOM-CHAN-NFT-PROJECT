import characterNFTJSON from "./CharacterNFT.json";
import groschenTokenJSON from "./GroschenToken.json";
import marketplaceJSON from "./Marketplace.json";
export const characterNFTABI = characterNFTJSON;
export const groschenTokenABI = groschenTokenJSON;
export const marketplaceABI = marketplaceJSON.abi || marketplaceJSON;
