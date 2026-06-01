# Kingdom of Chains
## An On-Chain RPG Protocol Inspired by Kingdom Come: Deliverance 2

---

## The Core Concept
Just like Henry in KCD2, every player starts with absolutely nothing and must
earn their way up through hard work, social interaction, and reputation.
The world is built on smart contracts but interacted with via a Wagmi frontend.
Everything a character owns — their gold, their skills, their armor, their sword —
lives permanently inside their Token Bound Account. Sell your character, and the
buyer gets your entire history.

---

## The Four Traits (Locked & Final)

### STRENGTH (ERC-20 Token)
- Determines what weapons and armor you can equip.
- Earned by completing physical quests (e.g., "Training" or "Combat" type quests).
- Example Requirement: "Knight's Longsword requires 50 STR in your TBA."

### AGILITY (ERC-20 Token)
- Also determines what weapons and light armor you can equip (fast vs heavy).
- Earned by completing speed/stealth type quests.
- Example Requirement: "Leather Armor requires 30 AGI in your TBA."

### INTELLIGENCE (ERC-20 Token)
- Increases automatically based on the TOTAL NUMBER of quests you have ever completed.
- The more quests you do (win or lose), the smarter you get.
- Unlocks intellectual rewards: crafting recipes, special shop discounts, negotiation bonuses.
- It cannot be gamed by re-doing one quest. Each unique quest contributes once.

### REPUTATION (ERC-20 Token)
- Increases when you SUCCEED at a quest (proposer selects you as winner).
- Increases when you SUCCEED at a haggle negotiation.
- DECREASES when you FAIL a haggle negotiation.
- Acts as your social standing. High reputation unlocks special items and quests.
- Example: "Royal Armor requires 100 REP. Only trusted knights can wear it."

---

## The Contracts

### 1. HenryNFT.sol (Character — ERC-721)
- Mint a character. Starts with 0 of all 4 traits.
- Automatically gets a Token Bound Account (Inventory) via ERC-6551 Registry.

### 2. GroschenToken.sol (Currency — ERC-20)
- The in-game gold. Earned from quests.
- Stored inside the character's TBA.
- Used to buy items from the Marketplace.

### 3. TraitTokens.sol (Four Skill Tokens — 4x ERC-20)
- Four separate ERC-20 tokens: StrengthToken, AgilityToken, IntelligenceToken, ReputationToken.
- All minted directly into the character's TBA by the QuestBoard or Marketplace contracts.
- IMPORTANT: ReputationToken must inherit from OpenZeppelin ERC20Votes (not plain ERC20).
  ERC20Votes adds "vote snapshotting" — it records everyone's REP balance at the moment
  a proposal is created so nobody can buy REP tokens mid-vote to swing the outcome.

### 4. EquipmentNFT.sol (Gear — ERC-721)
- NFTs representing weapons, armor, clothing, and horses.
- Can ONLY be minted by players who hold a valid Merchant Badge (see MerchantGuild).
- Minted into the Marketplace listing, NOT into the merchant's own TBA.
  (Merchants cannot equip their own items — they are sellers, not self-suppliers.)
- Has metadata for its stat requirements (e.g., requires STR >= 50).
- Transferred into the buyer's TBA upon purchase.

### 5. QuestBoard.sol (The Community Job Board — Core Contract)
The heart of the game. Players propose jobs and other players complete them.

**Creating a Quest (Any player can do this):**
- Proposer calls `createQuest()` with:
  - Reward type: Groschen amount, and/or which traits to reward (STR, AGI, INT, REP).
  - Participant limit: unlimited or capped (e.g., max 5 players).
  - Deadline: optional UNIX timestamp. If set, no new participants after this.
  - Entry Requirements: minimum STR, AGI, INT, and/or REP to join the quest.
- Proposer locks Groschen as the reward pool into the contract upon creation.

**Joining a Quest (Any qualifying player can do this):**
- Player calls `joinQuest(questId, characterId)`.
- QuestBoard checks the player's TBA for the required trait token balances.
- If they qualify, they are added to the participant list.

**Rewarding Winners (Only the Proposer can do this):**
- After the deadline (or whenever they choose), proposer calls `rewardParticipant(questId, characterId)`.
- QuestBoard mints the chosen traits (STR, AGI, INT, REP) directly into the winner's TBA.
- QuestBoard transfers the locked Groschen reward to the winner's TBA.
- The winner's IntelligenceToken is also incremented automatically (quest completed).
- The winner's ReputationToken is also incremented (quest succeeded).

**Frontend (Wagmi):**
- Shows a live list of all active quests, their rewards, requirements, and deadlines.
- Shows the participant list for each quest.
- Player can see all their trait balances from their TBA in a character dashboard.

### 6. KingdomGovernor.sol (The Bailiff Center — OpenZeppelin Governor)
The on-chain law enforcement contract. All community decisions flow through here.
This uses OpenZeppelin's industry-standard Governor contract (the same pattern used by
Compound, Uniswap, and Aave) so it is immediately recognizable by any DeFi company.

**How it works:**
- Uses ReputationToken (ERC20Votes) as the voting token.
- Any player with REP >= 100 can create a proposal (e.g., "Grant Merchant Badge to Player X").
- A 3-day voting window opens. Players vote YES/NO, weighted by their REP balance.
- If YES wins AND quorum is reached (e.g., 10% of all REP must participate), the proposal passes.
- The Governor contract then automatically executes the decision on-chain.
  Nobody needs to manually "press a button" — the Governor calls the function itself.

**Types of Proposals the DAO Can Vote On:**
- Grant Merchant Badge to an applicant.
- Revoke a Merchant Badge from a scammer (slashes their Groschen bond).
- Change game parameters (e.g., alter haggle REP penalty from -3 to -5).
- Add a new item category to the Marketplace.

**Phase 1 — Genesis (Cold Start Fix):**
- Before REP exists in the ecosystem, the deployer has a one-time admin role.
- The deployer manually whitelists 3-5 initial merchants to bootstrap the economy.
- After genesis, the deployer calls `renounceOwnership()` and the Governor takes over.


### 7. Marketplace.sol (The Fully Off-Chain Orderbook)
Inherits from OpenZeppelin `AccessControl` and `EIP712`.
Operates almost exactly like OpenSea's **Seaport Protocol**. Listings and Offers cost $0 gas to create.

**Merchant Role Management (Controlled by Governor):**
- `MERCHANT_ROLE` is a permission flag stored inside this contract using AccessControl.
- `grantMerchantRole(address player)` — callable ONLY by the Governor after a successful vote.
- `revokeMerchantRole(address player)` — callable ONLY by the Governor after a scam report vote.
- `lockBond(address player, uint256 amount)` — holds Groschen bond when a player applies.
- `slashBond(address player)` — burns the bond when the Governor revokes the badge.

**Listing an Item (0 Gas, Off-Chain):**
- Merchant signs a `Listing` EIP-712 message containing item stats, URI, asking price, and haggle rules (`haggleRepBonus`, `haggleRepPenalty`).
- The Wagmi frontend stores this signature in a standard Web2 database.
- The item does NOT exist on the blockchain yet (Lazy Minting).

**Buying an Item (Instant Buy):**
- Buyer finds the listing on the Wagmi frontend.
- Buyer calls `fulfillListing(Listing, merchantSignature, characterId)`.
- Marketplace verifies the signature, pulls Groschen from the buyer, and mints the EquipmentNFT directly into the buyer's TBA. (Buyer pays gas).

**Haggling & Bartering (0 Gas Offers):**
- Buyer signs an `Offer` EIP-712 message. The offer contains `offeredGroschen` and an array of `TradeAction` (calldata to transfer other items like swords).
- Buyer pre-approves the Marketplace contract to transfer their items/Groschen.
- The Wagmi frontend stores this offer signature in the database alongside the listing.
- Merchant reviews offers on the frontend.
- **Accepting:** Merchant calls `fulfillOffer(Listing, Offer, buyerSignature)`.
  - Marketplace verifies the buyer's signature.
  - Marketplace pulls Groschen/Swords from the buyer.
  - Marketplace lazy-mints the new armor to the buyer.
  - BOTH players receive the `haggleRepBonus`.
  - (Merchant pays gas).
- **Rejecting:** Merchant calls `rejectOffer(...)` and submits the buyer's signature.
  - Marketplace burns `haggleRepPenalty` from the buyer as a punishment for a bad offer.



---

## The Core Game Flow (Henry's Journey)

1. MINT → Player mints Henry NFT. TBA is created. All stats are 0.
2. GRIND QUESTS → Complete quests to earn Groschen, STR, AGI, REP, and INT.
3. LEVEL UP → With enough stats, unlock higher tier quests and items.
4. BUY EQUIPMENT → Go to the Marketplace (curated by the Merchant Guild). Buy Armor and Weapons at full price.
5. HAGGLE & BARTER → Make an offer. Trade old items using calldata. Build social reputation if your offers are accepted!
6. APPLY TO BE A MERCHANT → Once you have 100 REP, apply to the Merchant Guild DAO.
7. PROPOSE YOUR OWN QUEST → Once rich enough, create a quest and let others work for you.
8. SELL → List your fully-equipped Henry on OpenSea. Buyer gets EVERYTHING in the TBA.

---

## The Smart Contract Dependency Map

  [ Player's MetaMask ]
        |
        | owns
        v
  [ HenryNFT #1 ]           ← ERC-721 Character
        |
        | controls via ERC-6551
        v
  [ TBA / Inventory ]        ← TokenBoundAccount (The Backpack)
        |
        |── [ GroschenToken ]       ERC-20 — Gold
        |── [ StrengthToken ]       ERC-20 — STR Stat
        |── [ AgilityToken ]        ERC-20 — AGI Stat
        |── [ IntelligenceToken ]   ERC-20 — INT Stat (Quest count)
        |── [ ReputationToken ]     ERC-20 — REP Stat (Social standing)
        |── [ BrigandineArmor#3 ]   ERC-721 — Equipment NFT
        |── [ KnightSword#7 ]       ERC-721 — Equipment NFT

  [ QuestBoard.sol ]         ← Mints Groschen + Traits into TBAs
  [ KingdomGovernor.sol ]    ← OpenZeppelin Governor — the on-chain bailiff center
        |                      (voting powered by ReputationToken / ERC20Votes)
        | calls grantMerchantRole() / revoke  [ MerchantGuild.sol ]      ← Simple badge registry, controlled ONLY by Governor
  [ Marketplace.sol ]        ← AccessControl MERCHANT_ROLE + interactive Offer/Accept bartering
  [ ERC6551Registry.sol ]    ← The singleton factory that creates TBAs
  [ Chainlink VRF ]          ← Verifiable randomness for haggle outcomes

---

## The Frontend Stack (Wagmi)
- **Wallet Connect**: Standard wagmi/viem wallet connection for MetaMask.
- **Character Dashboard**: Henry's portrait, all 4 trait bars (STR/AGI/INT/REP), Groschen balance, full inventory grid.
- **Quest Board Page**: Live list of all active quests with filters (by reward type, requirement, deadline). Shows participant list per quest.
- **Marketplace Page**: Grid of all listed items. Each card shows stat requirements, asking price, and an "Offers" section showing what other players have bid.
- **Offer Modal**: Player enters Groschen amount, a text message, and selects items from their inventory to trade (auto-generates the `transferFrom` calldata).
- **Merchant Dashboard**: A page where merchants can review all pending offers on their items and click "Accept" or "Reject".
- **Governor Page**: Shows all active proposals (grant badge, revoke badge, change params). Players vote YES/NO with their REP tokens.
- **Apply as Merchant**: Form to submit a Governor proposal to grant yourself a Merchant Badge. Requires locking Groschen bond.
