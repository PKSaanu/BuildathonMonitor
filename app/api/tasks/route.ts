import { neon } from "@neondatabase/serverless";
import { NextResponse } from "next/server";

const sql = neon(process.env.DATABASE_URL!);

async function ensureTables() {
  await sql`
    CREATE TABLE IF NOT EXISTS buildathon_tasks (
      id TEXT PRIMARY KEY,
      member TEXT NOT NULL,
      text TEXT NOT NULL,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS buildathon_subtasks (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES buildathon_tasks(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
}

export async function GET() {
  try {
    await ensureTables();
    const tasks = await sql`SELECT * FROM buildathon_tasks ORDER BY position ASC, created_at ASC`;
    const subtasks = await sql`SELECT * FROM buildathon_subtasks ORDER BY position ASC, created_at ASC`;

    const tasksWithSubs = tasks.map((t) => ({
      id: t.id,
      member: t.member,
      text: t.text,
      done: t.done,
      position: t.position,
      subtasks: subtasks
        .filter((s) => s.task_id === t.id)
        .map((s) => ({ id: s.id, text: s.text, done: s.done, position: s.position })),
    }));

    return NextResponse.json(tasksWithSubs);
  } catch (err) {
    console.error("Tasks GET error:", err);
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await ensureTables();
    const body = await req.json();
    const { action, id, taskId, member, text, done, position } = body;

    if (action === "add_task") {
      await sql`
        INSERT INTO buildathon_tasks (id, member, text, done, position)
        VALUES (${id}, ${member}, ${text}, false, ${position ?? 0})
      `;
      return NextResponse.json({ ok: true });
    }

    if (action === "toggle_task") {
      await sql`UPDATE buildathon_tasks SET done = ${done} WHERE id = ${id}`;
      return NextResponse.json({ ok: true });
    }

    if (action === "delete_task") {
      await sql`DELETE FROM buildathon_tasks WHERE id = ${id}`;
      return NextResponse.json({ ok: true });
    }

    if (action === "add_subtask") {
      await sql`
        INSERT INTO buildathon_subtasks (id, task_id, text, done, position)
        VALUES (${id}, ${taskId}, ${text}, false, ${position ?? 0})
      `;
      return NextResponse.json({ ok: true });
    }

    if (action === "toggle_subtask") {
      await sql`UPDATE buildathon_subtasks SET done = ${done} WHERE id = ${id}`;
      return NextResponse.json({ ok: true });
    }

    if (action === "delete_subtask") {
      await sql`DELETE FROM buildathon_subtasks WHERE id = ${id}`;
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("Tasks POST error:", err);
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }
}
