import { NextResponse, type NextRequest } from 'next/server'

const SESSION_COOKIE = /^sb-.+-auth-token(\.\d+)?$/

/**
 * 還沒有資料庫授權時，交給 /open 自動取得。
 * 只看 cookie 在不在，不驗證內容：每次換頁都會經過這裡，不能連到遠端。
 * 資料由資料庫的 RLS 保護；授權過期或失效，由瀏覽器端更新與恢復。
 */
export function proxy(request: NextRequest) {
  if (request.cookies.getAll().some((c) => SESSION_COOKIE.test(c.name) && c.value)) return NextResponse.next()
  // 沿用瀏覽器看到的主機名稱，否則 cookie 不互通會變成無限轉址
  const { pathname, search, protocol, host } = request.nextUrl
  const target = new URL('/open', `${protocol}//${request.headers.get('host') ?? host}`)
  target.searchParams.set('next', pathname + search)
  return NextResponse.redirect(target)
}

export const config = {
  matcher: ['/((?!_next/|open$|icon|apple-icon|manifest.webmanifest|favicon.ico).*)'],
}
