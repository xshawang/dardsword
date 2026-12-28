<?php
declare(strict_types=1);

/** @return list<string> */
function war_bootstrap_candidates(?string $fromDir = null): array
{
    $out = [];
    $dir = $fromDir ?? __DIR__;
    for ($i = 0; $i < 10; $i++) {
        $out[] = $dir . '/lib/war/bootstrap.php';
        $out[] = $dir . '/war/bootstrap.php';
        if ($dir === __DIR__) {
            $out[] = __DIR__ . '/bootstrap.php';
        }
        $parent = dirname($dir);
        if ($parent === $dir) {
            break;
        }
        $dir = $parent;
    }
    return array_values(array_unique($out));
}

function war_load_lib(?string $fromDir = null): ?string
{
    if (class_exists(\WarLib\WarDecrypt::class, false)) {
        return 'loaded';
    }
    foreach (war_bootstrap_candidates($fromDir) as $boot) {
        if (!is_file($boot)) {
            continue;
        }
        require_once $boot;
        if (class_exists(\WarLib\WarDecrypt::class, false)) {
            return $boot;
        }
    }
    return null;
}
