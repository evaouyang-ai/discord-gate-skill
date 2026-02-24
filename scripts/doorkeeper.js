/**
 * Discord Gate Doorkeeper v2
 * Unique deposit address per user — no tx hash copy-paste needed.
 *
 * Flow:
 * 1. New member joins → generate unique deposit wallet for their Discord ID
 * 2. DM them a payment QR code (EIP-681 to their unique address)
 * 3. Poll Base chain every 15s for up to 30 min
 * 4. USDC detected → grant Member role automatically
 */

const { ethers } = require('ethers');
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');

// Config
const GUILD_ID = '1471434739939278861';
const MEMBER_ROLE_ID = '1475233189407490160';
const VERIFY_CHANNEL_ID = '1475346350596947979';
const GATE_WALLET = '0xF36fAc81B6d50D2325103598b5bb890c18e216FC'; // Andrew's main wallet
const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const REQUIRED_USDC = 1000000n; // $1 USDC (6 decimals) — change to 10000n for $0.01 test
const POLL_INTERVAL_MS = 15000; // 15 seconds
const TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

const DB_PATH = path.join(__dirname, 'doorkeeper_db.json');
const provider = new ethers.JsonRpcProvider('https://mainnet.base.org');

// Load/save DB
function loadDB() {
  if (!fs.existsSync(DB_PATH)) return { pending: {}, verified: {}, usedTxHashes: [] };
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function saveDB(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

/**
 * Called when a new member joins.
 * Generates a unique deposit wallet and returns QR code buffer + payment URI.
 */
async function onMemberJoin(discordUserId) {
  const db = loadDB();

  // Generate unique wallet for this Discord user
  const depositWallet = ethers.Wallet.createRandom();
  
  db.pending[depositWallet.address] = {
    discordUserId,
    depositAddress: depositWallet.address,
    privateKey: depositWallet.privateKey, // needed to sweep funds later
    joinedAt: Date.now(),
    expiresAt: Date.now() + TIMEOUT_MS
  };
  saveDB(db);

  // Generate EIP-681 payment URI
  const paymentUri = `ethereum:${USDC_BASE}@8453/transfer?address=${depositWallet.address}&uint256=${REQUIRED_USDC}`;

  // Generate QR code
  const qrBuffer = await QRCode.toBuffer(paymentUri, {
    width: 400, margin: 2,
    color: { dark: '#1a1a2e', light: '#ffffff' }
  });

  return {
    depositAddress: depositWallet.address,
    paymentUri,
    qrBuffer,
    message: [
      '🛡️ **Welcome! To unlock this server, send $1 USDC on Base:**',
      '',
      `Send to: \`${depositWallet.address}\``,
      'Network: Base (Layer 2)',
      'Amount: 1 USDC',
      '',
      '📱 Or scan the QR code above with your wallet app.',
      '',
      '_Your payment will be detected automatically — no need to copy any hash._',
      `_This link expires in 30 minutes._`
    ].join('\n')
  };
}

/**
 * Poll all pending deposit addresses for USDC payments.
 * Call this on a timer.
 */
async function pollPendingPayments(grantRoleCallback) {
  const db = loadDB();
  const usdcAbi = ['function balanceOf(address) view returns (uint256)'];
  const usdc = new ethers.Contract(USDC_BASE, usdcAbi, provider);
  const now = Date.now();

  for (const [address, data] of Object.entries(db.pending)) {
    // Check timeout
    if (now > data.expiresAt) {
      console.log(`[Gate] Expired: ${address} (Discord: ${data.discordUserId})`);
      delete db.pending[address];
      continue;
    }

    try {
      const balance = await usdc.balanceOf(address);
      if (balance >= REQUIRED_USDC) {
        console.log(`[Gate] Payment detected! ${address} → Discord: ${data.discordUserId}`);
        
        // Grant Member role
        await grantRoleCallback(data.discordUserId);
        
        // Move to verified
        db.verified[data.discordUserId] = {
          depositAddress: address,
          paidAt: now,
          amount: balance.toString()
        };
        delete db.pending[address];
        
        // TODO: sweep USDC from deposit address to main wallet
        // const depositWallet = new ethers.Wallet(data.privateKey, provider);
        // ... sweep logic
      }
    } catch (e) {
      console.error(`[Gate] Error checking ${address}:`, e.message);
    }
  }

  saveDB(db);
}

/**
 * Grant Member role via Discord API.
 */
async function grantMemberRole(discordUserId, botToken) {
  const url = `https://discord.com/api/v10/guilds/${GUILD_ID}/members/${discordUserId}/roles/${MEMBER_ROLE_ID}`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: { Authorization: `Bot ${botToken}` }
  });
  if (res.ok) {
    console.log(`[Gate] ✅ Role granted to ${discordUserId}`);
  } else {
    console.error(`[Gate] ❌ Role grant failed:`, await res.text());
  }
  return res.ok;
}

module.exports = { onMemberJoin, pollPendingPayments, grantMemberRole };
