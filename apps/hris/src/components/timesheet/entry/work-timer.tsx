"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Play, Pause, Square, RotateCcw, Timer } from "lucide-react";

const TIMER_STORAGE_KEY = "pspk-timesheet-timer-v1";
const TIMER_EVENT = "pspk-timesheet-timer-change";

interface StoredTimerState {
  status: "idle" | "running" | "paused";
  startedAtMs: number | null;
  accumulatedMs: number;
  initialWorkDate: string | null;
  initialStartMinute: number | null;
}

const EMPTY_TIMER: StoredTimerState = {
  status: "idle",
  startedAtMs: null,
  accumulatedMs: 0,
  initialWorkDate: null,
  initialStartMinute: null,
};

let cachedRaw: string | null | undefined = undefined;
let cachedParsed: StoredTimerState = EMPTY_TIMER;

function readTimerSnapshot(): StoredTimerState {
  if (typeof window === "undefined") return EMPTY_TIMER;
  try {
    const raw = window.localStorage.getItem(TIMER_STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = EMPTY_TIMER;
      return EMPTY_TIMER;
    }
    const parsed = JSON.parse(raw) as StoredTimerState;
    cachedParsed = parsed && typeof parsed.status === "string" ? parsed : EMPTY_TIMER;
    return cachedParsed;
  } catch {
    return EMPTY_TIMER;
  }
}

function getServerTimerSnapshot(): StoredTimerState {
  return EMPTY_TIMER;
}

function subscribeTimer(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => cb();
  window.addEventListener("storage", handler);
  window.addEventListener(TIMER_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(TIMER_EVENT, handler);
  };
}

function writeTimerState(next: StoredTimerState) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(next);
  cachedRaw = serialized;
  cachedParsed = next;
  window.localStorage.setItem(TIMER_STORAGE_KEY, serialized);
  window.dispatchEvent(new Event(TIMER_EVENT));
}

function formatClockElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getLocalDateAndMinute(): { workDate: string; minuteOfDay: number } {
  const now = new Date();
  const workDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const minuteOfDay = now.getHours() * 60 + now.getMinutes();
  return { workDate, minuteOfDay };
}

export interface TimerApplyPayload {
  workDate: string;
  mode: "RANGE" | "DURATION";
  startMinute: number | null;
  endMinute: number | null;
  durationMinutes: number;
}

interface WorkTimerProps {
  onApplyToForm: (payload: TimerApplyPayload) => void;
}

export function WorkTimer({ onApplyToForm }: WorkTimerProps) {
  const timer = useSyncExternalStore(
    subscribeTimer,
    readTimerSnapshot,
    getServerTimerSnapshot,
  );
  const [tickNow, setTickNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (timer.status !== "running") return;
    const id = window.setInterval(() => {
      setTickNow(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [timer.status]);

  const elapsedMs =
    timer.accumulatedMs +
    (timer.status === "running" && timer.startedAtMs ? Math.max(0, tickNow - timer.startedAtMs) : 0);

  const handleStart = () => {
    const nowMs = Date.now();
    const { workDate, minuteOfDay } = getLocalDateAndMinute();
    setTickNow(nowMs);
    writeTimerState({
      status: "running",
      startedAtMs: nowMs,
      accumulatedMs: timer.accumulatedMs,
      initialWorkDate: timer.initialWorkDate ?? workDate,
      initialStartMinute: timer.initialStartMinute ?? minuteOfDay,
    });
  };

  const handlePause = () => {
    const nowMs = Date.now();
    const extra = timer.startedAtMs ? Math.max(0, nowMs - timer.startedAtMs) : 0;
    writeTimerState({
      ...timer,
      status: "paused",
      startedAtMs: null,
      accumulatedMs: timer.accumulatedMs + extra,
    });
  };

  const handleReset = () => {
    writeTimerState(EMPTY_TIMER);
  };

  const handleApply = () => {
    const totalMs =
      timer.accumulatedMs +
      (timer.status === "running" && timer.startedAtMs
        ? Math.max(0, Date.now() - timer.startedAtMs)
        : 0);
    const elapsedMinutes = Math.max(1, Math.round(totalMs / 60000));
    const { workDate: currentDate } = getLocalDateAndMinute();
    const targetDate = timer.initialWorkDate ?? currentDate;
    const startMin = timer.initialStartMinute;

    if (
      startMin !== null &&
      targetDate === currentDate &&
      startMin + elapsedMinutes <= 1439
    ) {
      onApplyToForm({
        workDate: targetDate,
        mode: "RANGE",
        startMinute: startMin,
        endMinute: startMin + elapsedMinutes,
        durationMinutes: elapsedMinutes,
      });
    } else {
      onApplyToForm({
        workDate: targetDate,
        mode: "DURATION",
        startMinute: null,
        endMinute: null,
        durationMinutes: Math.min(1440, elapsedMinutes),
      });
    }

    writeTimerState(EMPTY_TIMER);
  };

  return (
    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
            timer.status === "running"
              ? "bg-[#102E50] text-[#F2AF3E]"
              : "bg-white border border-slate-200 text-slate-600"
          }`}
        >
          <Timer className="w-4 h-4" />
        </div>
        <div>
          <p className="text-[11px] font-semibold text-slate-500">Timer Kerja Langsung</p>
          <p className="text-base font-mono font-bold text-[#102E50]" aria-live="off">
            {formatClockElapsed(elapsedMs)}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {timer.status === "running" ? (
          <button
            type="button"
            onClick={handlePause}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer touch-manipulation"
          >
            <Pause className="w-3.5 h-3.5" />
            <span>Jeda</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleStart}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#102E50] hover:bg-[#1a4473] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer touch-manipulation"
          >
            <Play className="w-3.5 h-3.5 text-[#F2AF3E]" />
            <span>{timer.status === "paused" ? "Lanjutkan" : "Mulai"}</span>
          </button>
        )}

        {timer.status !== "idle" && (
          <>
            <button
              type="button"
              onClick={handleApply}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer touch-manipulation"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Isi ke Formulir</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="Atur ulang timer"
              className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer touch-manipulation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
