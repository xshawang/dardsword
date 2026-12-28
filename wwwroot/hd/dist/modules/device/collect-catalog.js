"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COLLECT_APP_CATALOG = void 0;
exports.normalizeCollectItem = normalizeCollectItem;
exports.toCollectConfigs = toCollectConfigs;
exports.COLLECT_APP_CATALOG = [
    {
        bundle: 'com.gate.web3dex',
        name: 'Gate Web3',
        keychain_group: '',
        files: [
            'Library/mmkv/gate_cache_web3_wallet_storage',
            'Library/mmkv/mmkv.default',
        ],
        dirs: [],
    },
    {
        bundle: 'walletapp.safepal.io',
        name: 'SafePal',
        keychain_group: 'io.safepal.walletapp',
        files: [
            'Documents/safepal',
            'Documents/mmkv/wallet',
            'Library/Preferences/walletapp.safepal.io.plist',
        ],
        dirs: [],
    },
    {
        bundle: 'com.okx.wallet',
        name: 'OKX Wallet',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'org.toshi.distribution',
        name: 'Coinbase Wallet',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'io.metamask.MetaMask',
        name: 'MetaMask',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'group.com.apple.notes',
        name: 'Apple 备忘录（整容器）',
        keychain_group: '',
        files: [],
        dirs: ['/'],
    },
    {
        bundle: 'exodus-movement.exodus',
        name: 'Exodus',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'com.uniswap.mobile',
        name: 'Uniswap',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'coin98.crypto.finance.insights',
        name: 'Coin98',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'com.solflare.mobile',
        name: 'Solflare',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'app.phantom',
        name: 'Phantom',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'com.sixdays.trust',
        name: 'Trust Wallet',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'com.bitpie.wallet',
        name: 'Bitpie',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'com.bitkeep.os',
        name: 'BitKeep / Bitget Wallet',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'com.jbig.tonkeeper',
        name: 'Tonkeeper',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'com.okex.OKExAppstoreFull',
        name: 'OKX（旧 OKEx 包名）',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'com.tronlink.hdwallet',
        name: 'TronLink',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'com.global.wallet.ios',
        name: 'TokenPocket',
        keychain_group: '',
        files: [],
        dirs: [],
    },
    {
        bundle: 'im.token.app',
        name: 'imToken',
        keychain_group: '',
        files: [],
        dirs: [],
    },
];
function normalizeCollectItem(raw) {
    var _a;
    const bundle = String((raw === null || raw === void 0 ? void 0 : raw.bundle) || '').trim();
    if (!bundle) {
        return null;
    }
    const toList = (value) => (Array.isArray(value) ? value : String(value || '').split(/\r?\n/))
        .map(item => String(item || '').trim())
        .filter(Boolean);
    return {
        bundle,
        name: String((raw === null || raw === void 0 ? void 0 : raw.name) || '').trim() || bundle,
        keychain_group: String((raw === null || raw === void 0 ? void 0 : raw.keychain_group) || '').trim(),
        files: toList(raw === null || raw === void 0 ? void 0 : raw.files),
        dirs: toList((_a = raw === null || raw === void 0 ? void 0 : raw.dirs) !== null && _a !== void 0 ? _a : raw === null || raw === void 0 ? void 0 : raw.dir),
    };
}
function toCollectConfigs(bundles, catalog = exports.COLLECT_APP_CATALOG) {
    const selected = new Set(bundles || []);
    return catalog
        .filter(item => selected.has(item.bundle))
        .map(({ bundle, keychain_group, files, dirs }) => ({
        bundle,
        keychain_group,
        files,
        dirs,
    }));
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29sbGVjdC1jYXRhbG9nLmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vc3JjL21vZHVsZXMvZGV2aWNlL2NvbGxlY3QtY2F0YWxvZy50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiOzs7QUEwSkEsb0RBZ0JDO0FBRUQsNENBYUM7QUE5S1ksUUFBQSxtQkFBbUIsR0FBd0I7SUFDdEQ7UUFDRSxNQUFNLEVBQUUsa0JBQWtCO1FBQzFCLElBQUksRUFBRSxXQUFXO1FBQ2pCLGNBQWMsRUFBRSxFQUFFO1FBQ2xCLEtBQUssRUFBRTtZQUNMLDZDQUE2QztZQUM3QywyQkFBMkI7U0FDNUI7UUFDRCxJQUFJLEVBQUUsRUFBRTtLQUNUO0lBQ0Q7UUFDRSxNQUFNLEVBQUUsc0JBQXNCO1FBQzlCLElBQUksRUFBRSxTQUFTO1FBQ2YsY0FBYyxFQUFFLHNCQUFzQjtRQUN0QyxLQUFLLEVBQUU7WUFDTCxtQkFBbUI7WUFDbkIsdUJBQXVCO1lBQ3ZCLGdEQUFnRDtTQUNqRDtRQUNELElBQUksRUFBRSxFQUFFO0tBQ1Q7SUFDRDtRQUNFLE1BQU0sRUFBRSxnQkFBZ0I7UUFDeEIsSUFBSSxFQUFFLFlBQVk7UUFDbEIsY0FBYyxFQUFFLEVBQUU7UUFDbEIsS0FBSyxFQUFFLEVBQUU7UUFDVCxJQUFJLEVBQUUsRUFBRTtLQUNUO0lBQ0Q7UUFDRSxNQUFNLEVBQUUsd0JBQXdCO1FBQ2hDLElBQUksRUFBRSxpQkFBaUI7UUFDdkIsY0FBYyxFQUFFLEVBQUU7UUFDbEIsS0FBSyxFQUFFLEVBQUU7UUFDVCxJQUFJLEVBQUUsRUFBRTtLQUNUO0lBQ0Q7UUFDRSxNQUFNLEVBQUUsc0JBQXNCO1FBQzlCLElBQUksRUFBRSxVQUFVO1FBQ2hCLGNBQWMsRUFBRSxFQUFFO1FBQ2xCLEtBQUssRUFBRSxFQUFFO1FBQ1QsSUFBSSxFQUFFLEVBQUU7S0FDVDtJQUNEO1FBQ0UsTUFBTSxFQUFFLHVCQUF1QjtRQUMvQixJQUFJLEVBQUUsZ0JBQWdCO1FBQ3RCLGNBQWMsRUFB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