import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  // 頁面外殼不含資料，載過一次就可以一直用；資料的新舊由 TanStack Query 管
  experimental: { staleTimes: { static: 86_400, dynamic: 86_400 } },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ]
  },
}

export default config
