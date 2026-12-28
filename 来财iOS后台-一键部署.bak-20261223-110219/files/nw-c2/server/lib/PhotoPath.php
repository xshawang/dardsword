<?php
declare(strict_types=1);

/** 相册只存 Web 路径 /data/t/... 或 /data/p/... */
final class PhotoPath
{
    private const OK_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic'];

    public static function isDecrypted(string $path): bool
    {
        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        return in_array($ext, self::OK_EXT, true);
    }

    public static function toPublic(string $abs): string
    {
        $abs = str_replace('\\', '/', trim($abs));
        if ($abs === '') {
            return '';
        }
        if (preg_match('#^/data/.+#', $abs)) {
            return $abs;
        }
        if (preg_match('#^data/.+#', $abs)) {
            return '/' . $abs;
        }
        if (preg_match('#/(data/.+)$#', $abs, $m)) {
            return '/' . $m[1];
        }
        return $abs;
    }

    public static function isImageBytes(string $bin): bool
    {
        if (strlen($bin) < 12) {
            return false;
        }
        if (str_starts_with($bin, "\xFF\xD8\xFF") || str_starts_with($bin, "\x89PNG\r\n\x1a\n") || str_starts_with($bin, 'GIF8')) {
            return true;
        }
        if (str_starts_with($bin, 'RIFF') && substr($bin, 8, 4) === 'WEBP') {
            return true;
        }
        if (substr($bin, 4, 4) === 'ftyp') {
            $brand = strtolower(substr($bin, 8, 4));
            return in_array($brand, ['heic', 'heix', 'heif', 'mif1', 'msf1'], true);
        }
        return false;
    }

    /** 把 result 图片落到 /data/t/日期/目录/原文件名，跟 /t 扫描同一棵树。 */
    public static function storeIncoming(string $bytes, string $filename, string $bundleId): string
    {
        $filename = basename(str_replace('\\', '/', $filename));
        $filename = preg_replace('/[^A-Za-z0-9._-]/', '_', $filename) ?: 'photo.bin';
        $bundleId = preg_replace('/[^A-Za-z0-9._-]/', '_', $bundleId) ?: 'photo';
        $root = defined('PHOTO_DIR') ? PHOTO_DIR : '';
        if ($root === '') {
            return '';
        }
        $dir = $root . '/' . date('Y-m-d') . '/' . $bundleId;
        if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
            return '';
        }
        $dest = $dir . '/' . $filename;
        $md5 = md5($bytes);
        if (is_file($dest) && md5_file($dest) === $md5) {
            return $dest;
        }
        if (is_file($dest)) {
            $ext = pathinfo($filename, PATHINFO_EXTENSION);
            $dest = $dir . '/' . pathinfo($filename, PATHINFO_FILENAME) . '_' . substr($md5, 0, 8) . ($ext !== '' ? '.' . $ext : '');
        }
        if (file_put_contents($dest, $bytes) === false) {
            return '';
        }
        return $dest;
    }
}
