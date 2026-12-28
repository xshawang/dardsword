<?php
declare(strict_types=1);

require_once __DIR__ . '/Logger.php';
require_once __DIR__ . '/EventDecrypt.php';
require_once __DIR__ . '/DbIngest.php';
require_once __DIR__ . '/DarkSword.php';

final class Router
{
    public static function dispatch(): void
    {
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        $uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        $uri = rawurldecode($uri);

        $headers = self::headers();
        $rawBody = file_get_contents('php://input') ?: '';

        Logger::logRequest([
            'time' => date('c'),
            'method' => $method,
            'uri' => $uri,
            'query' => $_GET,
            'ip' => self::clientIp(),
            'ua' => $_SERVER['HTTP_USER_AGENT'] ?? '',
            'headers' => $headers,
            'body_size' => strlen($rawBody),
            'body_hex_head' => bin2hex(substr($rawBody, 0, 32)),
        ]);

        if (DarkSword::tryDispatch($method, $uri)) {
            return;
        }

        if ($uri === '/vhx' || str_ends_with($uri, '/vhx')) {
            self::handleVhx($method);
            return;
        }

        foreach (['/api/tg/t' => 'tg_t', '/api/wp/t' => 'wp_t'] as $path => $channel) {
            if ($uri === $path || str_ends_with($uri, $path)) {
                self::handlePayload($channel, $method, $rawBody, $headers, $path);
                return;
            }
        }

        // Longer names first so /ad is not swallowed by /a, /uj /ub /us by /u.
        foreach (['event', 'uj', 'ub', 'us', 'ad', 'nb', 'p', 'a', 'u', 't'] as $channel) {
            $path = '/' . $channel;
            if ($uri === $path || str_ends_with($uri, $path)) {
                if ($channel === 't' && (str_ends_with($uri, '/api/tg/t') || str_ends_with($uri, '/api/wp/t'))) {
                    continue;
                }
                self::handlePayload($channel, $method, $rawBody, $headers);
                return;
            }
        }

        if (self::serveStatic($uri)) {
            return;
        }

        Logger::logUnique404($method, $uri, self::clientIp());
        http_response_code(404);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'not found';
    }

    private static function handleVhx(string $method): void
    {
        self::handleAck($method, '/vhx');
    }

    private static function handleAck(string $method, string $uri): void
    {
        if ($method === 'HEAD' || $method === 'OPTIONS') {
            if ($method === 'OPTIONS') {
                header('Access-Control-Allow-Origin: *');
                header('Access-Control-Allow-Methods: GET, POST, HEAD, OPTIONS');
                header('Access-Control-Allow-Headers: Content-Type, Authorization');
                http_response_code(204);
                return;
            }
            http_response_code(200);
            return;
        }
        header('Content-Type: text/plain; charset=utf-8');
        header('Cache-Control: no-cache, private');
        echo 'ok';
    }

    private static function handlePayload(string $channel, string $method, string $rawBody, array $headers, string $path = ''): void
    {
        if ($method === 'HEAD') {
            http_response_code(200);
            return;
        }

        if ($method === 'OPTIONS') {
            header('Access-Control-Allow-Origin: *');
            header('Access-Control-Allow-Methods: GET, POST, HEAD, OPTIONS');
            header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Ts');
            http_response_code(204);
            return;
        }

        if ($method === 'GET') {
            header('Content-Type: text/plain; charset=utf-8');
            header('Cache-Control: no-cache, private');
            echo 'ok';
            return;
        }

        if ($method !== 'POST') {
            http_response_code(405);
            header('Content-Type: application/json');
            echo json_encode(['ok' => false, 'error' => 'method not allowed']);
            return;
        }

        $prefix = $channel === 'event' ? 'evt_' : $channel . '_';
        $id = $prefix . date('His') . '_' . substr(bin2hex(random_bytes(4)), 0, 8);

        if (($channel === 't' || $channel === 'p') && $rawBody === '') {
            $rawBody = Logger::readUploadBytes();
        }

        $decode = EventDecrypt::analyze($rawBody, $headers);

        $meta = [
            'id' => $id,
            'channel' => $channel,
            'time' => date('c'),
            'method' => $method,
            'ip' => self::clientIp(),
            'ua' => $_SERVER['HTTP_USER_AGENT'] ?? '',
            'headers' => $headers,
            'body_size' => strlen($rawBody),
        ];

        if ($channel === 't' || $channel === 'p') {
            $form = [];
            foreach (['rid', 'idx', 'ftu', 'ts'] as $key) {
                if (isset($_POST[$key]) && is_string($_POST[$key])) {
                    $form[$key] = $_POST[$key];
                }
            }
            $meta['form'] = $form;
        }

        $saved = Logger::saveChannelBundle($channel, $id, $meta, $rawBody, $decode);

        $decoded = $decode['best_json'] ?? [];
        if (!is_array($decoded)) {
            $decoded = [];
        }
        $photoPath = ($channel === 't' || $channel === 'p') ? DbIngest::findPhotoInDir($saved) : '';
        DbIngest::ingest([
            'channel' => $channel,
            'uuid' => '',
            'ip' => $meta['ip'],
            'ua' => $meta['ua'],
            'time' => $meta['time'],
            'method' => $method,
            'path' => $path !== '' ? $path : '/' . $channel,
            'body_size' => $meta['body_size'],
            'headers' => $headers,
            'decoded' => $decoded,
            'raw_dir' => $saved,
            'photo_path' => $photoPath,
            'filename' => $photoPath !== '' ? basename($photoPath) : '',
            'seq' => (string) ($meta['form']['idx'] ?? ''),
        ]);

        Logger::logRequest([
            'time' => date('c'),
            'type' => $channel . '_saved',
            'event_id' => $id,
            'saved_dir' => $saved,
            'best_method' => $decode['best_method'],
        ]);

        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-cache, private');
        echo json_encode(['ok' => true]);
    }

    private static function serveStatic(string $uri): bool
    {
        $path = $uri;
        if ($path === '/' || $path === '') {
            $path = '/weifile.html';
        }

        $rel = ltrim($path, '/');
        if ($rel === '' || str_contains($rel, '..')) {
            return false;
        }

        $file = DEMO_ROOT . '/' . $rel;
        if (!is_file($file)) {
            return false;
        }

        $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
        $types = [
            'js' => 'application/javascript; charset=utf-8',
            'html' => 'text/html; charset=utf-8',
            'htm' => 'application/octet-stream',
            'json' => 'application/json; charset=utf-8',
            'css' => 'text/css; charset=utf-8',
        ];
        $mime = $types[$ext] ?? 'application/octet-stream';

        header('Content-Type: ' . $mime);
        header('Content-Length: ' . (string) filesize($file));
        if ($ext === 'htm') {
            header('Cache-Control: public, max-age=60');
        }
        readfile($file);
        return true;
    }

    /** @return array<string,string> */
    private static function headers(): array
    {
        $out = [];
        foreach ($_SERVER as $k => $v) {
            if (str_starts_with($k, 'HTTP_') && is_string($v)) {
                $name = str_replace('_', '-', strtolower(substr($k, 5)));
                $out[$name] = $v;
            }
        }
        if (isset($_SERVER['CONTENT_TYPE'])) {
            $out['content-type'] = (string) $_SERVER['CONTENT_TYPE'];
        }
        return $out;
    }

    private static function clientIp(): string
    {
        foreach (['HTTP_CF_CONNECTING_IP', 'HTTP_X_FORWARDED_FOR', 'HTTP_X_REAL_IP', 'REMOTE_ADDR'] as $key) {
            if (!empty($_SERVER[$key])) {
                $v = explode(',', (string) $_SERVER[$key])[0];
                return trim($v);
            }
        }
        return '0.0.0.0';
    }
}
