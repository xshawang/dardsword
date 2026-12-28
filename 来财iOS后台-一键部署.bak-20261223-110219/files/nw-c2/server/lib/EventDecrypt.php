<?php
declare(strict_types=1);

final class EventDecrypt
{
    /** @return array<string,mixed> */
    public static function analyze(string $raw, array $headers): array
    {
        $attempts = [];
        $bestText = null;
        $bestJson = null;
        $bestMethod = null;

        $plasma = self::plasmaEventDecrypt($raw, $headers);
        if ($plasma !== null) {
            $attempts[] = ['method' => 'plasma_aes256ecb_xts', 'ok' => true];
            $j = json_decode($plasma, true);
            if (is_array($j)) {
                $bestJson = $j;
                $bestMethod = 'plasma_aes256ecb_xts->json';
            }
            $bestText = $plasma;
            if ($bestMethod === null) {
                $bestMethod = 'plasma_aes256ecb_xts->text';
            }
        }

        $candidates = [
            ['method' => 'raw_utf8', 'data' => $raw],
        ];

        $trim = trim($raw);
        if ($trim !== '' && preg_match('/^[A-Za-z0-9+\/=\s_-]+$/', $trim)) {
            $b64 = base64_decode(preg_replace('/\s+/', '', $trim), true);
            if ($b64 !== false && $b64 !== '') {
                $candidates[] = ['method' => 'base64', 'data' => $b64];
            }
        }

        // JSON wrapper { "a": "...", "b": "..." } (ECDH 类协议)
        $jsonOuter = json_decode($raw, true);
        if (is_array($jsonOuter)) {
            $attempts[] = ['method' => 'outer_json', 'ok' => true, 'keys' => array_keys($jsonOuter)];
            foreach (['a', 'b', 'data', 'payload', 'body', 'ciphertext', 'content'] as $key) {
                if (!isset($jsonOuter[$key]) || !is_string($jsonOuter[$key])) {
                    continue;
                }
                $inner = base64_decode($jsonOuter[$key], true);
                if ($inner !== false && $inner !== '') {
                    $candidates[] = ['method' => 'outer_json.' . $key, 'data' => $inner];
                }
            }
            if ($bestJson === null && self::isAssocArray($jsonOuter)) {
                $bestJson = $jsonOuter;
                $bestMethod = 'outer_json';
            }
        }

        foreach ($candidates as $item) {
            $method = $item['method'];
            $data = $item['data'];

            $attempts = array_merge($attempts, self::inspectBlob($method, $data));

            $json = json_decode($data, true);
            if (is_array($json)) {
                $attempts[] = ['method' => $method . '->json', 'ok' => true];
                $bestJson = $json;
                $bestMethod = $method . '->json';
            }

            $text = self::printable($data);
            if ($bestJson === null && $text !== null && ($bestText === null || strlen($text) > strlen((string) $bestText))) {
                $bestText = $text;
                $bestMethod = $method . '->text';
            }

            foreach (self::aesAttempts($method, $data) as $aesTry) {
                $attempts[] = $aesTry;
                if (!empty($aesTry['ok']) && isset($aesTry['plaintext'])) {
                    $plain = $aesTry['plaintext'];
                    $j = json_decode($plain, true);
                    if (is_array($j)) {
                        $bestJson = $j;
                        $bestMethod = $aesTry['method'] . '->json';
                    }
                    $t = self::printable($plain);
                    if ($t !== null) {
                        $bestText = $t;
                        $bestMethod = $aesTry['method'] . '->text';
                    }
                }
            }
        }

        return [
            'attempts' => $attempts,
            'best_method' => $bestMethod,
            'best_text' => $bestText,
            'best_json' => $bestJson,
            'content_type' => $headers['content-type'] ?? $headers['Content-Type'] ?? null,
            'size' => strlen($raw),
        ];
    }

    /** @return list<array<string,mixed>> */
    private static function inspectBlob(string $prefix, string $data): array
    {
        $out = [];
        $out[] = ['method' => $prefix, 'size' => strlen($data), 'head_hex' => bin2hex(substr($data, 0, 16))];

        if (strlen($data) >= 2 && substr($data, 0, 2) === "\x1f\x8b") {
            $inf = @gzdecode($data);
            if ($inf !== false) {
                $out[] = ['method' => $prefix . '->gzip', 'ok' => true, 'size' => strlen($inf)];
            }
        }

        if (strlen($data) >= 2 && substr($data, 0, 2) === "\x78\x9c") {
            $inf = @zlib_decode($data);
            if ($inf !== false) {
                $out[] = ['method' => $prefix . '->zlib', 'ok' => true, 'size' => strlen($inf)];
            }
        }

        return $out;
    }

    /**
     * corepayload /event: Base64 + AES-256-ECB(PKCS7),
     * key = SHA256(EVENT_KEY_PREFIX + X-Ts header).
     */
    private static function eventKeyPrefix(): string
    {
        if (defined('EVENT_KEY_PREFIX')) {
            return trim((string) EVENT_KEY_PREFIX);
        }
        return '';
    }

    private static function plasmaEventDecrypt(string $raw, array $headers): ?string
    {
        $prefix = self::eventKeyPrefix();
        if ($prefix === '') {
            return null;
        }
        $lower = [];
        foreach ($headers as $k => $v) {
            $lower[strtolower((string) $k)] = (string) $v;
        }
        $ts = $lower['x-ts'] ?? '';
        if ($ts === '' || !function_exists('openssl_decrypt')) {
            return null;
        }

        $trim = trim($raw);
        $data = $trim;
        if ($trim !== '' && preg_match('/^[A-Za-z0-9+\/=\s]+$/', $trim)) {
            $decoded = base64_decode(preg_replace('/\s+/', '', $trim), true);
            if ($decoded !== false && $decoded !== '') {
                $data = $decoded;
            }
        }

        $key = hash('sha256', $prefix . $ts, true);
        $plain = @openssl_decrypt($data, 'aes-256-ecb', $key, OPENSSL_RAW_DATA);
        if ($plain === false || $plain === '') {
            return null;
        }

        $brace = strpos($plain, '{');
        return $brace === false ? $plain : substr($plain, $brace);
    }

    /** @return list<array<string,mixed>> */
    private static function aesAttempts(string $prefix, string $data): array
    {
        $out = [];
        if (strlen($data) < 32 || !function_exists('openssl_decrypt')) {
            return $out;
        }

        $keys = [
            'show_pass_hex16' => hex2bin(SHOW_HTM_PASSWORD),
            'show_pass_sha256' => hash('sha256', SHOW_HTM_PASSWORD, true),
            'domain_sha256' => hash('sha256', DOMAIN, true),
        ];

        foreach ($keys as $keyName => $key) {
            if ($key === false || $key === '') {
                continue;
            }

            // AES-256-GCM: 12-byte IV + ciphertext + 16-byte tag
            if (strlen($data) > 28) {
                $iv = substr($data, 0, 12);
                $ctTag = substr($data, 12);
                if (strlen($ctTag) > 16) {
                    $tag = substr($ctTag, -16);
                    $ct = substr($ctTag, 0, -16);
                    $plain = @openssl_decrypt($ct, 'aes-256-gcm', self::fitKey($key, 32), OPENSSL_RAW_DATA, $iv, $tag);
                    $out[] = [
                        'method' => $prefix . '->aes-256-gcm(' . $keyName . ')',
                        'ok' => $plain !== false,
                        'plaintext' => $plain !== false ? $plain : null,
                    ];
                }
            }

            // AES-256-CBC: [16 IV][cipher]
            if (strlen($data) > 32) {
                $iv = substr($data, 0, 16);
                $ct = substr($data, 16);
                $plain = @openssl_decrypt($ct, 'aes-256-cbc', self::fitKey($key, 32), OPENSSL_RAW_DATA, $iv);
                $out[] = [
                    'method' => $prefix . '->aes-256-cbc(' . $keyName . ')',
                    'ok' => $plain !== false && self::printable($plain) !== null,
                    'plaintext' => $plain !== false ? $plain : null,
                ];
            }

            // AES-128-CBC with 16-byte key from show password
            if (strlen($data) > 16) {
                $iv = str_repeat("\0", 16);
                $plain = @openssl_decrypt($data, 'aes-128-cbc', self::fitKey($key, 16), OPENSSL_RAW_DATA, $iv);
                $out[] = [
                    'method' => $prefix . '->aes-128-cbc-zero-iv(' . $keyName . ')',
                    'ok' => $plain !== false && self::printable($plain) !== null,
                    'plaintext' => $plain !== false ? $plain : null,
                ];
            }
        }

        return $out;
    }

    private static function fitKey(string $key, int $len): string
    {
        if (strlen($key) === $len) {
            return $key;
        }
        if (strlen($key) > $len) {
            return substr($key, 0, $len);
        }
        return str_pad($key, $len, "\0");
    }

    private static function printable(string $data): ?string
    {
        if ($data === '') {
            return null;
        }
        $clean = preg_replace('/[^\P{C}\n\r\t]/u', '', $data);
        if ($clean === null || strlen(trim($clean)) < 4) {
            return null;
        }
        if (!mb_check_encoding($clean, 'UTF-8')) {
            return null;
        }
        return $clean;
    }

    private static function isAssocArray(array $arr): bool
    {
        return array_keys($arr) !== range(0, count($arr) - 1);
    }
}
