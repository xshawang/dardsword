<?php
declare(strict_types=1);

/**
 * 部署密钥与域名：复制 deploy_secrets.example.php → deploy_secrets.php，或通过环境变量覆盖。
 * 不在请求入口拦截 PHP（无 audit_lock / 503 锁）。
 */
final class DeployConfig
{
    /** @var list<string> 下发 JS 时替换掉的发布方模板域名 */
    public const PUBLISHER_TEMPLATE_HOSTS = [
        'rvktitgc62zjsq0.icu',
        'cczeohco9q21bby.icu',
        'x7v9c2b4n6m8l0k.icu',
        'q2w4e6r8t9y1u3i.icu',
        'halbn0418hib08c.icu',
        'kcw1f7himdb5pkl.icu',
        'lboj1ghk7ja3ndb.icu',
        'kehs7d65698eyz1.icu',
    ];

    /** @var array<string, mixed>|null */
    private static ?array $secrets = null;

    public static function projectRoot(): string
    {
        return dirname(__DIR__);
    }

    /** @return array<string, mixed> */
    public static function secrets(): array
    {
        if (self::$secrets !== null) {
            return self::$secrets;
        }

        $merged = [
            'c2_domain' => '',
            'c2_chain_base' => '',
            'delivery_domain' => '',
            'show_htm_password' => '',
            'event_key_prefix' => '',
            'tg_mirror_to_main' => false,
        ];

        $file = self::projectRoot() . '/deploy_secrets.php';
        if (is_file($file)) {
            $loaded = require $file;
            if (is_array($loaded)) {
                $merged = array_merge($merged, $loaded);
            }
        }

        $envMap = [
            'c2_domain' => 'C2_DOMAIN',
            'c2_chain_base' => 'C2_CHAIN_BASE',
            'delivery_domain' => 'DELIVERY_DOMAIN',
            'show_htm_password' => 'SHOW_HTM_PASSWORD',
            'event_key_prefix' => 'EVENT_KEY_PREFIX',
        ];
        foreach ($envMap as $key => $envName) {
            $v = getenv($envName);
            if (is_string($v) && trim($v) !== '') {
                $merged[$key] = trim($v);
            }
        }

        $mirror = getenv('TG_MIRROR_TO_MAIN');
        if ($mirror === '1' || $mirror === 'true') {
            $merged['tg_mirror_to_main'] = true;
        } elseif ($mirror === '0' || $mirror === 'false') {
            $merged['tg_mirror_to_main'] = false;
        }

        self::$secrets = $merged;
        return self::$secrets;
    }

    public static function normalizeHost(string $host): string
    {
        $h = strtolower(trim($host));
        $h = preg_replace('#^https?://#', '', $h) ?? $h;
        $h = explode('/', $h)[0];
        return trim($h);
    }

    public static function c2Domain(): string
    {
        $s = self::secrets();
        $raw = trim((string) ($s['c2_domain'] ?? ''));
        if ($raw === '') {
            if (defined('C2_DOMAIN') && (string) C2_DOMAIN !== '') {
                return self::normalizeHost((string) C2_DOMAIN);
            }
            return '';
        }
        return self::normalizeHost($raw);
    }

    public static function c2ChainBase(): string
    {
        $s = self::secrets();
        $explicit = trim((string) ($s['c2_chain_base'] ?? ''));
        if ($explicit !== '') {
            return rtrim($explicit, '/');
        }
        $host = self::c2Domain();
        if ($host === '') {
            return '';
        }
        return 'https://' . $host . '/next-chain';
    }

    public static function applyC2Defines(): void
    {
        $host = self::c2Domain();
        if ($host === '') {
            return;
        }
        if (!defined('C2_DOMAIN') || (string) C2_DOMAIN === '') {
            define('C2_DOMAIN', $host);
        }
        if (!defined('DOMAIN') || (string) DOMAIN === '') {
            define('DOMAIN', $host);
        }
    }

    public static function applySecurityDefines(): void
    {
        $s = self::secrets();
        $pwd = trim((string) ($s['show_htm_password'] ?? ''));
        if ($pwd !== '' && (!defined('SHOW_HTM_PASSWORD') || SHOW_HTM_PASSWORD === '202800cfb1ad3de68e11239dcc26c30b')) {
            define('SHOW_HTM_PASSWORD', $pwd);
        } elseif (!defined('SHOW_HTM_PASSWORD')) {
            define('SHOW_HTM_PASSWORD', 'CHANGE_ME_SHOW_HTM_PASSWORD_32HEX');
        }

        $prefix = trim((string) ($s['event_key_prefix'] ?? ''));
        if (!defined('EVENT_KEY_PREFIX')) {
            define('EVENT_KEY_PREFIX', $prefix);
        }

        if (!defined('TG_MIRROR_TO_MAIN')) {
            define('TG_MIRROR_TO_MAIN', (bool) ($s['tg_mirror_to_main'] ?? false));
        }
    }
}
