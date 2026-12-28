<?php
declare(strict_types=1);

final class Logger
{
    private static ?string $photoErr = null;

    public static function logUnique404(string $method, string $uri, string $ip): void
    {
        $path = parse_url($uri, PHP_URL_PATH);
        if (!is_string($path) || $path === '' || str_contains($path, '..')) {
            return;
        }
        $method = strtoupper($method);
        $key = $method . ' ' . $path;
        $file = LOG_DIR . '/404.json';
        $now = date('c');

        $fp = fopen($file, 'c+');
        if ($fp === false) {
            return;
        }
        flock($fp, LOCK_EX);
        $raw = stream_get_contents($fp);
        $map = is_string($raw) && $raw !== '' ? json_decode($raw, true) : [];
        if (!is_array($map)) {
            $map = [];
        }

        if (isset($map[$key]) && is_array($map[$key])) {
            $map[$key]['last_seen'] = $now;
            $map[$key]['count'] = (int) ($map[$key]['count'] ?? 1) + 1;
            $map[$key]['ip'] = $ip;
        } else {
            $map[$key] = [
                'method' => $method,
                'path' => $path,
                'first_seen' => $now,
                'last_seen' => $now,
                'count' => 1,
                'ip' => $ip,
            ];
        }

        rewind($fp);
        ftruncate($fp, 0);
        fwrite(
            $fp,
            json_encode($map, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '{}'
        );
        flock($fp, LOCK_UN);
        fclose($fp);
    }

    public static function logRequest(array $ctx): void
    {
        $line = json_encode($ctx, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($line === false) {
            return;
        }
        $file = LOG_DIR . '/access-' . date('Y-m-d') . '.jsonl';
        file_put_contents($file, $line . "\n", FILE_APPEND | LOCK_EX);
    }

    public static function channelDir(string $channel): string
    {
        return match ($channel) {
            'a' => A_DIR,
            'u' => U_DIR,
            'uj' => UJ_DIR,
            'ub' => UB_DIR,
            'us' => US_DIR,
            'ad' => AD_DIR,
            'nb' => NB_DIR,
            't' => PHOTO_DIR,
            'p' => defined('P_DIR') ? P_DIR : (DATA_DIR . '/p'),
            'tg_t' => defined('TG_DIR') ? TG_DIR : (DATA_DIR . '/api_tg'),
            'wp_t' => defined('WP_DIR') ? WP_DIR : (DATA_DIR . '/api_wp'),
            default => EVENT_DIR,
        };
    }

    public static function saveEventBundle(string $id, array $meta, string $rawBody, array $decodeReport): string
    {
        return self::saveChannelBundle('event', $id, $meta, $rawBody, $decodeReport);
    }

    public static function saveChannelBundle(
        string $channel,
        string $id,
        array $meta,
        string $rawBody,
        array $decodeReport
    ): string {
        $root = self::channelDir($channel);
        $dir = $root . '/' . date('Y-m-d') . '/' . $id;
        if (!is_dir($dir)) {
            mkdir($dir, 0755, true);
        }

        $meta['channel'] = $channel;
        file_put_contents($dir . '/meta.json', json_encode($meta, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        file_put_contents($dir . '/body.raw', $rawBody);
        file_put_contents($dir . '/body.b64', base64_encode($rawBody));
        file_put_contents($dir . '/body.hex', bin2hex($rawBody));
        file_put_contents(
            $dir . '/decode.json',
            json_encode($decodeReport, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
        );

        if (!empty($decodeReport['best_text'])) {
            file_put_contents($dir . '/body.decoded.txt', $decodeReport['best_text']);
        }
        if (!empty($decodeReport['best_json'])) {
            file_put_contents(
                $dir . '/body.decoded.json',
                json_encode($decodeReport['best_json'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
            );
        }

        if (($channel === 't' || $channel === 'p') && $rawBody !== '') {
            self::savePhoto($dir, $rawBody, $meta);
        }

        return $dir;
    }

    public static function savePhoto(string $dir, string $raw, array $meta): void
    {
        foreach (['jpg', 'png', 'gif', 'webp', 'heic', 'bin', 'dat'] as $old) {
            $path = $dir . '/photo.' . $old;
            if (is_file($path)) {
                @unlink($path);
            }
        }
        $plain = self::unwrapPhoto($raw, $meta, $dir);
        if ($plain === null) {
            file_put_contents($dir . '/photo.dat', $raw);
            if (self::$photoErr !== null) {
                file_put_contents($dir . '/photo.err', self::$photoErr);
            }
            return;
        }
        $ext = self::photoExt($plain) ?? 'bin';
        file_put_contents($dir . '/photo.' . $ext, $plain);
        if (is_file($dir . '/photo.err')) {
            @unlink($dir . '/photo.err');
        }
    }

    /** Re-run photo unwrap for an existing /t bundle directory. */
    public static function resavePhotoFromBundleDir(string $dir): ?string
    {
        $rawFile = rtrim($dir, '/') . '/body.raw';
        if (!is_file($rawFile)) {
            return null;
        }
        $metaFile = rtrim($dir, '/') . '/meta.json';
        $meta = is_file($metaFile) ? json_decode((string) file_get_contents($metaFile), true) : [];
        if (!is_array($meta)) {
            $meta = [];
        }
        self::savePhoto($dir, (string) file_get_contents($rawFile), $meta);
        foreach (['photo.jpg', 'photo.png', 'photo.heic', 'photo.webp', 'photo.gif', 'photo.bin', 'photo.dat'] as $name) {
            if (is_file(rtrim($dir, '/') . '/' . $name)) {
                return $name;
            }
        }
        return null;
    }

    public static function readUploadBytes(): string
    {
        foreach ($_FILES as $file) {
            if (!is_array($file)) {
                continue;
            }
            $tmp = $file['tmp_name'] ?? '';
            if (is_string($tmp) && $tmp !== '' && is_uploaded_file($tmp)) {
                $bytes = file_get_contents($tmp);
                if ($bytes !== false && $bytes !== '') {
                    return $bytes;
                }
            }
        }
        foreach ($_POST as $value) {
            if (is_string($value) && strlen($value) > 64) {
                return $value;
            }
        }
        return '';
    }

    private static function unwrapPhoto(string $raw, array $meta, string $workDir = ''): ?string
    {
        self::$photoErr = null;
        if (self::photoExt($raw) !== null) {
            return $raw;
        }

        $blobs = [$raw];
        $restored = self::restoreScrambled7z($raw);
        if ($restored !== null) {
            array_unshift($blobs, $restored);
        }

        $passwords = self::photoPasswords($meta);
        foreach ($blobs as $blob) {
            if (self::photoExt($blob) !== null) {
                return $blob;
            }
            foreach ($passwords as $password) {
                $from7z = self::extract7z($blob, $password, $workDir);
                if ($from7z !== null) {
                    return $from7z;
                }
            }
        }

        $tsList = self::photoTimestamps($meta);
        foreach ($tsList as $ts) {
            $prefix = defined('EVENT_KEY_PREFIX') ? trim((string) EVENT_KEY_PREFIX) : '';
            if ($prefix === '') {
                continue;
            }
            $key = hash('sha256', $prefix . $ts, true);
            foreach ([0, 16, 32] as $skip) {
                if (strlen($raw) <= $skip) {
                    continue;
                }
                $dec = self::aes256ecb(substr($raw, $skip), $key);
                if ($dec === null) {
                    continue;
                }
                if (self::photoExt($dec) !== null) {
                    return $dec;
                }
                foreach ($passwords as $password) {
                    $from7z = self::extract7z($dec, $password, $workDir);
                    if ($from7z !== null) {
                        return $from7z;
                    }
                }
            }
        }

        return null;
    }

    /** Undo the 32-byte XOR mask written after plzma 7z encode. */
    private static function restoreScrambled7z(string $raw): ?string
    {
        if (strlen($raw) < 82) {
            return null;
        }
        if (substr($raw, 4, 4) !== "\x78\x56\x34\x12" || substr($raw, 12, 4) !== "\x78\x56\x34\x12") {
            return null;
        }

        $mask = "\xEF\xCD\xAB\x00\x78\x56\x34\x12\xEF\xCD\xAB\x00\x78\x56\x34\x12";
        $fields = '';
        for ($i = 0; $i < 16; $i++) {
            $fields .= chr(ord($raw[$i]) ^ ord($mask[$i]));
        }
        $off = unpack('P', substr($fields, 0, 8))[1];
        $size = unpack('P', substr($fields, 8, 8))[1];
        $nhAt = 32 + $off;
        if ($off < 0 || $size < 1 || $size > 4096 || $nhAt + $size > strlen($raw)) {
            return null;
        }

        $nh = substr($raw, $nhAt, $size);
        $nhCrc = pack('V', hexdec(hash('crc32b', $nh)));
        $start = $fields . $nhCrc;
        $header = "7z\xBC\xAF'\x1C\x00\x04" . pack('V', hexdec(hash('crc32b', $start))) . $start;
        return $header . substr($raw, 32);
    }

    /** @return list<string> */
    private static function photoTimestamps(array $meta): array
    {
        $out = [];
        foreach ([
            $meta['form']['ts'] ?? '',
            $meta['headers']['x-ts'] ?? '',
        ] as $ts) {
            if (is_string($ts) && $ts !== '') {
                $out[] = $ts;
            }
        }
        return array_values(array_unique($out));
    }

    /** @return list<string> */
    private static function photoPasswords(array $meta): array
    {
        $out = [];
        $prefix = defined('EVENT_KEY_PREFIX') ? trim((string) EVENT_KEY_PREFIX) : '';
        if ($prefix !== '') {
            $out[] = $prefix;
        }
        if (defined('SHOW_HTM_PASSWORD') && SHOW_HTM_PASSWORD !== '') {
            $out[] = SHOW_HTM_PASSWORD;
        }
        foreach (self::photoTimestamps($meta) as $ts) {
            if ($prefix !== '') {
                $out[] = $prefix . $ts;
            }
        }
        return array_values(array_unique($out));
    }

    private static function aes256ecb(string $data, string $key): ?string
    {
        if ($data === '' || !function_exists('openssl_decrypt')) {
            return null;
        }
        $aligned = strlen($data) - (strlen($data) % 16);
        if ($aligned < 16) {
            return null;
        }
        $plain = openssl_decrypt(substr($data, 0, $aligned), 'aes-256-ecb', $key, OPENSSL_RAW_DATA);
        if ($plain === false || $plain === '') {
            $plain = openssl_decrypt(substr($data, 0, $aligned), 'aes-256-ecb', $key, OPENSSL_RAW_DATA | OPENSSL_ZERO_PADDING);
        }
        if ($plain === false || $plain === '') {
            return null;
        }
        return $plain;
    }

    private static function extract7z(string $bytes, string $password, string $workDir = ''): ?string
    {
        if (strlen($bytes) < 8 || !str_starts_with($bytes, "7z\xBC\xAF'\x1C")) {
            return null;
        }
        if (!function_exists('proc_open')) {
            self::$photoErr = 'proc_open disabled (php-fpm disable_functions)';
            return null;
        }

        $base = $workDir !== '' && is_dir($workDir) ? $workDir : (defined('PHOTO_DIR') ? PHOTO_DIR : sys_get_temp_dir());
        $tmp = $base . '/.t7z_' . bin2hex(random_bytes(4));
        $archive = $tmp . '.7z';
        $outDir = $tmp . '_out';
        if (!@mkdir($outDir, 0755, true) || file_put_contents($archive, $bytes) === false) {
            self::$photoErr = 'cannot write temp 7z under ' . $base;
            @unlink($archive);
            return null;
        }

        $extracted = null;
        $bins = [
            '/usr/bin/7z', '/usr/local/bin/7z', '/usr/bin/7za', '/usr/bin/7zz',
            '7z', '7za', '7zz',
        ];
        foreach ($bins as $bin) {
            $cmd = [$bin, 'x', '-y', '-p' . $password, '-o' . $outDir, $archive];
            $proc = @proc_open($cmd, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, $outDir, null);
            if (!is_resource($proc)) {
                continue;
            }
            stream_get_contents($pipes[1]);
            stream_get_contents($pipes[2]);
            fclose($pipes[1]);
            fclose($pipes[2]);
            proc_close($proc);
            $extracted = self::firstImageInDir($outDir);
            if ($extracted !== null) {
                break;
            }
        }

        if ($extracted === null) {
            $py = 'import sys,py7zr; z=py7zr.SevenZipFile(sys.argv[1],password=sys.argv[2]); z.extractall(sys.argv[3])';
            foreach (['/usr/bin/python3', '/usr/local/bin/python3', 'python3'] as $pyBin) {
                $cmd = [$pyBin, '-c', $py, $archive, $password, $outDir];
                $proc = @proc_open($cmd, [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, $outDir, null);
                if (!is_resource($proc)) {
                    continue;
                }
                stream_get_contents($pipes[1]);
                stream_get_contents($pipes[2]);
                fclose($pipes[1]);
                fclose($pipes[2]);
                proc_close($proc);
                $extracted = self::firstImageInDir($outDir);
                if ($extracted !== null) {
                    break;
                }
            }
        }

        @unlink($archive);
        if (is_dir($outDir)) {
            $it = new RecursiveIteratorIterator(
                new RecursiveDirectoryIterator($outDir, FilesystemIterator::SKIP_DOTS),
                RecursiveIteratorIterator::CHILD_FIRST
            );
            foreach ($it as $f) {
                $f->isDir() ? @rmdir($f->getPathname()) : @unlink($f->getPathname());
            }
            @rmdir($outDir);
        }

        if ($extracted === null && self::$photoErr === null) {
            self::$photoErr = '7z extract failed (need /usr/bin/7z and proc_open)';
        }
        return $extracted;
    }

    private static function firstImageInDir(string $dir): ?string
    {
        if (!is_dir($dir)) {
            return null;
        }
        $it = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS)
        );
        $best = null;
        foreach ($it as $file) {
            if (!$file->isFile()) {
                continue;
            }
            $bytes = (string) file_get_contents($file->getPathname());
            if (self::photoExt($bytes) !== null && ($best === null || strlen($bytes) > strlen($best))) {
                $best = $bytes;
            }
        }
        return $best;
    }

    private static function photoExt(string $bytes): ?string
    {
        if (str_starts_with($bytes, "\xFF\xD8\xFF")) {
            return 'jpg';
        }
        if (str_starts_with($bytes, "\x89PNG\r\n\x1a\n")) {
            return 'png';
        }
        if (str_starts_with($bytes, 'GIF87a') || str_starts_with($bytes, 'GIF89a')) {
            return 'gif';
        }
        if (str_starts_with($bytes, 'RIFF') && substr($bytes, 8, 4) === 'WEBP') {
            return 'webp';
        }
        if (strpos(substr($bytes, 0, 32), 'ftyp') !== false) {
            return 'heic';
        }
        return null;
    }
}
