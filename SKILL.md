---
name: discord-gate
description: Discord server access control via $1 USDC payment on Base chain. Generates unique payment amounts per user (EIP-681 QR codes), watches blockchain for payments, auto-grants Member role. Use when building paid Discord communities, token-gated servers, or on-chain verification systems.
---

# Discord Payment Gate

Decentralized Discord server access: pay $1 USDC on Base → get Member role automatically.

## How It Works

```
User joins → Bot assigns unique amount ($1.00XXX) → User pays via QR → Bot detects on-chain → Role granted
```

**Key insight:** Instead of requiring users to copy-paste transaction hashes, encode their Discord ID in the payment amount's last 3 digits.

## Quick Setup

### 1. Discord Server Config
```
Roles:
  - Bot role (above Member)
  - Member role (grants channel access)

Channels:
  - #verify: @everyone can see
  - All others: Only Member role can see
```

### 2. Environment
```bash
GATE_WALLET=0x...      # Your receiving wallet
DISCORD_BOT_TOKEN=...  # Bot with Manage Roles permission
BASESCAN_API_KEY=...   # Optional, for tx lookup
```

### 3. Run
```bash
npm install ethers qrcode
node scripts/doorkeeper.js
```

## Amount Encoding

| User suffix | Payment amount | USDC units (6 decimals) |
|-------------|----------------|-------------------------|
| 124         | $1.00124       | 1000124                 |
| 936         | $1.00936       | 1000936                 |

Bot watches for exact amounts → matches to pending user → grants role.

## EIP-681 QR Format

```
ethereum:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913@8453/transfer?address=WALLET&uint256=AMOUNT
```

- `0x833589...` = USDC contract on Base
- `@8453` = Base chain ID
- `uint256` = amount in 6-decimal USDC units

## Security

1. **Anti-replay**: Store used tx hashes in `used_txids.json`
2. **Check used hashes BEFORE blockchain query** (prevents race conditions)
3. **Verify exact amount** (not just ≥ threshold)
4. **30-min expiry** on pending verifications

## Scripts

- `doorkeeper.js` — Per-user deposit addresses (more complex, sweeping required)
- `watcher.js` — Shared wallet with amount encoding (simpler, recommended)

## Key Functions

```javascript
// Generate payment for new user
const { qrBuffer, paymentUri } = await onMemberJoin(discordUserId);

// Poll for payments (run every 15-60s)
await pollPendingPayments(async (userId) => {
  await grantMemberRole(userId, botToken);
});
```

## Common Mistakes

| Mistake | Fix |
|---------|-----|
| Grant role without real payment | Always check blockchain first |
| Only respond to prompts | Run actual polling daemon |
| Skip used_txids check | Check BEFORE blockchain query |
| Bot role below Member | Move bot role higher in hierarchy |
