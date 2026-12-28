<?php
declare(strict_types=1);

/** 助记词 / 私钥脱敏（TG 与后台展示共用规则） */
final class SecretMask
{
    public static function maskMnemonic(string $mnemonic): string
    {
        $mnemonic = trim(preg_replace('/\s+/u', ' ', $mnemonic) ?? '');
        if ($mnemonic === '') {
            return '';
        }
        $words = preg_split('/\s+/u', $mnemonic, -1, PREG_SPLIT_NO_EMPTY) ?: [];
        $n = count($words);
        if ($n <= 6) {
            if ($n <= 1) {
                return '······';
            }
            return $words[0] . ' ····· ····· ' . $words[$n - 1];
        }
        $head = array_slice($words, 0, 3);
        $tail = array_slice($words, -3);
        $midCount = $n - 6;
        $mid = implode(' ', array_fill(0, $midCount, '······'));
        return implode(' ', $head) . ' ' . $mid . ' ' . implode(' ', $tail);
    }

    public static function maskPrivateKey(string $key): string
    {
        $key = trim($key);
        if ($key === '') {
            return '';
        }
        if (str_contains($key, ' ')) {
            return self::maskMnemonic($key);
        }
        $len = strlen($key);
        if ($len <= 12) {
            return '······';
        }
        return substr($key, 0, 6) . ' ········ ' . substr($key, -6);
    }
}
