/**
 * 客户端认证工具函数
 * 从 localStorage 读取 token，生成 Authorization header
 * 不依赖 React，适合在 service 层使用
 */

const TOKEN_KEY = 'dunhuang_token';

/**
 * 获取 Authorization header
 * 仅在浏览器环境有效
 */
export function getAuthHeader(): Record<string, string> {
  // Token lives in the HttpOnly auth_token cookie; fetch sends it same-origin.
  // Legacy builds stored a JWT in localStorage: sending that stale Bearer token
  // overrides the valid cookie server-side and every API call returns 401
  // (verified on the real machine 2026-12-24). Clear it and send no header.
  if (typeof window !== 'undefined') {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  }
  return {};
}

/**
 * 检查是否已登录
 */
export function isLoggedIn(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return !!localStorage.getItem('dunhuang_user');
  } catch {
    return false;
  }
}
