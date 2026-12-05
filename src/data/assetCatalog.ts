import type { AccountCurrency } from '../types/finance';

export type CryptoCategory =
  | 'Principales'
  | 'Capa 1'
  | 'Capa 2 y DeFi'
  | 'IA e Infra'
  | 'Stablecoins'
  | 'Memes y Web3';

export interface CryptoCatalogItem {
  symbol: string;
  name: string;
  category: CryptoCategory;
  colorHex: string;
  popular?: boolean;
  aliases?: string[];
}

export const CRYPTO_CATEGORIES: readonly CryptoCategory[] = [
  'Principales',
  'Capa 1',
  'Capa 2 y DeFi',
  'IA e Infra',
  'Stablecoins',
  'Memes y Web3',
] as const;

export const CRYPTO_CATALOG: CryptoCatalogItem[] = [
  // Principales
  { symbol: 'BTC', name: 'Bitcoin', category: 'Principales', colorHex: '#F7931A', popular: true, aliases: ['bitcoin', 'satoshi', 'oro digital'] },
  { symbol: 'ETH', name: 'Ethereum', category: 'Principales', colorHex: '#627EEA', popular: true, aliases: ['ether', 'ethereum'] },
  { symbol: 'USDT', name: 'Tether USD', category: 'Stablecoins', colorHex: '#26A17B', popular: true, aliases: ['tether', 'dolar', 'stable', 'usd'] },
  { symbol: 'BNB', name: 'BNB', category: 'Principales', colorHex: '#F0B90B', popular: true, aliases: ['binance coin', 'bsc'] },
  { symbol: 'SOL', name: 'Solana', category: 'Principales', colorHex: '#14B8A6', popular: true, aliases: ['solana'] },
  { symbol: 'USDC', name: 'USD Coin', category: 'Stablecoins', colorHex: '#2775CA', popular: true, aliases: ['circle', 'dolar', 'stable', 'usd'] },
  { symbol: 'XRP', name: 'XRP (Ripple)', category: 'Principales', colorHex: '#23292F', popular: true, aliases: ['ripple'] },
  { symbol: 'ADA', name: 'Cardano', category: 'Principales', colorHex: '#0033AD', popular: true, aliases: ['cardano'] },
  { symbol: 'DOGE', name: 'Dogecoin', category: 'Memes y Web3', colorHex: '#C2A633', popular: true, aliases: ['doge', 'meme'] },
  { symbol: 'PEPE', name: 'Pepe', category: 'Memes y Web3', colorHex: '#4C9A2A', popular: true, aliases: ['pepe', 'meme'] },
  { symbol: 'NEAR', name: 'NEAR Protocol', category: 'Capa 1', colorHex: '#00C08B', popular: true, aliases: ['near', 'ia', 'ai'] },
  { symbol: 'TRX', name: 'TRON', category: 'Principales', colorHex: '#EB0029', popular: true, aliases: ['tron'] },
  { symbol: 'TON', name: 'Toncoin', category: 'Principales', colorHex: '#0098EA', popular: true, aliases: ['telegram', 'ton'] },
  { symbol: 'AVAX', name: 'Avalanche', category: 'Capa 1', colorHex: '#E84142', popular: true, aliases: ['avalanche'] },
  { symbol: 'LINK', name: 'Chainlink', category: 'Capa 2 y DeFi', colorHex: '#2A5ADA', popular: true, aliases: ['chainlink', 'oraculo'] },
  { symbol: 'SUI', name: 'Sui', category: 'Capa 1', colorHex: '#3B82F6', popular: true, aliases: ['sui'] },
  { symbol: 'HYPE', name: 'Hyperliquid', category: 'Capa 1', colorHex: '#97FCE4', popular: true, aliases: ['hyperliquid', 'hype', 'perps', 'dex', 'l1'] },
  { symbol: 'LTC', name: 'Litecoin', category: 'Principales', colorHex: '#345D9D', aliases: ['litecoin'] },
  { symbol: 'BCH', name: 'Bitcoin Cash', category: 'Principales', colorHex: '#0AC18E', aliases: ['bitcoin cash'] },
  { symbol: 'ETC', name: 'Ethereum Classic', category: 'Principales', colorHex: '#328332', aliases: ['ethereum classic'] },
  { symbol: 'XLM', name: 'Stellar Lumens', category: 'Principales', colorHex: '#1F2937', aliases: ['stellar'] },
  { symbol: 'XMR', name: 'Monero', category: 'Principales', colorHex: '#FF6600', aliases: ['monero', 'privacidad'] },
  { symbol: 'WBTC', name: 'Wrapped Bitcoin', category: 'Principales', colorHex: '#F09242', aliases: ['wrapped bitcoin', 'btc'] },
  { symbol: 'WBETH', name: 'Wrapped Beacon ETH', category: 'Principales', colorHex: '#627EEA', aliases: ['wrapped eth', 'staking', 'eth'] },
  { symbol: 'PAXG', name: 'PAX Gold (Oro)', category: 'Principales', colorHex: '#D4AF37', aliases: ['oro', 'gold', 'paxos', 'rwa'] },
  { symbol: 'XAUT', name: 'Tether Gold (Oro)', category: 'Principales', colorHex: '#C59B27', aliases: ['oro', 'gold', 'tether', 'rwa'] },
  { symbol: 'OKB', name: 'OKB', category: 'Principales', colorHex: '#111827', aliases: ['okx', 'exchange'] },
  { symbol: 'CRO', name: 'Cronos', category: 'Principales', colorHex: '#002D74', aliases: ['crypto.com', 'cronos'] },
  { symbol: 'BGB', name: 'Bitget Token', category: 'Principales', colorHex: '#00F0FF', aliases: ['bitget', 'exchange'] },

  // Capa 1
  { symbol: 'DOT', name: 'Polkadot', category: 'Capa 1', colorHex: '#E6007A', aliases: ['polkadot'] },
  { symbol: 'APT', name: 'Aptos', category: 'Capa 1', colorHex: '#1C1917', aliases: ['aptos'] },
  { symbol: 'ATOM', name: 'Cosmos', category: 'Capa 1', colorHex: '#2E3148', aliases: ['cosmos'] },
  { symbol: 'HBAR', name: 'Hedera', category: 'Capa 1', colorHex: '#222222', aliases: ['hedera', 'hashgraph'] },
  { symbol: 'ICP', name: 'Internet Computer', category: 'Capa 1', colorHex: '#29ABE2', aliases: ['dfinity'] },
  { symbol: 'ALGO', name: 'Algorand', category: 'Capa 1', colorHex: '#1F2937', aliases: ['algorand'] },
  { symbol: 'VET', name: 'VeChain', category: 'Capa 1', colorHex: '#15BDFF', aliases: ['vechain'] },
  { symbol: 'SEI', name: 'Sei', category: 'Capa 1', colorHex: '#9B1C1C', aliases: ['sei'] },
  { symbol: 'INJ', name: 'Injective', category: 'Capa 1', colorHex: '#00A8E8', aliases: ['injective'] },
  { symbol: 'MON', name: 'Monad', category: 'Capa 1', colorHex: '#836EF9', aliases: ['monad', 'l1', 'evm'] },
  { symbol: 'BERA', name: 'Berachain', category: 'Capa 1', colorHex: '#8B5A2B', aliases: ['berachain', 'bera', 'l1'] },
  { symbol: 'IP', name: 'Story Protocol', category: 'Capa 1', colorHex: '#18181B', aliases: ['story', 'ip'] },
  { symbol: 'PI', name: 'Pi Network', category: 'Capa 1', colorHex: '#7B3FE4', aliases: ['pi network', 'pi'] },
  { symbol: 'S', name: 'Sonic (antes Fantom)', category: 'Capa 1', colorHex: '#1969FF', aliases: ['fantom', 'ftm', 'sonic'] },
  { symbol: 'FTM', name: 'Fantom', category: 'Capa 1', colorHex: '#1969FF', aliases: ['fantom', 'sonic'] },
  { symbol: 'STX', name: 'Stacks', category: 'Capa 1', colorHex: '#5546FF', aliases: ['stacks', 'bitcoin l2'] },
  { symbol: 'EGLD', name: 'MultiversX (Elrond)', category: 'Capa 1', colorHex: '#23F7DD', aliases: ['elrond', 'multiversx'] },
  { symbol: 'TIA', name: 'Celestia', category: 'Capa 1', colorHex: '#7B2BF9', aliases: ['celestia', 'modular'] },
  { symbol: 'KAS', name: 'Kaspa', category: 'Capa 1', colorHex: '#49EACB', aliases: ['kaspa'] },
  { symbol: 'OM', name: 'MANTRA', category: 'Capa 1', colorHex: '#E85D75', aliases: ['mantra', 'rwa'] },
  { symbol: 'SAGA', name: 'Saga', category: 'Capa 1', colorHex: '#1E293B', aliases: ['saga'] },
  { symbol: 'DYM', name: 'Dymension', category: 'Capa 1', colorHex: '#6B4C35', aliases: ['dymension', 'modular'] },
  { symbol: 'FLOW', name: 'Flow', category: 'Capa 1', colorHex: '#00EF8B', aliases: ['flow'] },
  { symbol: 'XTZ', name: 'Tezos', category: 'Capa 1', colorHex: '#2C7DF7', aliases: ['tezos'] },
  { symbol: 'MINA', name: 'Mina Protocol', category: 'Capa 1', colorHex: '#E39844', aliases: ['mina', 'zk'] },
  { symbol: 'KAVA', name: 'Kava', category: 'Capa 1', colorHex: '#FF564F', aliases: ['kava'] },
  { symbol: 'ROSE', name: 'Oasis Network', category: 'Capa 1', colorHex: '#0092F6', aliases: ['oasis'] },
  { symbol: 'CELO', name: 'Celo', category: 'Capa 1', colorHex: '#35D07F', aliases: ['celo'] },
  { symbol: 'CFX', name: 'Conflux', category: 'Capa 1', colorHex: '#1E293B', aliases: ['conflux'] },
  { symbol: 'NEO', name: 'Neo', category: 'Capa 1', colorHex: '#00E599', aliases: ['neo'] },
  { symbol: 'EOS', name: 'EOS', category: 'Capa 1', colorHex: '#2B2B2B', aliases: ['eos'] },
  { symbol: 'IOTA', name: 'IOTA', category: 'Capa 1', colorHex: '#131F37', aliases: ['iota'] },
  { symbol: 'ZIL', name: 'Zilliqa', category: 'Capa 1', colorHex: '#49C1BF', aliases: ['zilliqa'] },
  { symbol: 'ONE', name: 'Harmony', category: 'Capa 1', colorHex: '#00AEE9', aliases: ['harmony'] },
  { symbol: 'QTUM', name: 'Qtum', category: 'Capa 1', colorHex: '#2E9AD0', aliases: ['qtum'] },
  { symbol: 'ZEC', name: 'Zcash', category: 'Capa 1', colorHex: '#F4B728', aliases: ['zcash', 'privacidad'] },
  { symbol: 'DASH', name: 'Dash', category: 'Capa 1', colorHex: '#008CE7', aliases: ['dash'] },
  { symbol: 'CKB', name: 'Nervos Network', category: 'Capa 1', colorHex: '#3CC68A', aliases: ['nervos'] },
  { symbol: 'KSM', name: 'Kusama', category: 'Capa 1', colorHex: '#1C1917', aliases: ['kusama'] },
  { symbol: 'ICX', name: 'ICON', category: 'Capa 1', colorHex: '#1FC5C9', aliases: ['icon'] },

  // Capa 2 y DeFi
  { symbol: 'POL', name: 'Polygon (antes MATIC)', category: 'Capa 2 y DeFi', colorHex: '#8247E5', aliases: ['matic', 'polygon', 'l2'] },
  { symbol: 'ARB', name: 'Arbitrum', category: 'Capa 2 y DeFi', colorHex: '#28A0F0', aliases: ['arbitrum', 'l2'] },
  { symbol: 'OP', name: 'Optimism', category: 'Capa 2 y DeFi', colorHex: '#FF0420', aliases: ['optimism', 'l2'] },
  { symbol: 'MNT', name: 'Mantle', category: 'Capa 2 y DeFi', colorHex: '#18181B', aliases: ['mantle', 'l2'] },
  { symbol: 'STRK', name: 'Starknet', category: 'Capa 2 y DeFi', colorHex: '#29296E', aliases: ['starknet', 'zk', 'l2'] },
  { symbol: 'ZK', name: 'ZKsync', category: 'Capa 2 y DeFi', colorHex: '#4E529A', aliases: ['zksync', 'zk', 'l2'] },
  { symbol: 'MOVE', name: 'Movement', category: 'Capa 2 y DeFi', colorHex: '#F59E0B', aliases: ['movement', 'l2'] },
  { symbol: 'IMX', name: 'Immutable', category: 'Capa 2 y DeFi', colorHex: '#17B5CB', aliases: ['immutable', 'gaming', 'l2'] },
  { symbol: 'MANTA', name: 'Manta Network', category: 'Capa 2 y DeFi', colorHex: '#1F6FEB', aliases: ['manta', 'l2'] },
  { symbol: 'METIS', name: 'Metis', category: 'Capa 2 y DeFi', colorHex: '#00D2FF', aliases: ['metis', 'l2'] },
  { symbol: 'ALT', name: 'AltLayer', category: 'Capa 2 y DeFi', colorHex: '#6366F1', aliases: ['altlayer', 'rollup'] },
  { symbol: 'ZRO', name: 'LayerZero', category: 'Capa 2 y DeFi', colorHex: '#18181B', aliases: ['layerzero', 'bridge', 'omnichain'] },
  { symbol: 'UNI', name: 'Uniswap', category: 'Capa 2 y DeFi', colorHex: '#FF007A', aliases: ['uniswap', 'dex', 'defi'] },
  { symbol: 'AAVE', name: 'Aave', category: 'Capa 2 y DeFi', colorHex: '#B6509E', aliases: ['aave', 'defi', 'lending'] },
  { symbol: 'MKR', name: 'Maker', category: 'Capa 2 y DeFi', colorHex: '#1AAB9B', aliases: ['maker', 'sky', 'defi'] },
  { symbol: 'SKY', name: 'Sky (antes Maker)', category: 'Capa 2 y DeFi', colorHex: '#6366F1', aliases: ['sky', 'maker', 'mkr', 'defi'] },
  { symbol: 'LDO', name: 'Lido DAO', category: 'Capa 2 y DeFi', colorHex: '#00A3FF', aliases: ['lido', 'staking'] },
  { symbol: 'ENA', name: 'Ethena', category: 'Capa 2 y DeFi', colorHex: '#1F2937', aliases: ['ethena', 'usde', 'defi'] },
  { symbol: 'ONDO', name: 'Ondo Finance', category: 'Capa 2 y DeFi', colorHex: '#1D4ED8', aliases: ['ondo', 'rwa', 'bonos'] },
  { symbol: 'PENDLE', name: 'Pendle', category: 'Capa 2 y DeFi', colorHex: '#1B4D3E', aliases: ['pendle', 'yield', 'defi'] },
  { symbol: 'AERO', name: 'Aerodrome Finance', category: 'Capa 2 y DeFi', colorHex: '#0052FF', aliases: ['aerodrome', 'base', 'dex', 'defi'] },
  { symbol: 'ASTER', name: 'Aster', category: 'Capa 2 y DeFi', colorHex: '#C28E36', aliases: ['aster', 'perps', 'dex', 'defi'] },
  { symbol: 'JUP', name: 'Jupiter', category: 'Capa 2 y DeFi', colorHex: '#22C55E', aliases: ['jupiter', 'solana', 'dex'] },
  { symbol: 'RAY', name: 'Raydium', category: 'Capa 2 y DeFi', colorHex: '#5AC4BE', aliases: ['raydium', 'solana', 'dex'] },
  { symbol: 'CAKE', name: 'PancakeSwap', category: 'Capa 2 y DeFi', colorHex: '#D1884F', aliases: ['pancakeswap', 'bnb', 'dex'] },
  { symbol: 'RUNE', name: 'THORChain', category: 'Capa 2 y DeFi', colorHex: '#00CCFF', aliases: ['thorchain', 'defi'] },
  { symbol: 'CRV', name: 'Curve DAO', category: 'Capa 2 y DeFi', colorHex: '#3B82F6', aliases: ['curve', 'defi'] },
  { symbol: 'SNX', name: 'Synthetix', category: 'Capa 2 y DeFi', colorHex: '#00D1FF', aliases: ['synthetix'] },
  { symbol: 'COMP', name: 'Compound', category: 'Capa 2 y DeFi', colorHex: '#00D395', aliases: ['compound', 'defi'] },
  { symbol: 'SUSHI', name: 'SushiSwap', category: 'Capa 2 y DeFi', colorHex: '#FA52A0', aliases: ['sushi', 'dex'] },
  { symbol: '1INCH', name: '1inch Network', category: 'Capa 2 y DeFi', colorHex: '#1B314F', aliases: ['1inch', 'dex'] },
  { symbol: 'DYDX', name: 'dYdX', category: 'Capa 2 y DeFi', colorHex: '#6966FF', aliases: ['dydx', 'perps'] },
  { symbol: 'GMX', name: 'GMX', category: 'Capa 2 y DeFi', colorHex: '#2D42FC', aliases: ['gmx', 'perps'] },
  { symbol: 'PYTH', name: 'Pyth Network', category: 'Capa 2 y DeFi', colorHex: '#6D28D9', aliases: ['pyth', 'oraculo'] },
  { symbol: 'JTO', name: 'Jito', category: 'Capa 2 y DeFi', colorHex: '#16A34A', aliases: ['jito', 'solana', 'staking'] },
  { symbol: 'W', name: 'Wormhole', category: 'Capa 2 y DeFi', colorHex: '#334155', aliases: ['wormhole', 'bridge'] },
  { symbol: 'EIGEN', name: 'EigenLayer', category: 'Capa 2 y DeFi', colorHex: '#1A0C6D', aliases: ['eigenlayer', 'restaking'] },
  { symbol: 'ETHFI', name: 'ether.fi', category: 'Capa 2 y DeFi', colorHex: '#4F46E5', aliases: ['etherfi', 'restaking'] },
  { symbol: 'MORPHO', name: 'Morpho', category: 'Capa 2 y DeFi', colorHex: '#2563EB', aliases: ['morpho', 'lending'] },
  { symbol: 'EUL', name: 'Euler', category: 'Capa 2 y DeFi', colorHex: '#0F172A', aliases: ['euler', 'lending', 'defi'] },
  { symbol: 'SYRUP', name: 'Maple Finance', category: 'Capa 2 y DeFi', colorHex: '#EA580C', aliases: ['maple', 'syrup', 'lending', 'defi'] },
  { symbol: 'JST', name: 'JUST', category: 'Capa 2 y DeFi', colorHex: '#B91C1C', aliases: ['just', 'tron', 'defi'] },
  { symbol: 'WLFI', name: 'World Liberty Financial', category: 'Capa 2 y DeFi', colorHex: '#B8860B', aliases: ['world liberty', 'wlfi', 'defi'] },

  // IA e Infraestructura
  { symbol: 'TAO', name: 'Bittensor', category: 'IA e Infra', colorHex: '#18181B', aliases: ['bittensor', 'ia', 'ai'] },
  { symbol: 'FET', name: 'Artificial Superintelligence (FET)', category: 'IA e Infra', colorHex: '#1D2951', aliases: ['fetch', 'asi', 'ocean', 'agix', 'ia', 'ai'] },
  { symbol: 'RENDER', name: 'Render', category: 'IA e Infra', colorHex: '#1F2937', aliases: ['rndr', 'render', 'gpu', 'ia', 'ai'] },
  { symbol: 'WLD', name: 'Worldcoin', category: 'IA e Infra', colorHex: '#111827', aliases: ['worldcoin', 'world', 'ia', 'ai'] },
  { symbol: 'VIRTUAL', name: 'Virtuals Protocol', category: 'IA e Infra', colorHex: '#0D9488', aliases: ['virtuals', 'agentes', 'ia', 'ai'] },
  { symbol: 'KAITO', name: 'Kaito', category: 'IA e Infra', colorHex: '#10B981', aliases: ['kaito', 'ia', 'ai'] },
  { symbol: 'GRASS', name: 'Grass', category: 'IA e Infra', colorHex: '#65A30D', aliases: ['grass', 'depin', 'ia', 'ai'] },
  { symbol: 'AKT', name: 'Akash Network', category: 'IA e Infra', colorHex: '#E11D48', aliases: ['akash', 'gpu', 'depin', 'ia', 'ai'] },
  { symbol: 'PARTI', name: 'Particle Network', category: 'IA e Infra', colorHex: '#7C3AED', aliases: ['particle', 'infra', 'chain abstraction'] },
  { symbol: 'GRT', name: 'The Graph', category: 'IA e Infra', colorHex: '#6747ED', aliases: ['the graph', 'index'] },
  { symbol: 'FIL', name: 'Filecoin', category: 'IA e Infra', colorHex: '#0090FF', aliases: ['filecoin', 'storage'] },
  { symbol: 'AR', name: 'Arweave', category: 'IA e Infra', colorHex: '#222326', aliases: ['arweave', 'storage'] },
  { symbol: 'THETA', name: 'Theta Network', category: 'IA e Infra', colorHex: '#2AB8E6', aliases: ['theta', 'video'] },
  { symbol: 'LPT', name: 'Livepeer', category: 'IA e Infra', colorHex: '#00A55F', aliases: ['livepeer', 'video', 'ia'] },
  { symbol: 'IO', name: 'io.net', category: 'IA e Infra', colorHex: '#0F172A', aliases: ['ionet', 'gpu', 'ia', 'ai'] },
  { symbol: 'JASMY', name: 'JasmyCoin', category: 'IA e Infra', colorHex: '#F97316', aliases: ['jasmy', 'iot'] },
  { symbol: 'QNT', name: 'Quant', category: 'IA e Infra', colorHex: '#262626', aliases: ['quant'] },
  { symbol: 'ENS', name: 'Ethereum Name Service', category: 'IA e Infra', colorHex: '#5298FF', aliases: ['ens', 'dominios'] },
  { symbol: 'ANKR', name: 'Ankr', category: 'IA e Infra', colorHex: '#356DF3', aliases: ['ankr', 'rpc'] },
  { symbol: 'API3', name: 'API3', category: 'IA e Infra', colorHex: '#10B981', aliases: ['api3', 'oraculo'] },
  { symbol: 'BAND', name: 'Band Protocol', category: 'IA e Infra', colorHex: '#516FFA', aliases: ['band', 'oraculo'] },
  { symbol: 'CHZ', name: 'Chiliz', category: 'IA e Infra', colorHex: '#CD0124', aliases: ['chiliz', 'deportes'] },
  { symbol: 'HNT', name: 'Helium', category: 'IA e Infra', colorHex: '#474DFF', aliases: ['helium', 'depin'] },

  // Stablecoins
  { symbol: 'FDUSD', name: 'First Digital USD', category: 'Stablecoins', colorHex: '#00D182', aliases: ['stable', 'dolar', 'usd'] },
  { symbol: 'DAI', name: 'Dai', category: 'Stablecoins', colorHex: '#F5AC37', aliases: ['maker', 'stable', 'dolar', 'usd'] },
  { symbol: 'USDE', name: 'Ethena USDe', category: 'Stablecoins', colorHex: '#334155', aliases: ['ethena', 'stable', 'dolar'] },
  { symbol: 'RLUSD', name: 'Ripple USD', category: 'Stablecoins', colorHex: '#0EA5E9', aliases: ['ripple', 'stable', 'dolar', 'usd'] },
  { symbol: 'USD1', name: 'World Liberty USD1', category: 'Stablecoins', colorHex: '#A16207', aliases: ['usd1', 'stable', 'dolar', 'usd'] },
  { symbol: 'TUSD', name: 'TrueUSD', category: 'Stablecoins', colorHex: '#1A5AFF', aliases: ['stable', 'dolar'] },
  { symbol: 'EURI', name: 'Eurite (Euro)', category: 'Stablecoins', colorHex: '#003399', aliases: ['euro', 'eur', 'stable'] },
  { symbol: 'USDP', name: 'Pax Dollar', category: 'Stablecoins', colorHex: '#00845D', aliases: ['paxos', 'stable', 'dolar'] },

  // Memes y Web3 / Gaming
  { symbol: 'SHIB', name: 'Shiba Inu', category: 'Memes y Web3', colorHex: '#FFA409', aliases: ['shiba', 'meme'] },
  { symbol: 'TRUMP', name: 'Official Trump', category: 'Memes y Web3', colorHex: '#B91C1C', aliases: ['trump', 'solana', 'meme'] },
  { symbol: 'PUMP', name: 'Pump.fun', category: 'Memes y Web3', colorHex: '#16A34A', aliases: ['pumpfun', 'solana', 'meme'] },
  { symbol: 'WIF', name: 'dogwifhat', category: 'Memes y Web3', colorHex: '#C2784B', aliases: ['wif', 'solana', 'meme'] },
  { symbol: 'BONK', name: 'Bonk', category: 'Memes y Web3', colorHex: '#F59E0B', aliases: ['bonk', 'solana', 'meme'] },
  { symbol: 'FLOKI', name: 'FLOKI', category: 'Memes y Web3', colorHex: '#D97706', aliases: ['floki', 'meme'] },
  { symbol: 'PENGU', name: 'Pudgy Penguins', category: 'Memes y Web3', colorHex: '#38BDF8', aliases: ['pengu', 'nft', 'meme'] },
  { symbol: 'POPCAT', name: 'Popcat', category: 'Memes y Web3', colorHex: '#EA580C', aliases: ['popcat', 'solana', 'meme'] },
  { symbol: 'FARTCOIN', name: 'Fartcoin', category: 'Memes y Web3', colorHex: '#65A30D', aliases: ['fartcoin', 'solana', 'meme'] },
  { symbol: 'SPX', name: 'SPX6900', category: 'Memes y Web3', colorHex: '#7C3AED', aliases: ['spx6900', 'meme'] },
  { symbol: 'BOME', name: 'BOOK OF MEME', category: 'Memes y Web3', colorHex: '#65A30D', aliases: ['bome', 'meme'] },
  { symbol: 'NOT', name: 'Notcoin', category: 'Memes y Web3', colorHex: '#1C1917', aliases: ['notcoin', 'telegram'] },
  { symbol: 'TURBO', name: 'Turbo', category: 'Memes y Web3', colorHex: '#EA580C', aliases: ['turbo', 'meme'] },
  { symbol: 'PNUT', name: 'Peanut the Squirrel', category: 'Memes y Web3', colorHex: '#B45309', aliases: ['pnut', 'meme'] },
  { symbol: 'NEIRO', name: 'First Neiro on Ethereum', category: 'Memes y Web3', colorHex: '#D97706', aliases: ['neiro', 'meme'] },
  { symbol: 'MEME', name: 'Memecoin', category: 'Memes y Web3', colorHex: '#18181B', aliases: ['memeland', 'meme'] },
  { symbol: 'AXS', name: 'Axie Infinity', category: 'Memes y Web3', colorHex: '#0055D5', aliases: ['axie', 'gaming'] },
  { symbol: 'SAND', name: 'The Sandbox', category: 'Memes y Web3', colorHex: '#00ADEF', aliases: ['sandbox', 'gaming', 'metaverso'] },
  { symbol: 'MANA', name: 'Decentraland', category: 'Memes y Web3', colorHex: '#FF2D55', aliases: ['decentraland', 'gaming'] },
  { symbol: 'GALA', name: 'Gala', category: 'Memes y Web3', colorHex: '#1C1917', aliases: ['gala', 'gaming'] },
  { symbol: 'BEAMX', name: 'Beam', category: 'Memes y Web3', colorHex: '#2563EB', aliases: ['beam', 'gaming'] },
  { symbol: 'PIXEL', name: 'Pixels', category: 'Memes y Web3', colorHex: '#7C3AED', aliases: ['pixels', 'gaming'] },
  { symbol: 'RONIN', name: 'Ronin', category: 'Memes y Web3', colorHex: '#1273EA', aliases: ['ronin', 'gaming'] },
  { symbol: 'ENJ', name: 'Enjin Coin', category: 'Memes y Web3', colorHex: '#7866D5', aliases: ['enjin', 'gaming'] },
  { symbol: 'APE', name: 'ApeCoin', category: 'Memes y Web3', colorHex: '#0054FA', aliases: ['apecoin', 'nft'] },
  { symbol: 'GMT', name: 'STEPN', category: 'Memes y Web3', colorHex: '#D97706', aliases: ['stepn'] },
];

export const CRYPTO_CATALOG_MAP: Record<string, CryptoCatalogItem> =
  CRYPTO_CATALOG.reduce(
    (acc, item) => {
      acc[item.symbol] = item;
      return acc;
    },
    {} as Record<string, CryptoCatalogItem>,
  );

// =============================================================================
// ETF Catalog (US, UCITS Irlanda, Colombia BVC/MGC, Sectores, Bonos, Oro, Cripto)
// =============================================================================

export type EtfCategory =
  | 'EE. UU. e Índices'
  | 'UCITS / Acumulativos'
  | 'Global y Regiones'
  | 'Colombia (BVC / MGC)'
  | 'Tecnología y Sectores'
  | 'Dividendos'
  | 'Bonos y Renta Fija'
  | 'Oro y Cripto ETF';

export interface EtfCatalogItem {
  ticker: string;
  name: string;
  issuer: string;
  category: EtfCategory;
  defaultCurrency: AccountCurrency;
  colorHex: string;
  popular?: boolean;
  accumulating?: boolean;
  aliases?: string[];
}

export const ETF_CATEGORIES: readonly EtfCategory[] = [
  'EE. UU. e Índices',
  'UCITS / Acumulativos',
  'Global y Regiones',
  'Colombia (BVC / MGC)',
  'Tecnología y Sectores',
  'Dividendos',
  'Bonos y Renta Fija',
  'Oro y Cripto ETF',
] as const;

export const ETF_BROKERS = [
  'Hapi',
  'Trii',
  'Interactive Brokers',
  'Tyba',
  'eToro',
  'Valores Bancolombia',
] as const;

export const ETF_CATALOG: EtfCatalogItem[] = [
  // EE. UU. e Índices
  { ticker: 'VOO', name: 'Vanguard S&P 500 ETF', issuer: 'Vanguard', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#96151D', popular: true, aliases: ['sp500', 's&p 500', 'usa', 'bolsa', 'hapi', 'ibkr'] },
  { ticker: 'SPY', name: 'SPDR S&P 500 ETF Trust', issuer: 'State Street SPDR', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#1E3A5F', popular: true, aliases: ['sp500', 's&p 500', 'usa'] },
  { ticker: 'IVV', name: 'iShares Core S&P 500 ETF', issuer: 'iShares / BlackRock', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#1C1917', popular: true, aliases: ['sp500', 's&p 500', 'blackrock'] },
  { ticker: 'QQQ', name: 'Invesco QQQ Trust (Nasdaq 100)', issuer: 'Invesco', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#0047AB', popular: true, aliases: ['nasdaq', 'nasdaq 100', 'tech', 'tecnologia'] },
  { ticker: 'QQQM', name: 'Invesco NASDAQ 100 ETF', issuer: 'Invesco', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#0047AB', popular: true, aliases: ['nasdaq', 'nasdaq 100', 'mini'] },
  { ticker: 'VTI', name: 'Vanguard Total Stock Market ETF', issuer: 'Vanguard', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#96151D', popular: true, aliases: ['total market', 'eeuu', 'usa'] },
  { ticker: 'SPLG', name: 'SPDR Portfolio S&P 500 ETF', issuer: 'State Street SPDR', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#1E3A5F', aliases: ['sp500', 's&p 500', 'bajo costo'] },
  { ticker: 'ITOT', name: 'iShares Core S&P Total U.S. Stock', issuer: 'iShares / BlackRock', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#1C1917', aliases: ['total market', 'usa'] },
  { ticker: 'DIA', name: 'SPDR Dow Jones Industrial Average', issuer: 'State Street SPDR', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#1E3A5F', aliases: ['dow jones', 'djia'] },
  { ticker: 'IWM', name: 'iShares Russell 2000 ETF', issuer: 'iShares / BlackRock', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#334155', aliases: ['small cap', 'russell 2000'] },
  { ticker: 'VB', name: 'Vanguard Small-Cap ETF', issuer: 'Vanguard', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['small cap', 'pequenas empresas'] },
  { ticker: 'VO', name: 'Vanguard Mid-Cap ETF', issuer: 'Vanguard', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['mid cap', 'medianas empresas'] },
  { ticker: 'VUG', name: 'Vanguard Growth ETF', issuer: 'Vanguard', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['growth', 'crecimiento'] },
  { ticker: 'VTV', name: 'Vanguard Value ETF', issuer: 'Vanguard', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['value', 'valor'] },
  { ticker: 'SCHG', name: 'Schwab U.S. Large-Cap Growth ETF', issuer: 'Charles Schwab', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#00A0DF', aliases: ['schwab', 'growth', 'crecimiento'] },
  { ticker: 'RSP', name: 'Invesco S&P 500 Equal Weight ETF', issuer: 'Invesco', category: 'EE. UU. e Índices', defaultCurrency: 'USD', colorHex: '#0047AB', aliases: ['sp500', 'equal weight'] },

  // UCITS / Acumulativos (Irlanda — populares en Colombia y MGC)
  { ticker: 'CSPX', name: 'iShares Core S&P 500 UCITS (Acc)', issuer: 'iShares / BlackRock', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#3F4A73', popular: true, accumulating: true, aliases: ['sp500', 's&p 500', 'irlanda', 'ucits', 'acumulativo', 'mgc', 'trii', 'ibkr'] },
  { ticker: 'VUAA', name: 'Vanguard S&P 500 UCITS (Acc)', issuer: 'Vanguard', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#96151D', popular: true, accumulating: true, aliases: ['sp500', 's&p 500', 'irlanda', 'ucits', 'acumulativo', 'mgc', 'ibkr'] },
  { ticker: 'VWRA', name: 'Vanguard FTSE All-World UCITS (Acc)', issuer: 'Vanguard', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#96151D', popular: true, accumulating: true, aliases: ['mundial', 'all world', 'global', 'irlanda', 'ucits', 'acumulativo', 'mgc', 'ibkr'] },
  { ticker: 'IWDA', name: 'iShares Core MSCI World UCITS (Acc)', issuer: 'iShares / BlackRock', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#3F4A73', popular: true, accumulating: true, aliases: ['msci world', 'global', 'irlanda', 'ucits', 'acumulativo', 'mgc', 'trii'] },
  { ticker: 'SWDA', name: 'iShares Core MSCI World UCITS (USD)', issuer: 'iShares / BlackRock', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#3F4A73', accumulating: true, aliases: ['msci world', 'global', 'ucits', 'acumulativo'] },
  { ticker: 'EIMI', name: 'iShares Core MSCI EM IMI UCITS (Acc)', issuer: 'iShares / BlackRock', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#3F4A73', accumulating: true, aliases: ['emergentes', 'emerging markets', 'ucits', 'acumulativo', 'irlanda'] },
  { ticker: 'CNDX', name: 'iShares NASDAQ 100 UCITS (Acc)', issuer: 'iShares / BlackRock', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#3F4A73', accumulating: true, aliases: ['nasdaq', 'nasdaq 100', 'ucits', 'acumulativo', 'irlanda'] },
  { ticker: 'EQQQ', name: 'Invesco EQQQ Nasdaq-100 UCITS', issuer: 'Invesco', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#0047AB', aliases: ['nasdaq', 'ucits', 'irlanda'] },
  { ticker: 'IUIT', name: 'iShares S&P 500 Info Tech UCITS (Acc)', issuer: 'iShares / BlackRock', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#3F4A73', accumulating: true, aliases: ['tecnologia', 'tech', 'ucits', 'acumulativo'] },
  { ticker: 'WSML', name: 'iShares MSCI World Small Cap UCITS', issuer: 'iShares / BlackRock', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#3F4A73', accumulating: true, aliases: ['small cap', 'global', 'ucits', 'acumulativo'] },
  { ticker: 'IB01', name: 'iShares $ Treasury Bond 0-1yr UCITS', issuer: 'iShares / BlackRock', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#1B4D3E', accumulating: true, aliases: ['bonos', 'tesoro', 'renta fija', 'liquidez', 'ucits', 'acumulativo', 'irlanda'] },
  { ticker: 'AGGU', name: 'iShares Core Global Aggregate Bond UCITS', issuer: 'iShares / BlackRock', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#1B4D3E', accumulating: true, aliases: ['bonos', 'renta fija', 'global', 'ucits', 'acumulativo'] },
  { ticker: 'IGLN', name: 'iShares Physical Gold ETC (USD)', issuer: 'iShares / BlackRock', category: 'UCITS / Acumulativos', defaultCurrency: 'USD', colorHex: '#B8860B', accumulating: true, aliases: ['oro', 'gold', 'ucits', 'irlanda'] },

  // Global y Regiones
  { ticker: 'VT', name: 'Vanguard Total World Stock ETF', issuer: 'Vanguard', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#96151D', popular: true, aliases: ['mundial', 'global', 'todo el mundo'] },
  { ticker: 'VXUS', name: 'Vanguard Total International Stock', issuer: 'Vanguard', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['internacional', 'ex-us', 'global'] },
  { ticker: 'ACWI', name: 'iShares MSCI ACWI ETF', issuer: 'iShares / BlackRock', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#2C4C63', aliases: ['global', 'mundial', 'acwi'] },
  { ticker: 'VEA', name: 'Vanguard FTSE Developed Markets', issuer: 'Vanguard', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['desarrollados', 'europa', 'japon'] },
  { ticker: 'VWO', name: 'Vanguard FTSE Emerging Markets', issuer: 'Vanguard', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['emergentes', 'emerging'] },
  { ticker: 'EEM', name: 'iShares MSCI Emerging Markets', issuer: 'iShares / BlackRock', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#2C4C63', aliases: ['emergentes', 'emerging'] },
  { ticker: 'IEFA', name: 'iShares Core MSCI EAFE ETF', issuer: 'iShares / BlackRock', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#2C4C63', aliases: ['europa', 'asia', 'desarrollados'] },
  { ticker: 'VGK', name: 'Vanguard FTSE Europe ETF', issuer: 'Vanguard', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['europa'] },
  { ticker: 'EWJ', name: 'iShares MSCI Japan ETF', issuer: 'iShares / BlackRock', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#2C4C63', aliases: ['japon', 'japan'] },
  { ticker: 'MCHI', name: 'iShares MSCI China ETF', issuer: 'iShares / BlackRock', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#B91C1C', aliases: ['china'] },
  { ticker: 'FXI', name: 'iShares China Large-Cap ETF', issuer: 'iShares / BlackRock', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#B91C1C', aliases: ['china'] },
  { ticker: 'INDA', name: 'iShares MSCI India ETF', issuer: 'iShares / BlackRock', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#D97706', aliases: ['india'] },
  { ticker: 'ILF', name: 'iShares Latin America 40 ETF', issuer: 'iShares / BlackRock', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#1B4D3E', aliases: ['latinoamerica', 'latam'] },
  { ticker: 'EWZ', name: 'iShares MSCI Brazil ETF', issuer: 'iShares / BlackRock', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#15803D', aliases: ['brasil', 'brazil'] },
  { ticker: 'EWW', name: 'iShares MSCI Mexico ETF', issuer: 'iShares / BlackRock', category: 'Global y Regiones', defaultCurrency: 'USD', colorHex: '#15803D', aliases: ['mexico'] },

  // Colombia (BVC / MGC)
  { ticker: 'ICOLCAP', name: 'iShares MSCI COLCAP (BVC)', issuer: 'iShares / BlackRock', category: 'Colombia (BVC / MGC)', defaultCurrency: 'COP', colorHex: '#1B4D3E', popular: true, aliases: ['colombia', 'colcap', 'bvc', 'trii', 'pesos'] },
  { ticker: 'HCOLSEL', name: 'Global X Colombia Select (BVC)', issuer: 'Global X', category: 'Colombia (BVC / MGC)', defaultCurrency: 'COP', colorHex: '#0F766E', aliases: ['colombia', 'bvc', 'trii', 'pesos'] },
  { ticker: 'GXG', name: 'Global X MSCI Colombia ETF (NYSE)', issuer: 'Global X', category: 'Colombia (BVC / MGC)', defaultCurrency: 'USD', colorHex: '#0F766E', aliases: ['colombia', 'nyse', 'dolares'] },

  // Tecnología y Sectores
  { ticker: 'VGT', name: 'Vanguard Information Technology', issuer: 'Vanguard', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#96151D', popular: true, aliases: ['tecnologia', 'tech', 'apple', 'microsoft'] },
  { ticker: 'XLK', name: 'Technology Select Sector SPDR', issuer: 'State Street SPDR', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#1E3A5F', aliases: ['tecnologia', 'tech'] },
  { ticker: 'SMH', name: 'VanEck Semiconductor ETF', issuer: 'VanEck', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#1D4ED8', popular: true, aliases: ['semiconductores', 'chips', 'nvidia', 'ia'] },
  { ticker: 'SOXX', name: 'iShares Semiconductor ETF', issuer: 'iShares / BlackRock', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#1C1917', aliases: ['semiconductores', 'chips', 'nvidia'] },
  { ticker: 'AIQ', name: 'Global X Artificial Intelligence & Tech', issuer: 'Global X', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#4F46E5', aliases: ['inteligencia artificial', 'ia', 'ai', 'tech'] },
  { ticker: 'BOTZ', name: 'Global X Robotics & AI ETF', issuer: 'Global X', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#4F46E5', aliases: ['robotica', 'ia', 'ai'] },
  { ticker: 'ARKK', name: 'ARK Innovation ETF', issuer: 'ARK Invest', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#6D28D9', aliases: ['innovacion', 'cathie wood', 'tesla'] },
  { ticker: 'CIBR', name: 'First Trust NASDAQ Cybersecurity', issuer: 'First Trust', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#0F172A', aliases: ['ciberseguridad', 'seguridad'] },
  { ticker: 'XLF', name: 'Financial Select Sector SPDR', issuer: 'State Street SPDR', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#1E3A5F', aliases: ['bancos', 'financiero'] },
  { ticker: 'XLV', name: 'Health Care Select Sector SPDR', issuer: 'State Street SPDR', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#0F766E', aliases: ['salud', 'farma', 'healthcare'] },
  { ticker: 'XLE', name: 'Energy Select Sector SPDR', issuer: 'State Street SPDR', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#B45309', aliases: ['energia', 'petroleo'] },
  { ticker: 'XLI', name: 'Industrial Select Sector SPDR', issuer: 'State Street SPDR', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#475569', aliases: ['industria'] },
  { ticker: 'XLP', name: 'Consumer Staples Select Sector', issuer: 'State Street SPDR', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#334155', aliases: ['consumo basico', 'defensivo'] },
  { ticker: 'XLY', name: 'Consumer Discretionary Select', issuer: 'State Street SPDR', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#334155', aliases: ['consumo discrecional', 'amazon'] },
  { ticker: 'XLU', name: 'Utilities Select Sector SPDR', issuer: 'State Street SPDR', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#475569', aliases: ['servicios publicos', 'utilities'] },
  { ticker: 'VNQ', name: 'Vanguard Real Estate ETF (REITs)', issuer: 'Vanguard', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['bienes raices', 'inmobiliario', 'reit'] },
  { ticker: 'ICLN', name: 'iShares Global Clean Energy ETF', issuer: 'iShares / BlackRock', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#15803D', aliases: ['energia limpia', 'renovable', 'solar'] },
  { ticker: 'ITA', name: 'iShares U.S. Aerospace & Defense', issuer: 'iShares / BlackRock', category: 'Tecnología y Sectores', defaultCurrency: 'USD', colorHex: '#334155', aliases: ['defensa', 'aeroespacial'] },

  // Dividendos
  { ticker: 'SCHD', name: 'Schwab U.S. Dividend Equity ETF', issuer: 'Charles Schwab', category: 'Dividendos', defaultCurrency: 'USD', colorHex: '#00A0DF', popular: true, aliases: ['dividendos', 'ingresos pasivos', 'schwab'] },
  { ticker: 'VYM', name: 'Vanguard High Dividend Yield ETF', issuer: 'Vanguard', category: 'Dividendos', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['dividendos', 'alto dividendo'] },
  { ticker: 'VIG', name: 'Vanguard Dividend Appreciation', issuer: 'Vanguard', category: 'Dividendos', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['dividendos', 'crecimiento'] },
  { ticker: 'DGRO', name: 'iShares Core Dividend Growth ETF', issuer: 'iShares / BlackRock', category: 'Dividendos', defaultCurrency: 'USD', colorHex: '#1C1917', aliases: ['dividendos'] },
  { ticker: 'JEPI', name: 'JPMorgan Equity Premium Income', issuer: 'J.P. Morgan', category: 'Dividendos', defaultCurrency: 'USD', colorHex: '#4B3621', aliases: ['dividendos mensuales', 'covered call', 'renta'] },
  { ticker: 'JEPQ', name: 'JPMorgan Nasdaq Equity Premium', issuer: 'J.P. Morgan', category: 'Dividendos', defaultCurrency: 'USD', colorHex: '#4B3621', aliases: ['dividendos mensuales', 'nasdaq', 'renta'] },

  // Bonos y Renta Fija
  { ticker: 'SGOV', name: 'iShares 0-3 Month Treasury Bond', issuer: 'iShares / BlackRock', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#1B4D3E', popular: true, aliases: ['tesoro', 't-bills', 'bonos cortos', 'renta fija', 'liquidez'] },
  { ticker: 'BIL', name: 'SPDR Bloomberg 1-3 Month T-Bill', issuer: 'State Street SPDR', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#1B4D3E', aliases: ['tesoro', 't-bills', 'bonos', 'renta fija'] },
  { ticker: 'SHV', name: 'iShares Short Treasury Bond ETF', issuer: 'iShares / BlackRock', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#1B4D3E', aliases: ['tesoro', 'bonos', 'corto plazo'] },
  { ticker: 'SHY', name: 'iShares 1-3 Year Treasury Bond', issuer: 'iShares / BlackRock', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#1B4D3E', aliases: ['tesoro', 'bonos'] },
  { ticker: 'IEF', name: 'iShares 7-10 Year Treasury Bond', issuer: 'iShares / BlackRock', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#2C4C63', aliases: ['tesoro', 'bonos'] },
  { ticker: 'TLT', name: 'iShares 20+ Year Treasury Bond', issuer: 'iShares / BlackRock', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#2C4C63', aliases: ['tesoro', 'bonos largos'] },
  { ticker: 'BND', name: 'Vanguard Total Bond Market ETF', issuer: 'Vanguard', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#96151D', aliases: ['bonos', 'renta fija'] },
  { ticker: 'AGG', name: 'iShares Core U.S. Aggregate Bond', issuer: 'iShares / BlackRock', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#2C4C63', aliases: ['bonos', 'renta fija'] },
  { ticker: 'TIP', name: 'iShares TIPS Bond ETF (Inflación)', issuer: 'iShares / BlackRock', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#2C4C63', aliases: ['inflacion', 'bonos', 'tips'] },
  { ticker: 'LQD', name: 'iShares Investment Grade Corp Bond', issuer: 'iShares / BlackRock', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#334155', aliases: ['bonos corporativos', 'renta fija'] },
  { ticker: 'HYG', name: 'iShares High Yield Corporate Bond', issuer: 'iShares / BlackRock', category: 'Bonos y Renta Fija', defaultCurrency: 'USD', colorHex: '#9A432D', aliases: ['bonos alto rendimiento', 'high yield'] },

  // Oro, Materias Primas y Cripto ETF
  { ticker: 'GLD', name: 'SPDR Gold Shares (Oro)', issuer: 'State Street SPDR', category: 'Oro y Cripto ETF', defaultCurrency: 'USD', colorHex: '#B8860B', popular: true, aliases: ['oro', 'gold', 'commodities', 'refugio'] },
  { ticker: 'IAU', name: 'iShares Gold Trust (Oro)', issuer: 'iShares / BlackRock', category: 'Oro y Cripto ETF', defaultCurrency: 'USD', colorHex: '#B8860B', aliases: ['oro', 'gold'] },
  { ticker: 'GLDM', name: 'SPDR Gold MiniShares Trust', issuer: 'State Street SPDR', category: 'Oro y Cripto ETF', defaultCurrency: 'USD', colorHex: '#B8860B', aliases: ['oro', 'gold', 'bajo costo'] },
  { ticker: 'SLV', name: 'iShares Silver Trust (Plata)', issuer: 'iShares / BlackRock', category: 'Oro y Cripto ETF', defaultCurrency: 'USD', colorHex: '#64748B', aliases: ['plata', 'silver', 'metales'] },
  { ticker: 'USO', name: 'United States Oil Fund (Petróleo)', issuer: 'USCF', category: 'Oro y Cripto ETF', defaultCurrency: 'USD', colorHex: '#292524', aliases: ['petroleo', 'oil', 'energia'] },
  { ticker: 'DBC', name: 'Invesco DB Commodity Index', issuer: 'Invesco', category: 'Oro y Cripto ETF', defaultCurrency: 'USD', colorHex: '#92400E', aliases: ['materias primas', 'commodities'] },
  { ticker: 'IBIT', name: 'iShares Bitcoin Trust ETF', issuer: 'iShares / BlackRock', category: 'Oro y Cripto ETF', defaultCurrency: 'USD', colorHex: '#F7931A', popular: true, aliases: ['bitcoin', 'btc', 'cripto', 'blackrock', 'mgc', 'trii'] },
  { ticker: 'FBTC', name: 'Fidelity Wise Origin Bitcoin Fund', issuer: 'Fidelity', category: 'Oro y Cripto ETF', defaultCurrency: 'USD', colorHex: '#15803D', aliases: ['bitcoin', 'btc', 'cripto', 'fidelity'] },
  { ticker: 'ETHA', name: 'iShares Ethereum Trust ETF', issuer: 'iShares / BlackRock', category: 'Oro y Cripto ETF', defaultCurrency: 'USD', colorHex: '#627EEA', aliases: ['ethereum', 'eth', 'cripto', 'blackrock'] },
  { ticker: 'FETH', name: 'Fidelity Ethereum Fund', issuer: 'Fidelity', category: 'Oro y Cripto ETF', defaultCurrency: 'USD', colorHex: '#627EEA', aliases: ['ethereum', 'eth', 'cripto', 'fidelity'] },
];

export const ETF_CATALOG_MAP: Record<string, EtfCatalogItem> =
  ETF_CATALOG.reduce(
    (acc, item) => {
      acc[item.ticker] = item;
      return acc;
    },
    {} as Record<string, EtfCatalogItem>,
  );

export function normalizeCatalogSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}
