# discord-gate

OpenClaw skill for Discord server access control via USDC payment on Base chain.

## Features
- Unique payment amounts per user (no tx hash copy-paste)
- EIP-681 QR codes for mobile wallets
- Auto role grant on payment detection
- Anti-replay protection

## Install

```bash
cd scripts
npm install
```

## Configure

Edit the constants in `watcher.js`:
- `GATE_WALLET` — Your receiving address
- `GUILD_ID` — Discord server ID
- `MEMBER_ROLE_ID` — Role to grant on payment

## Usage

```javascript
const { onMemberJoin, pollLoop } = require('./watcher');

// When user joins
const message = await onMemberJoin(discordUserId, username);
// Send message + QR to user

// Run poll loop every 15-60 seconds
setInterval(() => pollLoop(basescanApiKey, botToken), 15000);
```

## License
MIT
