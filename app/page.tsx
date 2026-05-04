"use client";

import { useEffect, useRef, useState, useCallback } from "react";

// ── Types ──────────────────────────────────────────────────────────────────────
interface Subtask {
  id: string;
  text: string;
  done: boolean;
}

interface Task {
  id: string;
  member: string;
  text: string;
  done: boolean;
  subtasks: Subtask[];
}

type TimerStatus = "idle" | "running" | "paused" | "done";

const DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// ── Timer Hook ─────────────────────────────────────────────────────────────────
function useTimer() {
  const [status, setStatus] = useState<TimerStatus>("idle");
  const [startTime, setStartTime] = useState<Date | null>(null);
  const [pausedAt, setPausedAt] = useState<Date | null>(null);
  const [totalPausedMs, setTotalPausedMs] = useState(0);
  const [remaining, setRemaining] = useState(DURATION_MS);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const computeRemaining = useCallback(
    (st: Date | null, pa: Date | null, tp: number, s: TimerStatus) => {
      if (!st || s === "idle") return DURATION_MS;
      const now = s === "paused" && pa ? pa.getTime() : Date.now();
      const elapsed = now - st.getTime() - tp;
      return Math.max(0, DURATION_MS - elapsed);
    },
    []
  );

  // Load from DB on mount
  useEffect(() => {
    fetch("/api/timer")
      .then((r) => r.json())
      .then((data) => {
        const s = data.status as TimerStatus;
        const st = data.startTime ? new Date(data.startTime) : null;
        const pa = data.pausedAt ? new Date(data.pausedAt) : null;
        const tp = data.totalPausedMs ?? 0;
        setStatus(s);
        setStartTime(st);
        setPausedAt(pa);
        setTotalPausedMs(tp);
        setRemaining(computeRemaining(st, pa, tp, s));
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, [computeRemaining]);

  // Tick
  useEffect(() => {
    if (status === "running" && startTime) {
      const tick = () => {
        const rem = computeRemaining(startTime, null, totalPausedMs, "running");
        setRemaining(rem);
        if (rem <= 0) setStatus("done");
      };
      tick();
      intervalRef.current = setInterval(tick, 500);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [status, startTime, totalPausedMs, computeRemaining]);

  const start = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/timer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      });
      const data = await res.json();
      const st = new Date(data.startTime);
      setStartTime(st);
      setPausedAt(null);
      setTotalPausedMs(0);
      setStatus("running");
      setRemaining(DURATION_MS);
    } finally {
      setSaving(false);
    }
  };

  const pause = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/timer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "pause" }),
      });
      const data = await res.json();
      const pa = new Date(data.pausedAt);
      setPausedAt(pa);
      setStatus("paused");
    } finally {
      setSaving(false);
    }
  };

  const resume = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/timer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resume" }),
      });
      const data = await res.json();
      const tp = data.totalPausedMs;
      setTotalPausedMs(tp);
      setPausedAt(null);
      setStatus("running");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    setSaving(true);
    try {
      await fetch("/api/timer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      setStartTime(null);
      setPausedAt(null);
      setTotalPausedMs(0);
      setStatus("idle");
      setRemaining(DURATION_MS);
    } finally {
      setSaving(false);
    }
  };

  return { status, remaining, loaded, saving, start, pause, resume, reset };
}

// ── Task Panel Component ───────────────────────────────────────────────────────
function TaskPanel({
  member,
  name,
  role,
  emoji,
  colorKey,
  tasks,
  onAdd,
  onToggle,
  onDelete,
  onAddSub,
  onToggleSub,
  onDeleteSub,
}: {
  member: string;
  name: string;
  role: string;
  emoji: string;
  colorKey: "thanu" | "saanu" | "ilaku";
  tasks: Task[];
  onAdd: (member: string, text: string) => void;
  onToggle: (id: string, done: boolean) => void;
  onDelete: (id: string) => void;
  onAddSub: (taskId: string, text: string) => void;
  onToggleSub: (taskId: string, subId: string, done: boolean) => void;
  onDeleteSub: (taskId: string, subId: string) => void;
}) {
  const [input, setInput] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [subInputs, setSubInputs] = useState<Record<string, string>>({});

  const myTasks = tasks.filter((t) => t.member === member);
  const done = myTasks.filter((t) => t.done).length;
  const total = myTasks.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAdd = () => {
    const t = input.trim();
    if (!t) return;
    onAdd(member, t);
    setInput("");
  };

  const handleAddSub = (taskId: string) => {
    const t = (subInputs[taskId] || "").trim();
    if (!t) return;
    onAddSub(taskId, t);
    setSubInputs((prev) => ({ ...prev, [taskId]: "" }));
  };

  return (
    <div className={`member-panel panel-${colorKey}`}>
      {/* Header */}
      <div className="panel-header">
        <div className={`member-avatar avatar-${colorKey}`}>{emoji}</div>
        <div className="member-info">
          <div className={`member-name name-${colorKey}`}>{name}</div>
          <div className={`member-role ${colorKey === "saanu" ? "role-lead" : ""}`}>{role}</div>
        </div>
        <div className="progress-mini">
          <span className={`progress-pct name-${colorKey}`}>{pct}%</span>
          <div className="progress-bar-mini">
            <div className={`progress-bar-fill fill-${colorKey}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      {/* Tasks list */}
      <div className="tasks-area">
        {myTasks.length === 0 && (
          <div style={{ color: "var(--text-muted)", fontSize: 12, textAlign: "center", marginTop: 24, opacity: 0.6 }}>
            No tasks yet. Add your first!
          </div>
        )}
        {myTasks.map((task) => {
          const isExpanded = expanded.has(task.id);
          const subDone = task.subtasks.filter((s) => s.done).length;
          return (
            <div className="task-item" key={task.id}>
              <div className="task-row">
                <div
                  className={`custom-checkbox cb-${colorKey} ${task.done ? "checked" : ""}`}
                  onClick={() => onToggle(task.id, !task.done)}
                  role="checkbox"
                  aria-checked={task.done}
                  tabIndex={0}
                  onKeyDown={(e) => e.key === " " && onToggle(task.id, !task.done)}
                />
                <div className="task-content">
                  <div className={`task-text ${task.done ? "done" : ""}`}>{task.text}</div>
                  <div className="task-meta">
                    <button
                      className="task-expand-btn"
                      onClick={() => toggleExpand(task.id)}
                    >
                      <span style={{ transform: isExpanded ? "rotate(90deg)" : "none", display: "inline-block", transition: "transform 0.2s" }}>▶</span>
                      <span>{task.subtasks.length} subtask{task.subtasks.length !== 1 ? "s" : ""}{task.subtasks.length > 0 ? ` (${subDone}/${task.subtasks.length})` : ""}</span>
                    </button>
                  </div>
                </div>
                <button
                  className="task-delete-btn"
                  onClick={() => onDelete(task.id)}
                  title="Delete task"
                >×</button>
              </div>

              {/* Subtasks */}
              {isExpanded && (
                <div className="subtasks-area">
                  {task.subtasks.map((sub) => (
                    <div className="subtask-row" key={sub.id}>
                      <div
                        className={`subtask-checkbox scb-${colorKey} ${sub.done ? "checked" : ""}`}
                        onClick={() => onToggleSub(task.id, sub.id, !sub.done)}
                        role="checkbox"
                        aria-checked={sub.done}
                        tabIndex={0}
                        onKeyDown={(e) => e.key === " " && onToggleSub(task.id, sub.id, !sub.done)}
                      />
                      <span className={`subtask-text ${sub.done ? "done" : ""}`}>{sub.text}</span>
                      <button
                        className="subtask-delete"
                        onClick={() => onDeleteSub(task.id, sub.id)}
                        title="Delete subtask"
                      >×</button>
                    </div>
                  ))}
                  {/* Add subtask input */}
                  <div className="add-subtask-row">
                    <input
                      className="subtask-input"
                      placeholder="Add sub-todo…"
                      value={subInputs[task.id] || ""}
                      onChange={(e) =>
                        setSubInputs((prev) => ({ ...prev, [task.id]: e.target.value }))
                      }
                      onKeyDown={(e) => e.key === "Enter" && handleAddSub(task.id)}
                    />
                    <button className="add-subtask-btn" onClick={() => handleAddSub(task.id)} title="Add subtask">＋</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add task */}
      <div className="add-task-row">
        <input
          className="task-input"
          placeholder="Add a new task…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleAdd()}
        />
        <button
          className={`add-btn add-btn-${colorKey}`}
          onClick={handleAdd}
          title="Add task"
        >＋</button>
      </div>
    </div>
  );
}

// ── Format Time ────────────────────────────────────────────────────────────────
function formatTime(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return {
    h: String(h).padStart(2, "0"),
    m: String(m).padStart(2, "0"),
    s: String(s).padStart(2, "0"),
  };
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function BuildathonPage() {
  const { status, remaining, loaded, saving, start, pause, resume, reset } = useTimer();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);

  // Load tasks
  useEffect(() => {
    fetch("/api/tasks")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setTasks(data);
        setTasksLoaded(true);
      })
      .catch(() => setTasksLoaded(true));
  }, []);

  // Timer display class
  const pctLeft = remaining / DURATION_MS;
  let timerClass = "timer-display";
  if (status === "done") timerClass += " finished";
  else if (pctLeft < 0.05) timerClass += " critical";
  else if (pctLeft < 0.15) timerClass += " warning";

  const time = formatTime(remaining);

  // Status label
  const statusLabel = () => {
    if (!loaded) return null;
    if (status === "idle") return <span className="timer-status status-idle"><span className="status-dot" />Waiting to start</span>;
    if (status === "running") return <span className="timer-status status-running"><span className="status-dot" />Live — Timer Running</span>;
    if (status === "paused") return <span className="timer-status status-paused"><span className="status-dot" />Paused</span>;
    if (status === "done") return <span className="timer-status status-done"><span className="status-dot" />🎉 Time&apos;s Up! Build Complete!</span>;
  };

  // Overall progress
  const totalTasks = tasks.length;
  const doneTasks = tasks.filter((t) => t.done).length;
  const overallPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  // Task CRUD
  const addTask = async (member: string, text: string) => {
    const id = uid();
    const pos = tasks.filter((t) => t.member === member).length;
    const newTask: Task = { id, member, text, done: false, subtasks: [] };
    setTasks((prev) => [...prev, newTask]);
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add_task", id, member, text, position: pos }),
    });
  };

  const toggleTask = async (id: string, done: boolean) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done } : t)));
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_task", id, done }),
    });
  };

  const deleteTask = async (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_task", id }),
    });
  };

  const addSubtask = async (taskId: string, text: string) => {
    const id = uid();
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, subtasks: [...t.subtasks, { id, text, done: false }] } : t
      )
    );
    const pos = (tasks.find((t) => t.id === taskId)?.subtasks.length) ?? 0;
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add_subtask", id, taskId, text, position: pos }),
    });
  };

  const toggleSubtask = async (taskId: string, subId: string, done: boolean) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: t.subtasks.map((s) => (s.id === subId ? { ...s, done } : s)) }
          : t
      )
    );
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_subtask", id: subId, done }),
    });
  };

  const deleteSubtask = async (taskId: string, subId: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subId) } : t
      )
    );
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_subtask", id: subId }),
    });
  };

  const panelProps = {
    tasks,
    onAdd: addTask,
    onToggle: toggleTask,
    onDelete: deleteTask,
    onAddSub: addSubtask,
    onToggleSub: toggleSubtask,
    onDeleteSub: deleteSubtask,
  };

  return (
    <div className="page-wrapper">
      {/* ── TIMER ── */}
      <section className="timer-section">
        <div className="timer-title">⚡ Buildathon 2024 — 24 Hour Challenge</div>

        <div style={{ display: "flex", justifyContent: "center", alignItems: "baseline", gap: 0 }}>
          <span className={timerClass}>{time.h}</span>
          <span className="timer-sep">:</span>
          <span className={timerClass}>{time.m}</span>
          <span className="timer-sep">:</span>
          <span className={timerClass}>{time.s}</span>
        </div>

        <div className="timer-labels">
          <div className="timer-label-group"><span className="timer-label">Hours</span></div>
          <div style={{ width: 20 }} />
          <div className="timer-label-group"><span className="timer-label">Minutes</span></div>
          <div style={{ width: 20 }} />
          <div className="timer-label-group"><span className="timer-label">Seconds</span></div>
        </div>

        <div className="timer-controls">
          {loaded && status === "idle" && (
            <button id="btn-start" className="btn btn-start" onClick={start} disabled={saving}>
              ▶ Start Timer
            </button>
          )}
          {loaded && status === "running" && (
            <button id="btn-pause" className="btn btn-pause" onClick={pause} disabled={saving}>
              ⏸ Pause
            </button>
          )}
          {loaded && status === "paused" && (
            <button id="btn-resume" className="btn btn-resume" onClick={resume} disabled={saving}>
              ▶ Resume
            </button>
          )}
          {loaded && (status === "running" || status === "paused" || status === "done") && (
            <button id="btn-reset" className="btn btn-reset" onClick={reset} disabled={saving}>
              ↺ Reset
            </button>
          )}
        </div>

        <div style={{ marginTop: 8 }}>{statusLabel()}</div>
      </section>

      <div className="neon-divider" />

      {/* ── TEAM SECTION ── */}
      <div className="team-header">
        <span className="team-header-title">🚀 Build Plan &amp; Todo Tracker</span>
        <div className="overall-progress">
          <div className="overall-bar">
            <div className="overall-fill" style={{ width: `${overallPct}%` }} />
          </div>
          <span className="overall-pct">{overallPct}% overall</span>
        </div>
      </div>

      <div className="team-section" style={{ flex: 1 }}>
        {/* LEFT — Thanu */}
        <TaskPanel
          member="thanu"
          name="Thanu"
          role="Member"
          emoji="🌸"
          colorKey="thanu"
          {...panelProps}
        />

        {/* CENTER — Saanusan (Lead) */}
        <TaskPanel
          member="saanu"
          name="Saanusan"
          role="Lead ★"
          emoji="⚡"
          colorKey="saanu"
          {...panelProps}
        />

        {/* RIGHT — Ilaku */}
        <TaskPanel
          member="ilaku"
          name="Ilaku"
          role="Member"
          emoji="🔧"
          colorKey="ilaku"
          {...panelProps}
        />
      </div>

      {/* Saving indicator */}
      {saving && (
        <div className="saving-indicator">● SYNCING…</div>
      )}
    </div>
  );
}
