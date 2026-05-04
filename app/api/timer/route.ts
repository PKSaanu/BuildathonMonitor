import { neon } from "@neondatabase/serverless";
import { NextResponse } from "next/server";

const sql = neon(process.env.DATABASE_URL!);

async function ensureTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS buildathon_timer (
      id TEXT PRIMARY KEY DEFAULT 'main',
      start_time TIMESTAMPTZ,
      paused_at TIMESTAMPTZ,
      total_paused_ms BIGINT NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'idle',
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
}

export async function GET() {
  try {
    await ensureTable();
    const rows = await sql`SELECT * FROM buildathon_timer WHERE id = 'main'`;
    if (rows.length === 0) {
      return NextResponse.json({ status: "idle", startTime: null, pausedAt: null, totalPausedMs: 0 });
    }
    const row = rows[0];
    return NextResponse.json({
      status: row.status,
      startTime: row.start_time,
      pausedAt: row.paused_at,
      totalPausedMs: Number(row.total_paused_ms),
    });
  } catch (err) {
    console.error("Timer GET error:", err);
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await ensureTable();
    const body = await req.json();
    const { action } = body;

    if (action === "start") {
      const now = new Date().toISOString();
      await sql`
        INSERT INTO buildathon_timer (id, start_time, paused_at, total_paused_ms, status, updated_at)
        VALUES ('main', ${now}, NULL, 0, 'running', NOW())
        ON CONFLICT (id) DO UPDATE SET
          start_time = ${now},
          paused_at = NULL,
          total_paused_ms = 0,
          status = 'running',
          updated_at = NOW()
      `;
      return NextResponse.json({ ok: true, startTime: now });
    }

    if (action === "pause") {
      const now = new Date().toISOString();
      await sql`
        UPDATE buildathon_timer
        SET paused_at = ${now}, status = 'paused', updated_at = NOW()
        WHERE id = 'main' AND status = 'running'
      `;
      return NextResponse.json({ ok: true, pausedAt: now });
    }

    if (action === "resume") {
      // Calculate extra paused duration
      const rows = await sql`SELECT paused_at, total_paused_ms FROM buildathon_timer WHERE id = 'main'`;
      if (rows.length === 0) return NextResponse.json({ error: "No timer" }, { status: 400 });
      const { paused_at, total_paused_ms } = rows[0];
      const extraMs = paused_at ? Date.now() - new Date(paused_at).getTime() : 0;
      const newTotalPausedMs = Number(total_paused_ms) + extraMs;
      await sql`
        UPDATE buildathon_timer
        SET paused_at = NULL, total_paused_ms = ${newTotalPausedMs}, status = 'running', updated_at = NOW()
        WHERE id = 'main'
      `;
      return NextResponse.json({ ok: true, totalPausedMs: newTotalPausedMs });
    }

    if (action === "reset") {
      await sql`
        UPDATE buildathon_timer
        SET start_time = NULL, paused_at = NULL, total_paused_ms = 0, status = 'idle', updated_at = NOW()
        WHERE id = 'main'
      `;
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("Timer POST error:", err);
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }
}
