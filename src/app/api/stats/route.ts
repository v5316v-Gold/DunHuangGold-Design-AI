/**
 * GET /api/stats
 * 个人中心统计：当前算力 + 今日/本月消耗（power_transactions 真实流水）。
 * 此前路由不存在，个人中心请求 404 后四项全显示 0（2026-12-24 真机测出）。
 */
import { NextRequest, NextResponse } from 'next/server';
import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { db } from '@/db';
import { users, powerTransactions } from '@/db/schema/_tables';
import { requireAuth } from '@/lib/auth';
import { randomUUID } from 'crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reqId() {
  return `req_${randomUUID()}`;
}

async function deductBetween(userId: string, from: Date, to: Date): Promise<number> {
  if (!db) return 0;
  const rows = await db
    .select({ total: sql<number>`coalesce(sum(-${powerTransactions.amount}), 0)` })
    .from(powerTransactions)
    .where(
      and(
        eq(powerTransactions.userId, userId),
        lt(powerTransactions.amount, 0),
        gte(powerTransactions.createdAt, from),
        lt(powerTransactions.createdAt, to),
      ),
    );
  return Number(rows[0]?.total ?? 0);
}

export async function GET(request: NextRequest) {
  const user = await requireAuth(request);
  if (!user) {
    return NextResponse.json(
      { requestId: reqId(), success: false, error: '未登录' },
      { status: 401 },
    );
  }
  if (!db) {
    return NextResponse.json(
      { requestId: reqId(), success: false, error: '数据库不可用' },
      { status: 503 },
    );
  }

  const [row] = await db
    .select({ power: users.power, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, user.userId))
    .limit(1);
  if (!row) {
    return NextResponse.json(
      { requestId: reqId(), success: false, error: '用户不存在' },
      { status: 404 },
    );
  }

  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const tomorrow = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  let todayDeduct = 0;
  let monthDeduct = 0;
  try {
    todayDeduct = await deductBetween(user.userId, dayStart, tomorrow);
    monthDeduct = await deductBetween(user.userId, monthStart, tomorrow);
  } catch {
    // 流水表不可用时消耗记 0，当前算力仍返回真实值
  }

  return NextResponse.json({
    requestId: reqId(),
    success: true,
    data: {
      user: { currentPower: row.power, createdAt: row.createdAt },
      statistics: {
        today: { deduct: todayDeduct },
        month: { deduct: monthDeduct },
      },
    },
    error: null,
  });
}
