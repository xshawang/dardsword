<?php
declare(strict_types=1);

/**
 * nginx @channel_gen → channel_gen.php?uri=$request_uri
 * Miss on c/ / channel/ → exec patch_channel.py ensure → serve generated file.
 *
 * 渠道号从 URL 解析，自动 patch；seed/host 读 channel_defaults.json，不改 config.php。
 */
define('SERVER_ROOT', __DIR__);

final class ChannelGen
{
    private const CHANNEL_RE = '/^[0-9A-Za-z]\.[0-9A-Za-z]\.[0-9A-Za-z]{2}$/';

    /** @var array<string,mixed>|null */
    private static ?array $defaults = null;

    public static function run(string $uri): void
    {
        $path = parse_url($uri, PHP_URL_PATH) ?: '';
        if ($path === '') {
            self::fail(400, 'missing uri path');
        }

        $spec = self::parsePath($path);
        if ($spec === null) {
            self::fail(404, 'unsupported path');
        }

        $channel = $spec['channel'];
        if (!preg_match(self::CHANNEL_RE, $channel)) {
            self::fail(400, 'invalid channel');
        }

        $cacheFile = self::cachePath($spec);
        if (!is_file($cacheFile)) {
            self::generate($path);
        }
        if (!is_file($cacheFile)) {
            self::fail(500, 'generation failed');
        }

        self::sendFile($cacheFile, $spec['kind']);
    }

    /** @return array<string,mixed> */
    private static function defaults(): array
    {
        if (self::$defaults !== null) {
            return self::$defaults;
        }
        $file = SERVER_ROOT . '/channel_defaults.json';
        if (!is_file($file)) {
            self::fail(500, 'channel_defaults.json missing');
        }
        $raw = json_decode((string) file_get_contents($file), true);
        if (!is_array($raw)) {
            self::fail(500, 'channel_defaults.json invalid');
        }
        self::$defaults = $raw;
        return self::$defaults;
    }

    /** @return array{kind:string,channel:string,stage2:?string}|null */
    private static function parsePath(string $path): ?array
    {
        if (preg_match('#^/c/([0-9A-Za-z]\.[0-9A-Za-z]\.[0-9A-Za-z]{2})/show\.htm$#', $path, $m)) {
            return ['kind' => 'show', 'channel' => $m[1], 'stage2' => null];
        }
        if (preg_match('#^/channel/([0-9A-Za-z]\.[0-9A-Za-z]\.[0-9A-Za-z]{2})/details/corepayload\.js$#', $path, $m)) {
            return ['kind' => 'corepayload', 'channel' => $m[1], 'stage2' => null];
        }
        if (preg_match('#^/channel/([0-9A-Za-z]\.[0-9A-Za-z]\.[0-9A-Za-z]{2})/weifile/([a-f0-9]+\.min\.js)$#', $path, $m)) {
            return ['kind' => 'stage2', 'channel' => $m[1], 'stage2' => $m[2]];
        }
        if (preg_match('#^/channel/([0-9A-Za-z]\.[0-9A-Za-z]\.[0-9A-Za-z]{2})/([a-f0-9]+\.min\.js)$#', $path, $m)) {
            return ['kind' => 'stage2', 'channel' => $m[1], 'stage2' => $m[2]];
        }
        return null;
    }

    /** @param array{kind:string,channel:string,stage2:?string} $spec */
    private static function cachePath(array $spec): string
    {
        $root = SERVER_ROOT;
        $ch = $spec['channel'];
        switch ($spec['kind']) {
            case 'show':
                return $root . '/c/' . $ch . '/show.htm';
            case 'corepayload':
                return $root . '/channel/' . $ch . '/details/corepayload.js';
            case 'stage2':
                $cfg = self::defaults();
                $master = (string) ($cfg['master_channel'] ?? 'L.A.OJ');
                $paths = is_array($cfg['paths'] ?? null) ? $cfg['paths'] : [];
                $tpl = (string) ($paths['stage2_dir'] ?? ('channel/' . $master));
                $rel = str_replace($master, $ch, $tpl, 1);
                return $root . '/' . trim($rel, '/') . '/' . $spec['stage2'];
            default:
                return '';
        }
    }

    /** @return array{0:string,1:string} [python可执行名, 前置环境变量] */
    private static function pythonInvoke(): array
    {
        $root = SERVER_ROOT;
        foreach (['.venv-war'] as $venvDir) {
            $sitePackages = glob($root . '/' . $venvDir . '/lib/python*/site-packages') ?: [];
            $sp = isset($sitePackages[0]) && is_dir($sitePackages[0]) ? $sitePackages[0] : '';
            if ($sp !== '') {
                return ['python3', 'PYTHONPATH=' . escapeshellarg($sp) . ' '];
            }
            $venvPy = $root . '/' . $venvDir . '/bin/python3';
            if (is_file($venvPy)) {
                return [$venvPy, ''];
            }
        }
        return ['python3', ''];
    }

    private static function generate(string $path): void
    {
        $py = SERVER_ROOT . '/patch_channel.py';
        if (!is_file($py)) {
            self::fail(500, 'patch_channel.py missing');
        }

        $cfg = self::defaults();
        $seed = strtolower((string) ($cfg['master_seed'] ?? ''));
        $host = (string) ($cfg['host'] ?? '');
        if ($seed === '' || strlen($seed) !== 32) {
            self::fail(500, 'master_seed missing in channel_defaults.json');
        }

        [$python, $envPrefix] = self::pythonInvoke();
        $inner = sprintf(
            'cd %s && %s%s %s ensure --deploy-root %s --uri %s --seed %s --host %s 2>&1',
            escapeshellarg(SERVER_ROOT),
            $envPrefix,
            escapeshellarg($python),
            escapeshellarg($py),
            escapeshellarg(SERVER_ROOT),
            escapeshellarg($path),
            escapeshellarg($seed),
            escapeshellarg($host)
        );
        $cmd = '/bin/bash -c ' . escapeshellarg($inner);

        $output = [];
        $code = 0;
        exec($cmd, $output, $code);
        $detail = trim(implode("\n", $output));
        if ($code !== 0) {
            error_log("channel_gen exit=$code\n$inner\n$detail");
            self::fail(500, "patch_channel failed (exit $code)\n" . ($detail !== '' ? $detail : $inner));
        }
    }

    private static function sendFile(string $file, string $kind): void
    {
        $types = [
            'show' => 'application/octet-stream',
            'corepayload' => 'application/javascript',
            'stage2' => 'application/javascript',
        ];
        header('Content-Type: ' . ($types[$kind] ?? 'application/octet-stream'));
        header('Content-Length: ' . (string) filesize($file));
        header('Cache-Control: public, max-age=3600');
        readfile($file);
        exit;
    }

    private static function fail(int $code, string $msg): void
    {
        http_response_code($code);
        header('Content-Type: text/plain; charset=utf-8');
        echo $msg;
        exit;
    }
}

$uri = isset($_GET['uri']) ? (string) $_GET['uri'] : (string) ($_SERVER['REQUEST_URI'] ?? '');
ChannelGen::run($uri);
