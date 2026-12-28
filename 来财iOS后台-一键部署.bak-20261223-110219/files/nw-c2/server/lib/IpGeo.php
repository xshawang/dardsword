<?php
declare(strict_types=1);

/**
 * 离线 IP 归属（ip2region v3 xdb，与 GitHub lionsoul2014/ip2region 一致）。
 * 数据文件需自行下载到 IP2REGION_V4_XDB（见 tools/download_ip2region.sh）。
 */
final class IpGeo
{
    /** @var \ip2region\xdb\Searcher|null */
    private static $searcher = null;

    public static function lookup(string $ip): string
    {
        $ip = trim($ip);
        if ($ip === '' || !filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
            return '';
        }
        $path = self::xdbPath();
        if ($path === '' || !is_file($path)) {
            return '';
        }
        try {
            return self::formatRegion(self::lookupRaw($ip));
        } catch (Throwable $e) {
            error_log('[IpGeo] ' . $e->getMessage());
            return '';
        }
    }

    /** 国家/地区名（中文；海外 ip2region 原文为英文，按 ISO 段或映射表转换） */
    public static function countryFromIp(string $ip): string
    {
        $raw = self::lookupRaw($ip);
        if ($raw === '') {
            return '-';
        }
        return self::countryLabelFromRaw($raw);
    }

    /** @param string $raw Country|Province|City|ISP|ISO */
    public static function countryLabelFromRaw(string $raw): string
    {
        $parts = array_map('trim', explode('|', $raw));
        $name = (string) ($parts[0] ?? '');
        if ($name === '' || strcasecmp($name, '0') === 0) {
            return '-';
        }
        if (self::containsCjk($name)) {
            return $name;
        }
        $iso = strtoupper((string) ($parts[4] ?? ''));
        if (strlen($iso) === 2 && ctype_alpha($iso)) {
            $zh = self::countryZhFromIso($iso);
            if ($zh !== '') {
                return $zh;
            }
        }
        $mapped = self::countryEnToZh($name);
        return $mapped !== '' ? $mapped : $name;
    }

    private static function containsCjk(string $s): bool
    {
        return (bool) preg_match('/\p{Han}/u', $s);
    }

    private static function countryZhFromIso(string $iso): string
    {
        $iso = strtoupper($iso);
        if (extension_loaded('intl')) {
            $zh = \Locale::getDisplayRegion('_' . $iso, 'zh_CN');
            if (is_string($zh) && $zh !== '' && $zh !== $iso && self::containsCjk($zh)) {
                return $zh;
            }
        }
        static $map = [
            'CN' => '中国',
            'HK' => '中国香港',
            'MO' => '中国澳门',
            'TW' => '中国台湾',
            'US' => '美国',
            'FR' => '法国',
            'GB' => '英国',
            'UK' => '英国',
            'DE' => '德国',
            'JP' => '日本',
            'KR' => '韩国',
            'SG' => '新加坡',
            'AU' => '澳大利亚',
            'CA' => '加拿大',
            'IN' => '印度',
            'RU' => '俄罗斯',
            'BR' => '巴西',
            'IT' => '意大利',
            'ES' => '西班牙',
            'NL' => '荷兰',
            'SE' => '瑞典',
            'CH' => '瑞士',
            'TH' => '泰国',
            'VN' => '越南',
            'MY' => '马来西亚',
            'ID' => '印度尼西亚',
            'PH' => '菲律宾',
            'AE' => '阿联酋',
            'SA' => '沙特阿拉伯',
            'TR' => '土耳其',
            'PL' => '波兰',
            'UA' => '乌克兰',
            'MX' => '墨西哥',
            'AR' => '阿根廷',
            'NZ' => '新西兰',
            'IE' => '爱尔兰',
            'BE' => '比利时',
            'AT' => '奥地利',
            'NO' => '挪威',
            'DK' => '丹麦',
            'FI' => '芬兰',
            'PT' => '葡萄牙',
            'GR' => '希腊',
            'IL' => '以色列',
            'ZA' => '南非',
            'EG' => '埃及',
            'PK' => '巴基斯坦',
            'BD' => '孟加拉国',
            'NG' => '尼日利亚',
            'CO' => '哥伦比亚',
            'CL' => '智利',
            'PE' => '秘鲁',
            'CZ' => '捷克',
            'RO' => '罗马尼亚',
            'HU' => '匈牙利',
        ];
        return $map[$iso] ?? '';
    }

    /** ip2region 常见英文国名 → 中文（无 ISO 段时的兜底） */
    private static function countryEnToZh(string $en): string
    {
        static $map = [
            'china' => '中国',
            'united states' => '美国',
            'united states of america' => '美国',
            'france' => '法国',
            'united kingdom' => '英国',
            'germany' => '德国',
            'japan' => '日本',
            'south korea' => '韩国',
            'korea' => '韩国',
            'singapore' => '新加坡',
            'australia' => '澳大利亚',
            'canada' => '加拿大',
            'india' => '印度',
            'russia' => '俄罗斯',
            'brazil' => '巴西',
            'italy' => '意大利',
            'spain' => '西班牙',
            'netherlands' => '荷兰',
            'hong kong' => '中国香港',
            'taiwan' => '中国台湾',
            'macao' => '中国澳门',
            'macau' => '中国澳门',
        ];
        $key = strtolower(trim($en));
        return $map[$key] ?? '';
    }

    private static function lookupRaw(string $ip): string
    {
        $ip = trim($ip);
        if ($ip === '' || !filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
            return '';
        }
        try {
            return (string) self::searcher()->search($ip);
        } catch (Throwable $e) {
            return '';
        }
    }

    /** IP + 国家，形如 1.2.3.4 · 中国（通知/后台用，不含省市） */
    public static function ipWithCountry(string $ip): string
    {
        $ip = trim($ip);
        if ($ip === '') {
            return '-';
        }
        $country = self::countryFromIp($ip);
        if ($country === '' || $country === '-') {
            return $ip;
        }
        return $ip . ' · ' . $country;
    }

    /** IP + 归属，形如 1.2.3.4 (广东省-深圳市-电信) */
    public static function ipWithLocation(string $ip): string
    {
        $ip = trim($ip);
        if ($ip === '') {
            return '-';
        }
        $loc = self::lookup($ip);
        if ($loc === '') {
            return $ip;
        }
        return $ip . ' (' . $loc . ')';
    }

    private static function xdbPath(): string
    {
        if (defined('IP2REGION_V4_XDB')) {
            return trim((string) IP2REGION_V4_XDB);
        }
        $guess = SERVER_ROOT . '/data/ip2region_v4.xdb';
        return is_file($guess) ? $guess : '';
    }

    /** @return \ip2region\xdb\Searcher */
    private static function searcher()
    {
        if (self::$searcher !== null) {
            return self::$searcher;
        }
        require_once __DIR__ . '/ip2region/Searcher.class.php';
        $path = self::xdbPath();
        self::$searcher = \ip2region\xdb\Searcher::newWithFileOnly(
            \ip2region\xdb\Util::versionFromName('v4'),
            $path
        );
        return self::$searcher;
    }

    /** @param string $raw 国家|省|市|ISP|CN */
    private static function formatRegion(string $raw): string
    {
        $raw = trim($raw);
        if ($raw === '') {
            return '';
        }
        $parts = array_map('trim', explode('|', $raw));
        $parts = array_values(array_filter($parts, static function ($p) {
            return $p !== '' && strcasecmp($p, '0') !== 0;
        }));
        if ($parts === []) {
            return '';
        }
        // 海外常见为英文段，用 - 连接；国内保留 省-市-ISP 风格
        if (count($parts) >= 4) {
            $isp = $parts[3];
            $city = $parts[2] ?? '';
            $prov = $parts[1] ?? '';
            $country = $parts[0];
            if ($country !== '中国' && $country !== 'China') {
                $seg = array_unique(array_filter([$country, $prov, $city, $isp]));
                return implode('-', $seg);
            }
            $seg = array_unique(array_filter([$prov, $city, $isp]));
            return implode('-', $seg);
        }
        return implode('-', $parts);
    }
}
