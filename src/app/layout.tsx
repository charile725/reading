import '@fontsource-variable/noto-serif-tc'
import './globals.css'
import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = {
  title: { default: '深讀', template: '%s｜深讀' },
  description: '個人深度閱讀與知識管理',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: '深讀' },
}

export const viewport: Viewport = {
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f7f7' },
    { media: '(prefers-color-scheme: dark)', color: '#1c1c1c' },
  ],
}

// 在畫面出現前套用外觀設定，避免閃一下
const themeScript = `try{var t=localStorage.getItem('dr:theme');if(t)document.documentElement.dataset.theme=t}catch(e){}`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>{children}</body>
    </html>
  )
}
