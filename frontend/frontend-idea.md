# 🛡️ KINGDOM OF CHAINS - FRONTEND DESIGN PLAN 🛡️

## 1. DESIGN AESTHETIC & VIBE
- **Theme**: Authentic 15th-Century Medieval RPG (Kingdom Come: Deliverance 2 exact vibe).
- **Aesthetic**: Warm dark wood textures, aged parchment paper, dark leather, and intricate brass/tarnished gold trim. No modern glassmorphism.
- **Typography**: "Inter" for clean readability on stats, but heavy use of elegant, historical serif fonts (like "Cinzel" or "IM Fell English") for headers and titles.
- **Colors**: 
  - **Background**: Warm dark wood (`#2c241b`) for main panels, aged parchment (`#e2d6b5`) for lists and active selections.
  - **Accents**: Tarnished gold/brass (`#c29b46`) for borders and Groschen. Muted natural colors for traits: Faded Crimson (STR), Forest Green (AGI), Steel Blue (INT), Royal Purple (REP).
- **Animations**: Subtle and grounded. UI elements open like heavy books or unrolling parchment. Hovering over items highlights them in a muted gold wash like ink on paper.

## 2. GLOBAL ARCHITECTURE (Wagmi / Viem)
- **Wallet Connection**: A sleek "Connect Wallet" button in the top right. Once connected, it turns into a mini-profile showing your Henry's face and your Groschen balance.
- **Navigation Sidebar (Left side)**:
  - 🏠 Dashboard (Your Henry & Inventory)
  - 📜 Quest Board (Tavern)
  - ⚖️ Marketplace (Merchant Guild)
  - 🏛️ Governance Hall (Bailiff Center)
  - 👑 Merchant Dashboard (Locked behind `MERCHANT_ROLE`)

## 3. PAGE BY PAGE BREAKDOWN

### A. THE DASHBOARD (`/dashboard`)
- The centerpiece of the app.
- **Top Section**: A beautiful character portrait showing your "Henry NFT".
- **Stats Panel**: A clean numerical display showing your raw ERC20 token balances for STR, AGI, INT, and REP (e.g., `Agility: 452`). No progress bars are used since these tokens have no maximum limit.
- **The Backpack (ERC-6551)**: A detailed list-view UI showing every item inside your Token Bound Account.
  - **Filter Tabs**: A row of tabs at the top of the inventory to sort items (`All | Weapons | Armor | Other`).
  - **Column Structure**: Instead of a grid, items are displayed in professional rows with the following columns:
    1. **Item/Icon**: Name and picture of the item.
    2. **Amount (`#`)**: Quantity owned.
    3. **Power (`💪`)**: Combat effectiveness (derived from STR/AGI stats).
    4. **Condition (`❤️`)**: Durability of the item.
    5. **Value (`💰`)**: Base price of the item in Groschen.
- **Action**: "Unequip / Equip" buttons that interact directly with the TBA.

### B. THE QUEST BOARD (`/quests`)
- **Vibe**: A wooden tavern notice board.
- **List of Quests**: Cards showing "Need 10 STR", "Reward: 50 Groschen".
- **Action**: "Join Quest" (if stats meet requirements).
- **Create Quest**: A modal for rich players to escrow their Groschen and write a custom task for the community.

### C. THE MARKETPLACE (`/market`)
- The core off-chain orderbook.
- **Grid View**: Browse all active listings (fetching from our database, NOT the blockchain).
- **Item Cards**: Shows the image, required stats, and asking price in Groschen.
- **"Instant Buy" Button**: Triggers `fulfillListing` to buy it immediately.
- **"Make Offer" Button**: Opens the Haggle Modal.

### D. THE HAGGLE MODAL (Interactive Barter)
- "What do you offer?"
- **Input field**: Groschen amount.
- **Inventory Picker**: Click on items in your backpack (e.g., your old rusty sword) to add them to the trade.
- **Text Input**: "Add a message to the merchant".
- **Action**: "Sign Offer" -> Triggers Wagmi `signTypedData` (EIP-712). Costs $0 gas. Sends the signature to the database.

### E. THE MERCHANT CENTER (`/merchant`)
- **Visibility**: ONLY visible if user `hasRole(MERCHANT_ROLE)`.
- **"Create Listing"**: Upload an image, set stats, set price. Signs an off-chain Listing (EIP-712) and saves to DB.
- **"Inbox"**: A list of all offers buyers have made on your items.
- **"Accept Offer"**: Shows the buyer's message, offered Groschen, and offered items. Clicking "Accept" triggers `fulfillOffer` on the blockchain (merchant pays gas, items are swapped).
- **"Reject Offer"**: Triggers `rejectOffer` to burn the buyer's REP penalty.

### F. THE GOVERNANCE HALL (`/governor`)
- **Vibe**: A serious, royal voting chamber.
- **Active Proposals**: View all DAO votes.
- **Action**: "Vote YES/NO" using your REP balance.
- **"Apply for Merchant Badge"**: A button that locks 500 Groschen bond and submits a proposal to the DAO to grant you the `MERCHANT_ROLE`.

## 4. DATABASE INTEGRATION (Firebase / Supabase)
Since we are using Vite instead of Next.js, we don't have built-in API routes. 
- We will use a free **Firebase (Firestore)** or **Supabase** database directly in the React frontend to store the EIP-712 signatures.
- When a merchant lists an item, we push `{ signature, itemDetails }` to Firebase.
- When a buyer browses the market, React fetches all active listings from Firebase.
