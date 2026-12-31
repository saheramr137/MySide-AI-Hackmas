import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openDatabase } from "../src/infrastructure/database.js";
import { resetDemonstration } from "../src/modules/demo/reset.js";

test("a real database starts empty, survives reopening and cannot be reset to samples", () => {
  const dir = mkdtempSync(join(tmpdir(), "workspace-"));
  try {
    const path = join(dir, "real.db");
    const db = openDatabase(path, undefined, "accounts");
    try {
      for (const table of ["users", "orders", "tasks", "datasets", "saved_views"]) {
        expect(db.prepare("SELECT * FROM " + table).all()).toEqual([]);
      }
      expect(db.prepare("SELECT version FROM records_version").get()).toEqual({ version: 1 });
      expect(() => resetDemonstration(db)).toThrow("no demonstration");
      db.exec("INSERT INTO users VALUES ('user_001','Person','personal')");
    } finally {
      db.close();
    }
    const reopened = openDatabase(path, undefined, "accounts");
    try {
      expect(reopened.prepare("SELECT id FROM users").all()).toEqual([{ id: "user_001" }]);
      expect(reopened.prepare("SELECT * FROM orders").all()).toEqual([]);
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("registration refuses a demo file without erasing it", () => {
  const dir = mkdtempSync(join(tmpdir(), "workspace-"));
  try {
    const path = join(dir, "demo.db");
    const db = openDatabase(path);
    const orders = db.prepare("SELECT * FROM orders").all();
    db.close();
    expect(orders.length).toBeGreaterThan(0);
    expect(() => openDatabase(path, undefined, "accounts")).toThrow("demonstration data");
    const reopened = openDatabase(path);
    try {
      expect(reopened.prepare("SELECT * FROM orders").all()).toEqual(orders);
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
