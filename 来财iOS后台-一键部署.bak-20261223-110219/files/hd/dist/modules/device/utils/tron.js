"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deriveTrxAccount = deriveTrxAccount;
exports.deriveTrxAddress = deriveTrxAddress;
exports.isValidTronAddress = isValidTronAddress;
exports.estimateUsdtTransferCost = estimateUsdtTransferCost;
exports.waitTransferReceipt = waitTransferReceipt;
exports.transferUsdt = transferUsdt;
exports.fetchTrxBalance = fetchTrxBalance;
exports.fetchUsdtBalance = fetchUsdtBalance;
exports.fetchAccountBalances = fetchAccountBalances;
exports.resolveTrxFromAddress = resolveTrxFromAddress;
exports.resolveTrxFromPrivateKey = resolveTrxFromPrivateKey;
exports.resolveTrxFromMnemonic = resolveTrxFromMnemonic;
const parse_mnemonic_1 = require("./parse-mnemonic");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const TronWebModule = require('tronweb');
const TronWeb = (TronWebModule === null || TronWebModule === void 0 ? void 0 : TronWebModule.TronWeb) || (TronWebModule === null || TronWebModule === void 0 ? void 0 : TronWebModule.default) || TronWebModule;
/** TronGrid 免费节点会限流；配置 TRON_API_KEY 可大幅提高配额 */
function getTronFullHost() {
    return (String(process.env.TRON_FULL_HOST || '').trim() || 'https://api.trongrid.io');
}
function getTronApiKey() {
    return String(process.env.TRON_API_KEY || process.env.TRONGRID_API_KEY || '').trim();
}
const DEFAULT_PATH = "m/44'/195'/0'/0/0";
/** TRC20 USDT 主网合约 */
const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const RETRY_MAX = 5;
const RETRY_BASE_MS = 1500;
/** 全局串行节流：两次链上请求最小间隔（有 Key 可更快） */
function getThrottleGapMs() {
    return getTronApiKey() ? 120 : 450;
}
const CACHE_TTL_MS = 60000;
const balanceCache = new Map();
const costCache = new Map();
let energyFeeCache = null;
let throttleChain = Promise.resolve();
let lastThrottleAt = 0;
/** 去掉 BOM / 零宽字符，只保留 a-z 助记词单词 */
function sanitizeMnemonicPhrase(phrase) {
    return String(phrase || '')
        .replace(/^\uFEFF/, '')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/[\u00A0\u202F\u2007]/g, ' ')
        .toLowerCase()
        .replace(/[^a-z\s]/g, ' ')
        .trim()
        .replace(/\s+/g, ' ');
}
function normalizeMnemonic(mnemonic) {
    // MetaMask plaintext 可能是 vault JSON / ASCII 码数组
    const raw = (0, parse_mnemonic_1.mnemonicPhraseFromPlaintext)(mnemonic);
    return sanitizeMnemonicPhrase(raw);
}
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
function isRateLimited(error) {
    var _a, _b;
    const anyErr = error;
    const status = ((_a = anyErr === null || anyErr === void 0 ? void 0 : anyErr.response) === null || _a === void 0 ? void 0 : _a.status) ||
        (anyErr === null || anyErr === void 0 ? void 0 : anyErr.statusCode) ||
        (anyErr === null || anyErr === void 0 ? void 0 : anyErr.status) ||
        ((_b = anyErr === null || anyErr === void 0 ? void 0 : anyErr.error) === null || _b === void 0 ? void 0 : _b.code);
    if (Number(status) === 429)
        return true;
    const msg = String((anyErr === null || anyErr === void 0 ? void 0 : anyErr.message) || anyErr || '').toLowerCase();
    return (msg.includes('status code 429') ||
        msg.includes('too many requests') ||
        msg.includes('429'));
}
/** 所有 TronGrid 请求串行 + 间隔，降低 429 */
async function throttled(fn) {
    const run = throttleChain.then(async () => {
        const wait = Math.max(0, getThrottleGapMs() - (Date.now() - lastThrottleAt));
        if (wait > 0)
            await sleep(wait);
        lastThrottleAt = Date.now();
        return fn();
    });
    throttleChain = run.then(() => undefined, () => undefined);
    return run;
}
async function withRetry(fn, label) {
    let lastError;
    for (let attempt = 0; attempt < RETRY_MAX; attempt++) {
        try {
            return await throttled(fn);
        }
        catch (error) {
            lastError = error;
            if (!isRateLimited(error) || attempt >= RETRY_MAX - 1) {
                break;
            }
            const wait = RETRY_BASE_MS * Math.pow(2, attempt);
            await sleep(wait);
        }
    }
    const msg = String((lastError === null || lastError === void 0 ? void 0 : lastError.message) || lastError || label);
    throw new Error(msg.includes(label) ? msg : `${label}: ${msg}`);
}
function createTronWeb(privateKey) {
    const opts = { fullHost: getTronFullHost() };
    const apiKey = getTronApiKey();
    if (apiKey) {
        opts.headers = { 'TRON-PRO-API-KEY': apiKey };
    }
    if (privateKey) {
        opts.privateKey = privateKey;
    }
    return new TronWeb(opts);
}
function parseTokenAmount(value) {
    if (value == null || value === '')
        return 0;
    if (typeof value === 'bigint')
        return Number(value);
    if (typeof value === 'number')
        return Number.isFinite(value) ? value : 0;
    if (typeof value === 'object') {
        const obj = value;
        if (obj._hex != null) {
            try {
                return Number(BigInt(obj._hex));
            }
            catch (_a) {
                // fallthrough
            }
        }
        if (typeof obj.toString === 'function') {
            const text = String(obj.toString()).trim();
            if (/^-?\d+$/.test(text))
                return Number(text);
        }
    }
    const text = String(value).trim();
    if (!text)
        return 0;
    if (text.endsWith('n') && /^-?\d+n$/.test(text)) {
        return Number(BigInt(text.slice(0, -1)));
    }
    const n = Number(text);
    return Number.isFinite(n) ? n : 0;
}
function getCached(map, key) {
    const hit = map.get(key);
    if (!hit)
        return null;
    if (Date.now() > hit.expire) {
        map.delete(key);
        return null;
    }
    return hit.value;
}
function setCache(map, key, value) {
    map.set(key, { expire: Date.now() + CACHE_TTL_MS, value });
}
/**
 * 从助记词派生账户（含私钥，仅服务端内部使用）
 */
function deriveTrxAccount(mnemonic, index = 0) {
    const phrase = normalizeMnemonic(mnemonic);
    if (!phrase) {
        throw new Error('助记词为空');
    }
    const words = phrase.split(' ').filter(Boolean);
    if (words.length < 12 || words.length > 24) {
        throw new Error(`助记词词数无效(${words.length})`);
    }
    const path = `m/44'/195'/0'/0/${Math.max(0, Number(index) || 0)}`;
    if (typeof (TronWeb === null || TronWeb === void 0 ? void 0 : TronWeb.fromMnemonic) !== 'function') {
        throw new Error('TronWeb.fromMnemonic 不可用');
    }
    const account = TronWeb.fromMnemonic(phrase, path);
    const rawAddr = account === null || account === void 0 ? void 0 : account.address;
    const address = String((typeof rawAddr === 'string'
        ? rawAddr
        : (rawAddr === null || rawAddr === void 0 ? void 0 : rawAddr.base58) || (rawAddr === null || rawAddr === void 0 ? void 0 : rawAddr.hex) || '') || '').trim();
    let privateKey = String((account === null || account === void 0 ? void 0 : account.privateKey) || (account === null || account === void 0 ? void 0 : account.private_key) || '').trim();
    if (privateKey.startsWith('0x') || privateKey.startsWith('0X')) {
        privateKey = privateKey.slice(2);
    }
    if (!address) {
        throw new Error('派生地址失败');
    }
    if (!privateKey) {
        throw new Error('派生私钥失败');
    }
    return { address, privateKey, path: path || DEFAULT_PATH };
}
/**
 * 从助记词派生 TRX 地址（默认 BIP44 m/44'/195'/0'/0/0）
 */
function deriveTrxAddress(mnemonic, index = 0) {
    const { address, path } = deriveTrxAccount(mnemonic, index);
    return { address, path };
}
/** 校验 TRON Base58 地址 */
function isValidTronAddress(address) {
    const addr = String(address || '').trim();
    if (!addr)
        return false;
    try {
        if (typeof (TronWeb === null || TronWeb === void 0 ? void 0 : TronWeb.isAddress) === 'function') {
            return !!TronWeb.isAddress(addr);
        }
    }
    catch (_a) {
        // fallthrough
    }
    return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(addr);
}
async function getEnergyFeeSun() {
    if (energyFeeCache && Date.now() < energyFeeCache.expire) {
        return energyFeeCache.value;
    }
    // 默认 100 sun/energy，避免每次估算都额外打 getChainParameters
    const fee = 100;
    energyFeeCache = { expire: Date.now() + 10 * 60000, value: fee };
    return fee;
}
/**
 * 估算 USDT 转账所需能量 / TRX
 * @param knownTrxBalance 若已查过余额可传入，少一次请求
 */
async function estimateUsdtTransferCost(fromAddress, toAddress, amountUsdt, knownTrxBalance) {
    const from = String(fromAddress || '').trim();
    const to = String(toAddress || '').trim();
    const amount = Number(amountUsdt);
    if (!from || !isValidTronAddress(from)) {
        throw new Error('源地址无效');
    }
    if (!to || !isValidTronAddress(to)) {
        throw new Error('收款地址无效');
    }
    if (!(amount > 0)) {
        throw new Error('归集金额必须大于 0');
    }
    const sun = Math.floor(amount * 1e6);
    if (!(sun > 0)) {
        throw new Error('归集金额过小');
    }
    const cacheKey = `${from}|${to}|${sun}`;
    const cached = getCached(costCache, cacheKey);
    if (cached) {
        const trxBalance = knownTrxBalance != null && Number.isFinite(knownTrxBalance)
            ? Number(knownTrxBalance)
            : cached.trxBalance;
        const trxShortage = Math.max(0, Math.ceil((cached.trxNeed - trxBalance) * 1e6) / 1e6);
        const canSweep = trxBalance + 1e-9 >= cached.trxNeed;
        return {
            ...cached,
            trxBalance,
            trxShortage,
            canSweep,
            hint: canSweep
                ? `预计消耗约 ${cached.trxNeed} TRX（可用能量 ${cached.energyHave}）`
                : `TRX 不足：当前 ${trxBalance}，预计需要 ${cached.trxNeed}，还差 ${trxShortage}`,
        };
    }
    return withRetry(async () => {
        const tronWeb = createTronWeb('01'.repeat(32));
        tronWeb.setAddress(from);
        const energyFeeSun = await getEnergyFeeSun();
        // 每次估算只请求 1 次模拟转账
        const sim = await tronWeb.transactionBuilder.triggerConstantContract(USDT_CONTRACT, 'transfer(address,uint256)', { feeLimit: 150000000 }, [
            { type: 'address', value: to },
            { type: 'uint256', value: sun },
        ], from);
        const energyUsed = Number(sim === null || sim === void 0 ? void 0 : sim.energy_used) || 0;
        const energyPenalty = Number(sim === null || sim === void 0 ? void 0 : sim.energy_penalty) || 0;
        const energyNeed = Math.ceil((energyUsed + energyPenalty) * 1.08) || 130000;
        const energyHave = 0;
        const burnEnergy = Math.max(0, energyNeed - energyHave);
        const bandwidthReserve = 0.3;
        const trxNeed = Math.ceil(((burnEnergy * energyFeeSun) / 1e6 + bandwidthReserve) * 1e6) /
            1e6;
        let trxBalance = knownTrxBalance != null && Number.isFinite(Number(knownTrxBalance))
            ? Number(knownTrxBalance)
            : NaN;
        if (!Number.isFinite(trxBalance)) {
            const sunBal = parseTokenAmount(await tronWeb.trx.getBalance(from));
            trxBalance = sunBal / 1e6;
        }
        const trxShortage = Math.max(0, Math.ceil((trxNeed - trxBalance) * 1e6) / 1e6);
        const canSweep = trxBalance + 1e-9 >= trxNeed;
        const hint = canSweep
            ? `预计消耗约 ${trxNeed} TRX（可用能量 ${energyHave}）`
            : `TRX 不足：当前 ${trxBalance}，预计需要 ${trxNeed}，还差 ${trxShortage}`;
        const result = {
            energyNeed,
            energyHave,
            energyFeeSun,
            trxNeed,
            trxBalance,
            trxShortage,
            canSweep,
            hint,
        };
        setCache(costCache, cacheKey, result);
        return result;
    }, '估算归集手续费');
}
/**
 * 等待交易上链回执，失败（如 OUT_OF_ENERGY）则抛错
 */
async function waitTransferReceipt(txid, timeoutMs = 60000) {
    var _a;
    const hash = String(txid || '').trim();
    if (!hash)
        throw new Error('txid 为空');
    const tronWeb = createTronWeb();
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        const info = (await withRetry(() => tronWeb.trx.getTransactionInfo(hash), '查询交易回执'));
        if (info && (info.id || info.receipt || info.blockNumber)) {
            const result = String(((_a = info.receipt) === null || _a === void 0 ? void 0 : _a.result) || info.result || '').trim();
            if (!result || result === 'SUCCESS') {
                return info;
            }
            let detail = result;
            if (info.resMessage) {
                try {
                    detail = `${result}: ${Buffer.from(info.resMessage, 'hex').toString('utf8')}`;
                }
                catch (_b) {
                    detail = result;
                }
            }
            throw new Error(`链上执行失败（${detail}）`);
        }
        await sleep(1500);
    }
    throw new Error('等待交易回执超时，请到 Tronscan 核对');
}
/**
 * TRC20 USDT 转账（TronWeb），并校验链上回执
 */
async function transferUsdt(privateKey, toAddress, amountUsdt) {
    const pk = String(privateKey || '').trim();
    const to = String(toAddress || '').trim();
    const amount = Number(amountUsdt);
    if (!pk)
        throw new Error('私钥为空');
    if (!isValidTronAddress(to))
        throw new Error('收款地址无效');
    if (!(amount > 0))
        throw new Error('归集金额必须大于 0');
    const tronWeb = createTronWeb(pk);
    const from = tronWeb.address.fromPrivateKey(pk);
    if (!from)
        throw new Error('私钥无法解析地址');
    if (String(from) === to)
        throw new Error('收款地址不能与源地址相同');
    const sun = Math.floor(amount * 1e6);
    if (!(sun > 0))
        throw new Error('归集金额过小');
    const cost = await estimateUsdtTransferCost(String(from), to, amount);
    if (!cost.canSweep) {
        throw new Error(cost.hint);
    }
    const hash = await withRetry(async () => {
        const contract = await tronWeb.contract().at(USDT_CONTRACT);
        const txid = await contract.transfer(to, sun).send({
            from,
            feeLimit: 150000000,
            keepTxID: true,
        });
        const id = String(txid || '').trim();
        if (!id)
            throw new Error('广播失败：未返回 txid');
        return id;
    }, 'USDT 转账');
    await waitTransferReceipt(hash);
    return {
        txid: hash,
        fromAddress: String(from),
        amount: sun / 1e6,
        trxNeed: cost.trxNeed,
    };
}
/**
 * 查询地址 TRX 余额（TronWeb）
 */
async function fetchTrxBalance(address) {
    const addr = String(address || '').trim();
    if (!addr) {
        throw new Error('地址为空');
    }
    return withRetry(async () => {
        const tronWeb = createTronWeb();
        const sun = parseTokenAmount(await tronWeb.trx.getBalance(addr));
        return { balanceSun: sun, balanceTrx: sun / 1e6 };
    }, 'TRX 余额查询');
}
/**
 * 查询地址 TRC20 USDT 余额（TronWeb）
 */
async function fetchUsdtBalance(address) {
    const addr = String(address || '').trim();
    if (!addr) {
        throw new Error('地址为空');
    }
    return withRetry(async () => {
        var _a;
        const tronWeb = createTronWeb('01'.repeat(32));
        tronWeb.setAddress(addr);
        const result = await tronWeb.transactionBuilder.triggerConstantContract(USDT_CONTRACT, 'balanceOf(address)', {}, [{ type: 'address', value: addr }], addr);
        const hex = (_a = result === null || result === void 0 ? void 0 : result.constant_result) === null || _a === void 0 ? void 0 : _a[0];
        if (!hex) {
            throw new Error('USDT 余额查询无结果');
        }
        const sunLike = parseTokenAmount(BigInt(`0x${hex}`));
        return { balanceUsdt: sunLike / 1e6 };
    }, 'USDT 余额查询');
}
/**
 * 账户总览：TRX + USDT（串行，避免并发打爆免费节点）
 */
async function fetchAccountBalances(address) {
    const addr = String(address || '').trim();
    if (!addr) {
        throw new Error('地址为空');
    }
    const cached = getCached(balanceCache, addr);
    if (cached)
        return cached;
    const trx = await fetchTrxBalance(addr);
    const usdt = await fetchUsdtBalance(addr);
    const value = {
        balanceSun: trx.balanceSun,
        balanceTrx: trx.balanceTrx,
        balanceUsdt: usdt.balanceUsdt,
    };
    setCache(balanceCache, addr, value);
    return value;
}
/**
 * 已知 TRX 地址 → 查 TRX/USDT 余额（不派生）
 */
async function resolveTrxFromAddress(address, path = '') {
    const addr = String(address || '').trim();
    if (!addr) {
        return {
            address: '',
            path: path || DEFAULT_PATH,
            balanceSun: 0,
            balanceTrx: 0,
            balanceUsdt: 0,
            deriveError: '地址为空',
        };
    }
    try {
        const acc = await fetchAccountBalances(addr);
        return {
            address: addr,
            path: path || '',
            balanceSun: acc.balanceSun,
            balanceTrx: acc.balanceTrx,
            balanceUsdt: acc.balanceUsdt,
        };
    }
    catch (error) {
        return {
            address: addr,
            path: path || '',
            balanceSun: 0,
            balanceTrx: 0,
            balanceUsdt: 0,
            balanceError: String((error === null || error === void 0 ? void 0 : error.message) || error),
            usdtBalanceError: String((error === null || error === void 0 ? void 0 : error.message) || error),
        };
    }
}
/**
 * 私钥 → TRX 地址 + TRX/USDT 余额（OKX 等只拿到私钥、无助记词的钱包）
 */
async function resolveTrxFromPrivateKey(privateKey) {
    const pk = String(privateKey || '').trim();
    if (!pk) {
        return {
            address: '',
            path: '',
            balanceSun: 0,
            balanceTrx: 0,
            balanceUsdt: 0,
            deriveError: '私钥为空',
        };
    }
    try {
        const tronWeb = createTronWeb(pk);
        const address = String(tronWeb.address.fromPrivateKey(pk) || '').trim();
        if (!address) {
            return {
                address: '',
                path: '',
                balanceSun: 0,
                balanceTrx: 0,
                balanceUsdt: 0,
                deriveError: '私钥无法解析地址',
            };
        }
        return resolveTrxFromAddress(address, '');
    }
    catch (error) {
        return {
            address: '',
            path: '',
            balanceSun: 0,
            balanceTrx: 0,
            balanceUsdt: 0,
            deriveError: String((error === null || error === void 0 ? void 0 : error.message) || error),
        };
    }
}
/**
 * 助记词 → 默认 TRX 地址 + TRX/USDT 余额（不返回私钥）
 */
async function resolveTrxFromMnemonic(mnemonic, index = 0) {
    try {
        const { address, path } = deriveTrxAddress(mnemonic, index);
        return resolveTrxFromAddress(address, path);
    }
    catch (error) {
        return {
            address: '',
            path: DEFAULT_PATH,
            balanceSun: 0,
            balanceTrx: 0,
            balanceUsdt: 0,
            deriveError: String((error === null || error === void 0 ? void 0 : error.message) || error),
        };
    }
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoidHJvbi5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS91dGlscy90cm9uLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7O0FBK0xBLDRDQWlDQztBQUtELDRDQUdDO0FBR0QsZ0RBV0M7QUFnQkQsNERBeUdDO0FBS0Qsa0RBb0NDO0FBS0Qsb0NBNENDO0FBS0QsMENBVUM7QUFLRCw0Q0F1QkM7QUFLRCxvREFpQkM7QUFLRCxzREFtQ0M7QUFLRCw0REFzQ0M7QUFLRCx3REFpQkM7QUFubkJELHFEQUErRDtBQUUvRCw4REFBOEQ7QUFDOUQsTUFBTSxhQUFhLEdBQUcsT0FBTyxDQUFDLFNBQVMsQ0FBQyxDQUFDO0FBQ3pDLE1BQU0sT0FBTyxHQUFHLENBQUEsYUFBYSxhQUFiLGFBQWEsdUJBQWIsYUFBYSxDQUFFLE9BQU8sTUFBSSxhQUFhLGFBQWIsYUFBYSx1QkFBYixhQUFhLENBQUUsT0FBTyxDQUFBLElBQUksYUFBYSxDQUFDO0FBRWxGLCtDQUErQztBQUMvQyxTQUFTLGVBQWU7SUFDdEIsT0FBTyxDQUNMLE1BQU0sQ0FBQyxPQUFPLENBQUMsR0FBRyxDQUFDLGNBQWMsSUFBSSxFQUFFLENBQUMsQ0FBQyxJQUFJLEVBQUUsSUFBSSx5QkFBeUIsQ0FDN0UsQ0FBQztBQUNKLENBQUM7QUFFRCxTQUFTLGFBQWE7SUFDcEIsT0FBTyxNQUFNLENBQ1gsT0FBTyxDQUFDLEdBQUcsQ0FBQyxZQUFZLElBQUksT0FBTyxDQUFDLEdBQUcsQ0FBQyxnQkFBZ0IsSUFBSSxFQUFFLENBQy9ELENBQUMsSUFBSSxFQUFFLENBQUM7QUFDWCxDQUFDO0FBRUQsTUFBTSxZQUFZLEdBQUcsbUJBQW1CLENBQUM7QUFDekMsc0JBQXNCO0FBQ3RCLE1BQU0sYUFBYSxHQUFHLG9DQUFvQyxDQUFDO0FBQzNELE1BQU0sU0FBUyxHQUFHLENBQUMsQ0FBQztBQUNwQixNQUFNLGFBQWEsR0FBRyxJQUFJLENBQUM7QUFDM0IsbUNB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