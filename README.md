# 👑 Kingdom of Chains: Advanced ERC-6551 NFT Project

Welcome to the **Kingdom of Chains**, an advanced Web3 ecosystem inspired by the immersive, community-driven world of **Kingdom Come: Deliverance 2**. This project moves beyond static JPEGs by implementing a living, breathing digital economy powered by **ERC-6551 Token Bound Accounts (TBAs)**, on-chain governance, and a player-driven marketplace.

> 🔒 **Note:** The source code for this project is currently held in a private repository to protect proprietary logic during development. This repository serves as a public architectural showcase.

---

## 🎥 Video Demonstration
Check out the full functional walkthrough and deep-dive into the smart contracts here:
[![Kingdom of Chains Demo](https://img.youtube.com/vi/X9npNCH4pjc/0.jpg)](https://www.youtube.com/watch?v=X9npNCH4pjc)

---

## 🌟 The Vision & Features

### 🛡️ A Player-Driven Medieval Economy
Inspired by the trading mechanics of Kingdom Come: Deliverance 2, players in Kingdom of Chains can buy, sell, and trade NFT items directly with one another. Whether you are a wandering Citizen or a wealthy Merchant, the economy is entirely dictated by the players. 

### 🎒 True Digital Backpacks (ERC-6551 TBAs)
When a player enters the Kingdom, their core Character NFT creates its very own smart contract wallet—a **Token Bound Account (TBA)**. Instead of items scattering across your main crypto wallet, **this TBA acts as your character's inventory**. Every sword, shield, or potion NFT you buy from other players is stored directly inside your character. If you trade the character, the entire inventory goes with them!

### 🏛️ The Kingdom Governor (Community Voting)
Just like the local communities and reputation systems in Kingdom Come: Deliverance 2, this project features a **Governor Contract**. Players who earn Reputation Tokens can participate in the Kingdom's community council. Players vote on proposals to make the Kingdom of Chains system better, grant special roles (like Merchant or Admin) to trusted players, and dictate the future of the realm.

### 💼 The On-Chain Job Market
A dynamic, fully decentralized employment system where any player can act as a Hirer to publish jobs on the blockchain, and any player can apply to work those jobs. Characters earn a steady Groschen salary and improve their RPG stats (like strength, agility, and intelligence) over time, complete with automated escrow funding and worker protection mechanics.


### 🧮 Smart Decimal Formatting
The entire application implements a dynamic numerical formatting component. Users can choose exactly how they want to display floating-point numbers across the site by selecting their preferred decimal precision (e.g., 2, 4, or 8 decimals, or full precision). To maintain a clean and readable interface, if a number evaluates to a perfectly whole integer, any trailing decimal zeros are automatically hidden.

---

## 📸 Project Showcase

### Create Character
**Character Minting:**
![Create Character](./screenshot/Create%20Character/create-page-1.png)
*Mint your unique character NFT to begin your journey. Upon minting, an ERC-6551 Token Bound Account is automatically deployed for your character.*

### The Dashboard & Inventory
**Dynamic Stats & Backpack:**
![Dashboard Screenshot](./screenshot/Dashboard/dashboard-page-1.png)
*Manage your entire roster of minted characters, monitor their dynamic RPG stats and active roles, and access each character's unique Token Bound Account (TBA)—a secure on-chain inventory holding their purchased items and Groschen wealth.*

### The Shop (Merchant Store)
**1. Shop Inventory:**
![Shop Inventory](./screenshot/Shop/shop-page-1.png)
*The central dashboard where Merchants track all active listings and current stock levels.*

**2. Custom Item Stats:**
![Custom Stats](./screenshot/Shop/shop-page-2.png)
*Merchants have complete freedom to append entirely custom stats (both strings and floats) to their items, infinitely expanding beyond the default system attributes.*

**3. Buyer Role Restrictions:**
![Role Restrictions](./screenshot/Shop/shop-page-3.png)
*Sellers can specifically gate their listings, restricting purchases exclusively to buyers who hold certain required roles within the Kingdom.*

**4. Merchant Access Control:**
![Role Restriction](./screenshot/Shop/shop-page-4.png)
*Strict Role-Based Access Control explicitly blocks players without the Merchant Role from utilizing seller tools.*

**5. Manage Offers & Reputation System:**
![Manage Offers & Reputation](./screenshot/Shop/shop-page-5.png)
*Review incoming. Haggle Offers from buyers. Merchants have full control to accept or decline offers—directly affecting the buyer's on-chain Reputation based on the specific Haggle Bonus or Penalty set during the item's listing.*

### The Marketplace
**1. Market Browsing:**
![Marketplace Browsing](./screenshot/Market/market-page-1.png)
*The town square where players browse all available merchant listings, automatically filtered by active deadlines and stock.*

**2. Item Details & Actions:**
![Item Details](./screenshot/Market/market-page-2.png)
*Players can view critical attributes like expiration deadlines, role requirements, buyer limits, current stock, and Haggle bonuses/penalties. From here, players can either purchase the item outright or initiate a Haggle trade.*

**3. Purchase Order UI:**
![Purchase Order](./screenshot/Market/market-page-3.png)
*The seamless purchase overlay where users can specify the quantity they want to buy. A single click validates limits on the backend and triggers the on-chain purchase via MetaMask.*

**4. Propose Haggle Offer:**
![Propose Offer](./screenshot/Market/market-page-4.png)
*Players can negotiate custom trades by offering a specific amount of Groschen along with exact NFT Token IDs from their inventory. The system strictly validates that the buyer actually owns the offered NFTs and has the required Groschen before allowing the offer.*

**5. Buyer Offers Tracking:**
![Offers Tracking](./screenshot/Market/market-page-5.png)
*Buyers can monitor the status (Pending, Accepted, or Declined) of all their sent offers. Offers default to a 7-day expiration (or automatically match the item's deadline if it's shorter), and expired offers are automatically garbage-collected from the database.*

### 🏛️ The Town Hall (Governance)

The Governor interface acts as the community council where players use their Reputation tokens to vote on system proposals, parameter changes, and role assignments.

**1. Governance Parameters:**
![Parameters](./screenshot/Governor/governor1.png)
*Displays the current DAO configuration, clearly showing the community the rules for proposing: who is eligible to propose, the delay before voting starts, and the mandatory timelock period before execution.*

**2. Voter Details & Snapshot Status:**
![Voter Details](./screenshot/Governor/governor2.png)
*Players can track their Reputation tokens (which represent voting power) and their delegation status. It critically shows the exact snapshot timestamp of when they delegated, allowing users to verify if their votes are valid for specific active proposals.*

**3. Vote Delegation:**
![Delegation](./screenshot/Governor/governor3.png)
*A dedicated interface for users to activate their voting power by delegating to themselves, or to entrust their votes to another respected community member.*

**4. Create Proposal:**
![Create Proposal](./screenshot/Governor/governor4.png)
![Create Proposal Options](./screenshot/Governor/governor4_2.png)
*A flexible proposal creation hub. Users can choose to grant administrative roles to players, adjust the Governor's core parameters, or even submit custom smart contract functions.*

**5. Time-Based Voting Parameters:**
![Voting Parameters](./screenshot/Governor/governor5.png)
![Voting Parameters Config](./screenshot/Governor/governor5_2.png)
*Users can propose changes to the voting durations. The system has been upgraded to track time based on seconds rather than block numbers, ensuring a much smoother and more predictable user experience.*

**6. Custom Smart Contract Spells:**
![Custom Spells](./screenshot/Governor/governor6.png)
*Advanced users can cast "custom spells" by proposing arbitrary smart contract calls to be executed by the DAO upon a successful vote.*

**7. The Assembly Ledger:**
![Assembly Ledger](./screenshot/Governor/governor7.png)
*A comprehensive timeline and tally board for all proposals. It tracks the voting period deadlines and clearly displays the lifecycle status of every proposal (Active, Succeeded, Queued, Defeated, or Executed).*

**8. Proposal Details:**
![Proposal Details](./screenshot/Governor/governor8.png)
*Provides an in-depth view of a specific proposal, including the start and end times and the original proposer's address (currently limited to standard EOA wallets rather than Token Bound Accounts).*

**9. Active Voting Interface:**
![Voting](./screenshot/Governor/governor9.png)
*Any standard wallet (EOA) can cast their vote (For, Against, or Abstain) on an active proposal, provided they held delegated Reputation tokens prior to the proposal's snapshot. A Token Bound Account is not required to participate in voting.*

**10. Queuing Successful Proposals:**
![Queue Proposal](./screenshot/Governor/governor10.png)
*When a proposal's voting period concludes with a favorable tally, its status upgrades to "Succeeded". At this stage, any user can interact with the interface to officially queue the proposal into the Timelock controller.*

**11. Timelock Delay & Final Execution:**
![Execute Proposal](./screenshot/Governor/governor11.png)
*Once queued, the proposal enters a mandatory waiting period for security. During this time, the status is "Queued". After the delay elapses, anyone can finalize the process by clicking Execute, changing the status to "Executed" and applying the changes on-chain.*

### 💼 The Job Board

The Kingdom's dynamic employment system. Any player can become a Hirer by posting jobs, and any player can earn income by applying and working those jobs.

**1. The Hirer Console:**
![Hirer Console](./screenshot/Job/Job1.png)
*The central command center for employers. Any user has the ability to act as a Hirer and create custom job postings, which are all tracked and managed from this single tab.*

**2. Job Creation Interface:**
![Create Job](./screenshot/Job/Job2.png)
*A comprehensive form where Hirers configure their job postings, specifying all essential fields such as job requirements, titles, and payment rates.*

**3. Draft Jobs Management:**
![Draft Jobs](./screenshot/Job/Job3.png)
*When a job is first created, it enters a local "Draft" status and is not yet published on the blockchain. Hirers can review their drafts and then choose to either fully fund and publish the job to the smart contract, or delete the draft.*

**4. Active Jobs & Employee Management:**
![Active Jobs](./screenshot/Job/Job4.png)
*Once published and funded, jobs become "Active" on the blockchain. Hirers use this view to track all active employees currently working the job, with full control to either settle their accrued pay or fire them.*

**5. Active Job Management & Applications:**
![Applications List](./screenshot/Job/Job5.png)
![Application Details](./screenshot/Job/Job8.png)
*Once a job is active, Hirers have full administrative control. They can deposit additional escrow funds to ensure payroll, or completely close the job listing (which requires settling and removing all active employees first). Additionally, this interface allows Hirers to review all incoming applications from candidates, with complete discretion to hire or reject them. **(Planned Feature: An update is currently under consideration to allow Hirers to dynamically toggle a job's status between "Active" and "Offline" for greater hiring flexibility).***

**6. The Job Market:**
![Job Market](./screenshot/Job/Job6.png)
*The public employment board where users can browse all active jobs currently hiring. It displays critical listing details including the Hirer's address, Job ID, income rate, and specific job requirements.*

**7. Job Details & Application Submission:**
![Job Details](./screenshot/Job/Job7.png)
*Clicking on a listing in the market opens the detailed view of the job. This is where interested players can submit their official application to the Hirer.*

**8. Tracking Applications:**
![My Applications](./screenshot/Job/Job9.png)
*The "My Applications" tab allows users to track the lifecycle of every job they have applied for, monitoring whether their application is currently Pending, Accepted, or Rejected.*

**9. Active Ledger & Income Claiming:**
![Active Ledger](./screenshot/Job/Job10.png)
*A real-time ledger on the right column tracking all active jobs the user is currently employed in. It displays accumulating income, allowing users to claim pay from individual jobs, or conveniently use "Claim All" to cash out all pending income simultaneously.*

---

## 🏗️ Technical Architecture & Stack

This project was built using a modern, production-grade Web3 tech stack, blending on-chain security with off-chain efficiency.

### 📜 Smart Contracts (On-Chain)
* **Framework:** Foundry (for testing, scripting, and deployment)
* **Language:** Solidity (^0.8.20)
* **Core Standards:** 
  * ERC-721 (Characters & Equipment NFTs)
  * ERC-20 (Groschen Currency & Reputation Tokens)
  * ERC-6551 (Token Bound Accounts / Digital Backpacks)
* **Governance:** OpenZeppelin Governor & Timelock Controller
* **Networks:** Deployed on Arbitrum Sepolia (L2)

### 💻 Frontend (Client Application)
* **Framework:** React (Vite)
* **Web3 Integration:** Wagmi, Viem, and MetaMask for wallet connections and transactions
* **Data Fetching:** Alchemy SDK for reliable RPC node connections
* **Styling:** Custom medieval/fantasy UI theme with dynamic CSS components
* **Smart Decimal Formatting:** A global Context API to format floating-point numbers dynamically across the app.

### ⚙️ Backend (API & Indexer)
* **Environment:** Node.js & Express
* **Database:** MongoDB (Mongoose) for caching off-chain data (Active Offers, Job Drafts, Character Stats)
* **Functionality:**
  * **Real-Time Indexing:** Listens to on-chain events and syncs them with the Web2 database.
  * **Off-Chain Signatures:** Implements cryptographic voucher signing (EIP-712) for merchant item creation, allowing buyers to verify purchases on-chain.
  * **Role Verification:** Secures API endpoints by querying the blockchain to verify a user's on-chain roles before allowing them to perform actions like creating jobs or shop listings.

### 🗄️ Decentralized Storage
* **IPFS & Pinata:** All NFT metadata (JSON files) and images are permanently pinned to IPFS via the Pinata API, ensuring true decentralized ownership.

---
*Created by Chau Quang Phuc*
