'use client';

/**
 * 顶栏（前端落库一期 2026-12-11）
 * 结构保留库里现有三入口：设计工坊 / 作品展示 / 个人中心（管理员另有后台管理入口）；
 * 视觉按创觉实测规格：高 64px、#060606、36×36 金描边 logo 方块（内「敦」字）+「敦煌金AI」、
 * 导航 14px 当前项金色加粗、右侧胶囊（在线客服金描边 / 剩余算力深灰胶囊白字金闪电 / 头像金描边圆）。
 * 真实数据接线（算力、用户、管理员入口、移动菜单、用户下拉）保持不变。
 */

import { useState, useEffect } from 'react';
import { Zap, Settings, User, LayoutDashboard, UserCircle, Menu, ChevronDown, LogOut, Shield, Headphones, Image as ImageIcon } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { usePower, ADMIN_DEFAULT_POWER } from '@/lib/power';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';

export default function Header() {
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const { power: localPower } = usePower();
  const { user, isAuthenticated, logout } = useAuth();

  // 确保客户端挂载后再渲染认证相关内容，解决 hydration 不匹配
  useEffect(() => {
    setMounted(true);
  }, []);

  // 计算实际算力：优先使用用户数据，确保管理员有足够算力
  const power = mounted && isAuthenticated && user
    ? (user.role === 'admin' ? Math.max(user.power, ADMIN_DEFAULT_POWER) : user.power)
    : localPower;

  // 关闭移动菜单当路由改变
  useEffect(() => {
    setMobileMenuOpen(false);
    setUserMenuOpen(false);
  }, [pathname]);

  // 点击外部关闭用户菜单
  useEffect(() => {
    const handleClickOutside = () => setUserMenuOpen(false);
    if (userMenuOpen) {
      document.addEventListener('click', handleClickOutside);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [userMenuOpen]);

  const handleLogout = () => {
    logout();
    router.push('/login');
  };

  const navItems = [
    { id: 'workspace', label: '设计工坊', href: '/', icon: LayoutDashboard },
    { id: 'gallery', label: '作品展示', href: '/gallery', icon: ImageIcon },
    { id: 'profile', label: '个人中心', href: '/profile', icon: UserCircle },
  ];

  return (
    <>
      <header
        suppressHydrationWarning
        className="fixed top-0 left-0 right-0 h-[64px] flex items-center justify-between px-4 md:px-6 z-50 border-b border-[var(--cj-border)]"
        style={{ background: 'var(--cj-bg-header)' }}
      >
        {/* 左侧：Logo */}
        <Link href="/" className="flex items-center gap-3 shrink-0">
          {/* 36×36 金描边圆角方块，内金字「敦」 */}
          <div className="w-9 h-9 rounded-lg border border-[var(--cj-gold)] flex items-center justify-center">
            <span className="text-[var(--cj-gold)] text-lg font-bold leading-none" style={{ fontFamily: "'Songti SC', 'STSong', 'SimSun', serif" }}>
              敦
            </span>
          </div>
          <span className="hidden sm:block text-[18px] font-semibold text-white tracking-wide" style={{ fontFamily: "'Songti SC', 'STSong', 'SimSun', serif" }}>
            敦煌金AI
          </span>
        </Link>

        {/* 中：导航三入口 - 仅登录后显示 */}
        {mounted && isAuthenticated && (
          <nav className="hidden lg:flex items-center gap-2 absolute left-1/2 -translate-x-1/2">
            {navItems.map((item) => {
              const isActive = (item.id === 'workspace' && pathname === '/') || pathname === item.href;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm transition-colors',
                    isActive
                      ? 'text-[var(--cj-gold)] font-bold'
                      : 'text-[var(--cj-text-secondary)] hover:text-white'
                  )}
                >
                  <item.icon className="w-4 h-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}

        {/* 右侧：胶囊区 */}
        <div className="flex items-center gap-2.5 md:gap-3 shrink-0">
          {mounted && isAuthenticated && (
            <>
              {/* 在线客服：金描边胶囊（暂无客服后端，点击进个人中心；TODO: 接客服系统后改链接） */}
              <Link
                href="/profile"
                className="cj-pill hidden md:inline-flex border border-[var(--cj-gold-border)] text-[var(--cj-gold)] hover:bg-[rgba(212,175,55,0.08)] transition-colors"
                title="在线客服"
              >
                <Headphones className="w-4 h-4" />
                在线客服
              </Link>

              {/* 剩余算力：深灰胶囊，白字 + 金闪电 */}
              <div className="cj-pill bg-[var(--cj-bg-pill)] border border-[var(--cj-border)] text-white">
                <span className="hidden sm:inline text-[var(--cj-text-secondary)]">剩余算力:</span>
                <span className="font-mono">{user?.power ?? power}</span>
                <Zap className="w-3.5 h-3.5 text-[var(--cj-gold)] fill-[var(--cj-gold)]" />
              </div>
            </>
          )}

          {/* 后台管理 - 仅管理员显示 */}
          {mounted && isAuthenticated && user?.role === 'admin' && (
            <Link
              href="/admin"
              className="hidden md:flex w-9 h-9 rounded-full border border-[var(--cj-border)] items-center justify-center text-[var(--cj-text-secondary)] hover:text-[var(--cj-gold)] hover:border-[var(--cj-gold-border)] transition-colors"
              title="后台管理"
            >
              <Settings className="w-4 h-4" />
            </Link>
          )}

          {/* 用户区域 */}
          {mounted && (isAuthenticated ? (
            <div className="relative">
              <button
                onClick={(e) => { e.stopPropagation(); setUserMenuOpen(!userMenuOpen); }}
                className="flex items-center gap-2 py-1 rounded-full hover:bg-[rgba(255,255,255,0.04)] transition-colors"
              >
                {/* 头像：36px 圆形、金描边圆环 */}
                <div className="relative">
                  <div className="w-9 h-9 rounded-full border border-[var(--cj-gold)] overflow-hidden flex items-center justify-center bg-[var(--cj-bg-card)]">
                    {user?.avatar ? (
                      <Image src={user.avatar} alt={user?.nickname ? `${user.nickname}的头像` : '用户头像'} className="w-full h-full object-cover" width={36} height={36} unoptimized />
                    ) : (
                      <span className="text-[var(--cj-gold)] text-xs font-bold">
                        {(user?.nickname || user?.email || 'U').slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[var(--cj-green)] border-2 border-[var(--cj-bg-header)]" />
                </div>

                <div className="hidden md:flex flex-col items-start">
                  <span className="text-sm text-white max-w-[80px] truncate">
                    {user?.nickname || user?.email?.split('@')[0]}
                  </span>
                  {user?.role === 'admin' && (
                    <span className="text-[9px] text-[var(--cj-gold)] tracking-wider uppercase flex items-center gap-0.5">
                      <Shield className="w-3 h-3" /> 管理员
                    </span>
                  )}
                </div>

                <ChevronDown className={cn(
                  'w-4 h-4 text-[var(--cj-text-secondary)] transition-transform hidden md:block',
                  userMenuOpen && 'rotate-180'
                )} />
              </button>

              {/* 下拉菜单 */}
              {userMenuOpen && (
                <div
                  className="absolute right-0 top-full mt-2 w-56 rounded-xl overflow-hidden z-50 animate-scale-in border border-[var(--cj-border)]"
                  style={{ background: 'var(--cj-bg-card)', boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)' }}
                >
                  <div className="p-4 border-b border-[var(--cj-border)]">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-full border border-[var(--cj-gold)] overflow-hidden flex items-center justify-center bg-[var(--cj-bg-sidebar)] shrink-0">
                        {user?.avatar ? (
                          <Image src={user.avatar} alt={user?.nickname ? `${user.nickname}的头像` : '用户头像'} className="w-full h-full object-cover" width={44} height={44} unoptimized />
                        ) : (
                          <User className="w-5 h-5 text-[var(--cj-gold)]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {user?.nickname || '用户'}
                        </p>
                        <p className="text-xs text-[var(--cj-text-secondary)] truncate">{user?.email}</p>
                      </div>
                    </div>
                  </div>

                  <div className="p-2">
                    <Link
                      href="/profile"
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[var(--cj-text-secondary)] hover:text-white hover:bg-[rgba(255,255,255,0.04)] transition-colors"
                    >
                      <UserCircle className="w-4 h-4" />
                      个人中心
                    </Link>

                    {user?.role === 'admin' && (
                      <Link
                        href="/admin"
                        className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[var(--cj-text-secondary)] hover:text-white hover:bg-[rgba(255,255,255,0.04)] transition-colors md:hidden"
                      >
                        <Settings className="w-4 h-4" />
                        后台管理
                      </Link>
                    )}

                    <div className="my-2 h-[1px] bg-[var(--cj-border)]" />

                    <button
                      onClick={handleLogout}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[var(--error)] hover:bg-[var(--error-light)] transition-colors w-full"
                    >
                      <LogOut className="w-4 h-4" />
                      退出登录
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Link
              href="/login"
              className="cj-pill text-black font-semibold"
              style={{ background: 'var(--cj-generate-gradient)' }}
            >
              登录
            </Link>
          ))}

          {/* 移动端菜单按钮 */}
          {mounted && isAuthenticated && (
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden w-9 h-9 rounded-full border border-[var(--cj-border)] flex items-center justify-center text-[var(--cj-text-secondary)] hover:text-[var(--cj-gold)] transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* 移动端菜单 */}
        {mounted && mobileMenuOpen && isAuthenticated && (
          <div
            className="absolute top-full left-0 right-0 mt-2 mx-4 rounded-xl p-3 z-50 animate-scale-in border border-[var(--cj-border)]"
            style={{ background: 'var(--cj-bg-card)' }}
          >
            <nav className="flex flex-col gap-1">
              {navItems.map((item) => {
                const isActive = (item.id === 'workspace' && pathname === '/') || pathname === item.href;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className={cn(
                      'flex items-center gap-3 px-4 py-3 rounded-lg text-sm transition-colors',
                      isActive
                        ? 'text-[var(--cj-gold)] font-bold bg-[var(--cj-gold-selected-bg)]'
                        : 'text-[var(--cj-text-secondary)] hover:bg-[rgba(255,255,255,0.04)]'
                    )}
                  >
                    <item.icon className="w-5 h-5" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        )}
      </header>
    </>
  );
}
