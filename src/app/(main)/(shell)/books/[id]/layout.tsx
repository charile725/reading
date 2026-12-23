import { BookFrame } from '@/components/book-frame'

// 頁面外殼不含任何資料，內容都由瀏覽器讀取，所以可以當成靜態頁：連結出現時就預先載好，點擊時不必再問伺服器
export const dynamic = 'force-static'
export const generateStaticParams = () => []

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return <BookFrame>{children}</BookFrame>
}
