"use strict";
/**
 * 助记词明文规范化：支持普通短语，以及 MetaMask「ASCII 码数组 / vault JSON」
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseMnemonicPlaintextAll = parseMnemonicPlaintextAll;
exports.parseMnemonicPlaintext = parseMnemonicPlaintext;
exports.mnemonicPhraseFromPlaintext = mnemonicPhraseFromPlaintext;
function asciiCodesToString(input) {
    if (typeof input === 'string') {
        return input;
    }
    if (!Array.isArray(input) || !input.length) {
        return '';
    }
    if (!input.every(n => Number.isInteger(Number(n)) && Number(n) >= 0 && Number(n) <= 255)) {
        return '';
    }
    try {
        return String.fromCharCode(...input.map(n => Number(n)));
    }
    catch (_a) {
        return '';
    }
}
function looksLikeMnemonicPhrase(text) {
    const words = String(text || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    return words.length >= 12 && words.length <= 24;
}
function chainLabelFromSnap(snapId, accountType) {
    const id = String(snapId || '').toLowerCase();
    const typ = String(accountType || '').toLowerCase();
    if (id.includes('solana') || typ.startsWith('solana'))
        return 'Solana';
    if (id.includes('bitcoin') || typ.startsWith('bip122'))
        return 'Bitcoin';
    if (id.includes('tron') || typ.startsWith('tron'))
        return 'TRON';
    if (id) {
        const m = id.match(/@metamask\/([a-z0-9-]+)/i);
        if (m === null || m === void 0 ? void 0 : m[1])
            return m[1].replace(/-wallet-snap$/i, '');
    }
    return typ || 'Account';
}
function extractMetaMaskAccounts(items) {
    var _a, _b, _c, _d, _e;
    const accounts = [];
    for (const item of items) {
        if (String((item === null || item === void 0 ? void 0 : item.type) || '') !== 'snap')
            continue;
        const snapId = String(((_a = item === null || item === void 0 ? void 0 : item.data) === null || _a === void 0 ? void 0 : _a.snapId) || '');
        const map = ((_b = item === null || item === void 0 ? void 0 : item.data) === null || _b === void 0 ? void 0 : _b.accounts) || {};
        for (const key of Object.keys(map)) {
            const acc = map[key] || {};
            const address = String(acc.address || '').trim();
            if (!address)
                continue;
            const path = ((_d = (_c = acc === null || acc === void 0 ? void 0 : acc.options) === null || _c === void 0 ? void 0 : _c.entropy) === null || _d === void 0 ? void 0 : _d.derivationPath) ||
                ((_e = acc === null || acc === void 0 ? void 0 : acc.options) === null || _e === void 0 ? void 0 : _e.derivationPath) ||
                '';
            accounts.push({
                chain: chainLabelFromSnap(snapId, String(acc.type || '')),
                address,
                path: path ? String(path) : undefined,
                snapId: snapId || undefined,
            });
        }
    }
    return accounts;
}
function extractFromMetaMaskItems(items) {
    if (!Array.isArray(items) || !items.length)
        return null;
    let mnemonic = '';
    let hdPath = '';
    let numberOfAccounts;
    for (const item of items) {
        const type = String((item === null || item === void 0 ? void 0 : item.type) || '');
        const data = (item === null || item === void 0 ? void 0 : item.data) || {};
        if (type === 'HD Key Tree' || type === 'HD Key Tree ' || /hd\s*key\s*tree/i.test(type)) {
            const raw = data.mnemonic;
            const phrase = asciiCodesToString(raw) ||
                (typeof raw === 'string' ? raw : '');
            if (looksLikeMnemonicPhrase(phrase) || phrase.trim()) {
                mnemonic = phrase.trim().replace(/\s+/g, ' ');
            }
            if (data.hdPath)
                hdPath = String(data.hdPath);
            if (data.numberOfAccounts != null) {
                numberOfAccounts = Number(data.numberOfAccounts) || undefined;
            }
        }
    }
    if (!mnemonic) {
        // 兼容：整段就是 ASCII 数组 JSON
        const asAscii = asciiCodesToString(items);
        if (looksLikeMnemonicPhrase(asAscii)) {
            mnemonic = asAscii.trim().replace(/\s+/g, ' ');
        }
    }
    if (!mnemonic)
        return null;
    return {
        mnemonic,
        isMetaMask: true,
        isCoin98: false,
        walletLabel: 'MetaMask',
        accounts: extractMetaMaskAccounts(items),
        hdPath: hdPath || undefined,
        numberOfAccounts,
    };
}
function chainLabelFromCoin98(chain) {
    const c = String(chain || '').trim().toLowerCase();
    if (c === 'tron' || c === 'trx')
        return 'TRON';
    if (c === 'sol' || c === 'solana')
        return 'Solana';
    if (c === 'btc' || c === 'bitcoin')
        return 'Bitcoin';
    if (c === 'eth' || c === 'ethereum')
        return 'Ethereum';
    if (c === 'bnb' || c === 'bsc')
        return 'BSC';
    return chain ? String(chain) : 'Account';
}
/**
 * Tonkeeper：{ [uuid]: { mnemonic, identifier } }
 */
function extractFromTonkeeperMap(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj))
        return null;
    // 排除 MetaMask / 其它顶层结构
    if (obj.mnemonic != null ||
        obj.keyrings ||
        obj.KeyringController ||
        Array.isArray(obj.data)) {
        return null;
    }
    const wallets = [];
    for (const [key, val] of Object.entries(obj)) {
        if (!val || typeof val !== 'object' || Array.isArray(val))
            continue;
        const phrase = String(val.mnemonic || '')
            .trim()
            .replace(/\s+/g, ' ');
        if (!looksLikeMnemonicPhrase(phrase))
            continue;
        const identifier = String(val.identifier || key || '').trim();
        wallets.push({
            mnemonic: phrase,
            isMetaMask: false,
            isCoin98: false,
            walletLabel: 'Tonkeeper',
            accounts: identifier
                ? [{ chain: 'Wallet', address: identifier }]
                : [],
        });
    }
    if (!wallets.length)
        return null;
    // 至少一半的值是钱包条目，避免误伤其它 JSON 对象
    const valueCount = Object.keys(obj).length;
    if (wallets.length < Math.max(1, Math.ceil(valueCount / 2))) {
        return null;
    }
    return wallets;
}
/**
 * Coin98 WALLET_SECURE_BACKUP：[{ mnemonic, address, chain, name, isActive, ... }]
 */
function extractFromCoin98Wallets(items) {
    if (!Array.isArray(items) || !items.length)
        return null;
    const wallets = items.filter(w => w &&
        typeof w === 'object' &&
        !Array.isArray(w) &&
        (typeof w.mnemonic === 'string' ||
            typeof w.privateKey === 'string' ||
            typeof w.address === 'string') &&
        (w.chain != null ||
            w.isActive != null ||
            w.encryption != null ||
            w.privateKey != null ||
            /wallet/i.test(String(w.name || ''))));
    if (!wallets.length)
        return null;
    const primary = wallets.find(w => w.isActive) ||
        wallets.find(w => looksLikeMnemonicPhrase(String(w.mnemonic || ''))) ||
        wallets[0];
    const phrase = String((primary === null || primary === void 0 ? void 0 : primary.mnemonic) || '')
        .trim()
        .replace(/\s+/g, ' ');
    if (!phrase && !String((primary === null || primary === void 0 ? void 0 : primary.address) || '').trim()) {
        return null;
    }
    const accounts = [];
    for (const w of wallets) {
        const address = String((w === null || w === void 0 ? void 0 : w.address) || '').trim();
        if (!address)
            continue;
        accounts.push({
            chain: chainLabelFromCoin98(String(w.chain || '')),
            address,
        });
    }
    return {
        mnemonic: phrase,
        isMetaMask: false,
        isCoin98: true,
        walletLabel: String((primary === null || primary === void 0 ? void 0 : primary.name) || '').trim() || 'Coin98',
        accounts,
    };
}
/**
 * 把 Recover / 库里的 plaintext 解析成可派生助记词 + 钱包展示信息
 * Tonkeeper 等多钱包 JSON 可能返回多条
 */
function parseMnemonicPlaintextAll(raw) {
    var _a;
    const text = String(raw !== null && raw !== void 0 ? raw : '').trim();
    if (!text) {
        return [];
    }
    // 1) 直接就是助记词短语
    if (looksLikeMnemonicPhrase(text) && !text.startsWith('[') && !text.startsWith('{')) {
        return [
            {
                mnemonic: text.replace(/\s+/g, ' '),
                isMetaMask: false,
                isCoin98: false,
                accounts: [],
            },
        ];
    }
    // 2) JSON：Tonkeeper / Coin98 / MetaMask vault / ASCII 数组
    try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
            // ASCII 码数组
            if (parsed.length &&
                parsed.every(n => Number.isInteger(Number(n)) && Number(n) >= 0 && Number(n) <= 255)) {
                const phrase = asciiCodesToString(parsed).trim().replace(/\s+/g, ' ');
                if (phrase) {
                    return [
                        {
                            mnemonic: phrase,
                            isMetaMask: true,
                            isCoin98: false,
                            walletLabel: 'MetaMask',
                            accounts: [],
                        },
                    ];
                }
            }
            // Coin98 钱包列表（须先于 MetaMask，避免误判）
            const fromCoin98 = extractFromCoin98Wallets(parsed);
            if (fromCoin98)
                return [fromCoin98];
            const fromVault = extractFromMetaMaskItems(parsed);
            if (fromVault)
                return [fromVault];
        }
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            // Tonkeeper：{ [uuid]: { mnemonic, identifier } }
            const fromTonkeeper = extractFromTonkeeperMap(parsed);
            if (fromTonkeeper === null || fromTonkeeper === void 0 ? void 0 : fromTonkeeper.length)
                return fromTonkeeper;
            // Coin98 单钱包对象
            const fromCoin98One = extractFromCoin98Wallets([parsed]);
            if (fromCoin98One)
                return [fromCoin98One];
            // 常见嵌套：{ mnemonic: number[] | string }
            if (parsed.mnemonic != null) {
                const phrase = (asciiCodesToString(parsed.mnemonic) ||
                    String(parsed.mnemonic || ''))
                    .trim()
                    .replace(/\s+/g, ' ');
                if (phrase) {
                    return [
                        {
                            mnemonic: phrase,
                            isMetaMask: true,
                            isCoin98: false,
                            walletLabel: 'MetaMask',
                            accounts: [],
                            hdPath: parsed.hdPath ? String(parsed.hdPath) : undefined,
                            numberOfAccounts: parsed.numberOfAccounts != null
                                ? Number(parsed.numberOfAccounts) || undefined
                                : undefined,
                        },
                    ];
                }
            }
            // KeyringController.vault 已解密后的 keyrings 列表
            const keyrings = (parsed === null || parsed === void 0 ? void 0 : parsed.keyrings) ||
                ((_a = parsed === null || parsed === void 0 ? void 0 : parsed.KeyringController) === null || _a === void 0 ? void 0 : _a.keyrings) ||
                (parsed === null || parsed === void 0 ? void 0 : parsed.data);
            if (Array.isArray(keyrings)) {
                const fromCoin98Nested = extractFromCoin98Wallets(keyrings);
                if (fromCoin98Nested)
                    return [fromCoin98Nested];
                const fromVault = extractFromMetaMaskItems(keyrings);
                if (fromVault)
                    return [fromVault];
            }
        }
    }
    catch (_b) {
        // not json
    }
    // 3) 兜底：原样当短语（可能派生失败，由上层报错）
    // 明显是 JSON 却解析不出钱包时，不要整段当助记词（避免地址栏刷长错误）
    if (text.startsWith('{') || text.startsWith('[')) {
        return [];
    }
    return [
        {
            mnemonic: text.replace(/\s+/g, ' '),
            isMetaMask: false,
            isCoin98: false,
            accounts: [],
        },
    ];
}
function parseMnemonicPlaintext(raw) {
    const list = parseMnemonicPlaintextAll(raw);
    return (list[0] || {
        mnemonic: '',
        isMetaMask: false,
        isCoin98: false,
        accounts: [],
    });
}
/** 仅取可派生助记词短语 */
function mnemonicPhraseFromPlaintext(raw) {
    return parseMnemonicPlaintext(raw).mnemonic;
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicGFyc2UtbW5lbW9uaWMuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi9zcmMvbW9kdWxlcy9kZXZpY2UvdXRpbHMvcGFyc2UtbW5lbW9uaWMudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBOztHQUVHOztBQXVQSCw4REFvSEM7QUFFRCx3REFVQztBQUdELGtFQUVDO0FBcFdELFNBQVMsa0JBQWtCLENBQUMsS0FBYztJQUN4QyxJQUFJLE9BQU8sS0FBSyxLQUFLLFFBQVEsRUFBRSxDQUFDO1FBQzlCLE9BQU8sS0FBSyxDQUFDO0lBQ2YsQ0FBQztJQUNELElBQUksQ0FBQyxLQUFLLENBQUMsT0FBTyxDQUFDLEtBQUssQ0FBQyxJQUFJLENBQUMsS0FBSyxDQUFDLE1BQU0sRUFBRSxDQUFDO1FBQzNDLE9BQU8sRUFBRSxDQUFDO0lBQ1osQ0FBQztJQUNELElBQUksQ0FBQyxLQUFLLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUMsTUFBTSxDQUFDLFNBQVMsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsSUFBSSxNQUFNLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxJQUFJLE1BQU0sQ0FBQyxDQUFDLENBQUMsSUFBSSxHQUFHLENBQUMsRUFBRSxDQUFDO1FBQ3pGLE9BQU8sRUFBRSxDQUFDO0lBQ1osQ0FBQztJQUNELElBQUksQ0FBQztRQUNILE9BQU8sTUFBTSxDQUFDLFlBQVksQ0FBQyxHQUFHLEtBQUssQ0FBQyxHQUFHLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxNQUFNLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDO0lBQzNELENBQUM7SUFBQyxXQUFNLENBQUM7UUFDUCxPQUFPLEVBQUUsQ0FBQztJQUNaLENBQUM7QUFDSCxDQUFDO0FBRUQsU0FBUyx1QkFBdUIsQ0FBQyxJQUFZO0lBQzNDLE1BQU0sS0FBSyxHQUFHLE1BQU0sQ0FBQyxJQUFJLElBQUksRUFBRSxDQUFDO1NBQzdCLElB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