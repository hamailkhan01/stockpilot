"use client";

import { useSyncExternalStore } from "react";

const KEY = "stockpilot-approved-v1";
const listeners = new Set<() => void>();
let cache: string[] | null = null;
const EMPTY: string[] = [];

function load(): string[] {
  if (cache) return cache;
  try {
    cache = JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as string[];
  } catch {
    cache = [];
  }
  return cache;
}

function save(next: string[]) {
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next.slice(-500)));
  } catch {
    // storage blocked or full: approvals still work for this visit
  }
  listeners.forEach((l) => l());
}

export const approvals = {
  approve: (id: string) => save([...load().filter((x) => x !== id), id]),
  undo: (id: string) => save(load().filter((x) => x !== id)),
};

export function useApprovals(): string[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    load,
    () => EMPTY,
  );
}

/** CSV of purchase order lines with spreadsheet formulas neutralised. */
export function linesCsv(rows: string[][]): string {
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
