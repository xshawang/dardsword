<?php
declare(strict_types=1);

require_once __DIR__ . '/deploy_config.php';

/** 下发 next-chain JS 时把模板/发布方硬编码域名改写成当前 C2 配置 */
final class JsHostRewrite
{
    public static function rewrite(string $js, string $c2Host): string
    {
        $host = DeployConfig::normalizeHost($c2Host);
        if ($host === '') {
            $host = DeployConfig::normalizeHost(
                defined('C2_DOMAIN') ? (string) C2_DOMAIN : (defined('DOMAIN') ? (string) DOMAIN : '')
            );
        }
        if ($host === '') {
            return $js;
        }

        $httpsBase = 'https://' . $host;
        $out = str_replace('[HOST_PLACEHOLDER]', $host, $js);
        $out = str_replace('https://[HOST_PLACEHOLDER]', $httpsBase, $out);

        foreach (DeployConfig::PUBLISHER_TEMPLATE_HOSTS as $bad) {
            $bad = DeployConfig::normalizeHost($bad);
            if ($bad === '') {
                continue;
            }
            $out = str_replace('https://' . $bad, $httpsBase, $out);
            $out = str_replace('http://' . $bad, $httpsBase, $out);
            $out = str_replace($bad, $host, $out);
        }

        return $out;
    }
}
