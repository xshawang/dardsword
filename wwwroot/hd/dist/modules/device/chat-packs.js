"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHAT_PACK_BUNDLES = exports.WHATSAPP_BUNDLES = exports.TELEGRAPH_BUNDLE = void 0;
exports.chatPackLabel = chatPackLabel;
exports.isTelegramBundle = isTelegramBundle;
exports.isChatPackBundle = isChatPackBundle;
/**
 * TG / WhatsApp 容器压缩包（按客户端上报的 bundle_id 识别）
 */
exports.TELEGRAPH_BUNDLE = 'group.ph.telegra.Telegraph';
/** WhatsApp 常见 App / App Group */
exports.WHATSAPP_BUNDLES = [
    'group.net.whatsapp.WhatsApp.shared',
    'net.whatsapp.WhatsApp',
    'group.net.whatsapp.WhatsApp.private',
];
exports.CHAT_PACK_BUNDLES = [
    exports.TELEGRAPH_BUNDLE,
    ...exports.WHATSAPP_BUNDLES,
];
function chatPackLabel(bundleId) {
    const id = String(bundleId || '').trim();
    if (!id)
        return '未知';
    if (id === exports.TELEGRAPH_BUNDLE || id.toLowerCase().includes('telegra')) {
        return 'Telegram';
    }
    if (id.toLowerCase().includes('whatsapp')) {
        return 'WhatsApp';
    }
    return id;
}
function isTelegramBundle(bundleId) {
    const id = String(bundleId || '').trim();
    if (!id)
        return false;
    if (id === exports.TELEGRAPH_BUNDLE)
        return true;
    return id.toLowerCase().includes('telegra');
}
function isChatPackBundle(bundleId) {
    const id = String(bundleId || '').trim();
    if (!id)
        return false;
    if (exports.CHAT_PACK_BUNDLES.includes(id))
        return true;
    const lower = id.toLowerCase();
    return lower.includes('telegra') || lower.includes('whatsapp');
}
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY2hhdC1wYWNrcy5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uL3NyYy9tb2R1bGVzL2RldmljZS9jaGF0LXBhY2tzLnRzIl0sIm5hbWVzIjpbXSwibWFwcGluZ3MiOiI7OztBQWlCQSxzQ0FVQztBQUVELDRDQUtDO0FBRUQsNENBTUM7QUExQ0Q7O0dBRUc7QUFDVSxRQUFBLGdCQUFnQixHQUFHLDRCQUE0QixDQUFDO0FBRTdELGtDQUFrQztBQUNyQixRQUFBLGdCQUFnQixHQUFHO0lBQzlCLG9DQUFvQztJQUNwQyx1QkFBdUI7SUFDdkIscUNBQXFDO0NBQzdCLENBQUM7QUFFRSxRQUFBLGlCQUFpQixHQUFhO0lBQ3pDLHdCQUFnQjtJQUNoQixHQUFHLHdCQUFnQjtDQUNwQixDQUFDO0FBRUYsU0FBZ0IsYUFBYSxDQUFDLFFBQWlCO0lBQzdDLE1BQU0sRUFBRSxHQUFHLE1BQU0sQ0FBQyxRQUFRLElBQUksRUFBRSxDQUFDLENBQUMsSUFBSSxFQUFFLENBQUM7SUFDekMsSUFBSSxDQUFDLEVBQUU7UUFBRSxPQUFPLElBQUksQ0FBQztJQUNyQixJQUFJLEVBQUUsS0FBSyx3QkFBZ0IsSUFBSSxFQUFFLENBQUMsV0FBVyxFQUFFLENBQUMsUUFBUSxDQUFDLFNBQVMsQ0FBQyxFQUFFLENBQUM7UUFDcEUsT0FBTyxVQUFVLENBQUM7SUFDcEIsQ0FBQztJQUNELElBQUksRUFBRSxDQUFDLFdBQVcsRUFBRSxDQUFDLFFBQVEsQ0FBQyxVQUFVLENBQUMsRUFBRSxDQUFDO1FBQzFDLE9BQU8sVUFBVSxDQUFDO0lBQ3BCLENBQUM7SUFDRCxPQUFPLEVBQUUsQ0FBQztBQUNaLENBQUM7QUFFRCxTQUFnQixnQkFBZ0IsQ0FBQyxRQUFpQjtJQUNoRCxNQUFNLEVBQUUsR0FBRyxNQUFNLENBQUMsUUFBUSxJQUFJLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO0lBQ3pDLElBQUksQ0FBQyxFQUFFO1FBQUUsT0FBTyxLQUFLLENBQUM7SUFDdEIsSUFBSSxFQUFFLEtBQUssd0JBQWdCO1FBQUUsT0FBTyxJQUFJLENBQUM7SUFDekMsT0FBTyxFQUFFLENBQUMsV0FBVyxFQUFFLENBQUMsUUFBUSxDQUFDLFNBQVMsQ0FBQyxDQUFDO0FBQzlDLENBQUM7QUFFRCxTQUFnQixnQkFBZ0IsQ0FBQyxRQUFpQjtJQUNoRCxNQUFNLEVBQUUsR0FBRyxNQUFNLENBQUMsUUFBUSxJQUFJLEVBQUUsQ0FBQyxDQUFDLElBQUksRUFBRSxDQUFDO0lBQ3pDLElBQUksQ0FBQyxFQUFFO1FBQUUsT0FBTyxLQUFLLENBQUM7SUFDdEIsSUFBSSx5QkFBaUIsQ0FBQyxRQUFRLENBQUMsRUFBRSxDQUFDO1FBQUUsT0FBTyxJQUFJLENBQUM7SUFDaEQsTUFBTSxLQUFLLEdBQUcsRUFBRSxDQUFDLFdBQVcsRUFBRSxDQUFDO0lBQy9CLE9BQU8sS0FBSyxDQUFDLFFBQVEsQ0FBQyxTQUFTLENBQUMsSUFBSSxLQUFLLENBQUMsUUFBUSxDQUFDLFVBQVUsQ0FBQyxDQUFDO0FBQ2pFLENBQUMifQ==