<?php
declare(strict_types=1);

namespace WarLib;

final class Bip39
{
    public static function entropyToMnemonic(string $entropy): string
    {
        $entropyBits = strlen($entropy) * 8;
        if ($entropyBits < 128 || $entropyBits > 256 || $entropyBits % 32 !== 0) {
            throw new \InvalidArgumentException('invalid entropy length');
        }
        $checksumBits = (int) ($entropyBits / 32);
        $hash = hash('sha256', $entropy, true);
        $checksum = ord($hash[0]) >> (8 - $checksumBits);

        $bits = self::bytesToBits($entropy) . str_pad(decbin($checksum), $checksumBits, '0', STR_PAD_LEFT);
        $words = Bip39Words::ENGLISH;
        $out = [];
        for ($i = 0; $i < strlen($bits); $i += 11) {
            $idx = bindec(substr($bits, $i, 11));
            $out[] = $words[$idx];
        }
        return implode(' ', $out);
    }

    private static function bytesToBits(string $bytes): string
    {
        $bits = '';
        for ($i = 0, $len = strlen($bytes); $i < $len; $i++) {
            $bits .= str_pad(decbin(ord($bytes[$i])), 8, '0', STR_PAD_LEFT);
        }
        return $bits;
    }
}
