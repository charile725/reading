const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i
const LOOPBACK_IP = /^(::1|127\.\d+\.\d+\.\d+|::ffff:127\.\d+\.\d+\.\d+)$/i

/**
 * App 沒有帳號密碼，所以只有這台電腦自己可以自動進入。
 * 除了伺服器只綁在本機位址（localhost）之外，這裡再檢查一次：網址必須是本機（防 DNS rebinding），
 * 連線來源也必須是本機（防止透過通道或反向代理對外開放）。
 */
export function isLocalRequest(headers: Headers): boolean {
  const hosts = [headers.get('host'), headers.get('x-forwarded-host')].filter((h) => h !== null)
  const from = (headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  return hosts.length > 0 && hosts.every((h) => LOOPBACK_HOST.test(h)) && from.every((ip) => LOOPBACK_IP.test(ip))
}
