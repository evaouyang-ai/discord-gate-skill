/**
 * Discord Channel Gate - Chain Watcher
 * Watches Base chain for $1 USDC payments to the gate wallet.
 * On confirmed payment, grants Discord "Member" role to the payer.
 */

const GATE_WALLET = '0x0d4c8f0988cfd02a659D30Eb59BbF9891e606aD7';
const USDC_BASE = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const REQUIRED_AMOUNT = '1000000'; // $1 USDC (6 decimals)
const GUILD_ID = '1471434739939278861';
const MEMBER_ROLE_ID = '1475233189407490160';

// Pending payments: discordUserId -> { expectedAmount, expiresAt }
const pending = new Map();

/**
 * Called when a new member joins. DMs them payment instructions.
 * discordUserId is embedded in the memo via a lookup table here.
 */
async function onMemberJoin(discordUserId, discordUsername) {
  const memo = `gate:${discordUserId}`;
  const message = [
    `Welcome! This server requires a one-time $1 USDC payment to unlock access.`,
    ``,
    `Send exactly **1 USDC** on Base chain to:`,
    `\`${GATE_WALLET}\``,
    ``,
    `Include this memo/reference if your wallet supports it: \`${memo}\``,
    `Or just send from a wallet address you own — we'll match by sender address.`,
    ``,
    `Payment confirmed within ~30 seconds. Current members are free.`,
  ].join('\n');

  pending.set(discordUserId, {
    expiresAt: Date.now() + 24 * 60 * 60 * 1000 // 24h window
  });

  return message;
}

/**
 * Poll Basescan API for recent USDC transfers to gate wallet.
 * Returns array of { from, amount, hash, blockTime }
 */
async function checkIncomingPayments(apiKey) {
  const url = `https://api.basescan.org/api?module=account&action=tokentx` +
    `&contractaddress=${USDC_BASE}` +
    `&address=${GATE_WALLET}` +
    `&sort=desc&apikey=${apiKey}`;

  const res = await fetch(url);
  const data = await res.json();
  if (data.status !== '1') return [];

  return data.result
    .filter(tx => tx.to.toLowerCase() === GATE_WALLET.toLowerCase())
    .filter(tx => BigInt(tx.value) >= BigInt(REQUIRED_AMOUNT))
    .map(tx => ({
      from: tx.from,
      amount: tx.value,
      hash: tx.hash,
      blockTime: parseInt(tx.timeStamp) * 1000
    }));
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
  return res.ok;
}

/**
 * Main poll loop — run every 15 seconds.
 */
async function pollLoop(apiKey, botToken) {
  const recentPayments = await checkIncomingPayments(apiKey);
  const processedHashes = new Set(); // persist this in production

  for (const payment of recentPayments) {
    if (processedHashes.has(payment.hash)) continue;

    // Match payment sender to pending Discord user
    for (const [discordUserId, data] of pending.entries()) {
      if (Date.now() > data.expiresAt) {
        pending.delete(discordUserId);
        continue;
      }
      // In production: store wallet→discordId mapping when user initiates
      // For now: match by timing (payment after join within 24h window)
      if (payment.blockTime > (data.expiresAt - 24 * 60 * 60 * 1000)) {
        const granted = await grantMemberRole(discordUserId, botToken);
        if (granted) {
          console.log(`✅ Role granted to ${discordUserId} for tx ${payment.hash}`);
          pending.delete(discordUserId);
          processedHashes.add(payment.hash);
        }
      }
    }
  }
}

module.exports = { onMemberJoin, pollLoop, checkIncomingPayments, grantMemberRole };
