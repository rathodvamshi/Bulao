import { describe, expect, it, vi } from "vitest";
import { areSamePhoneNumber, createUserSession, updateUserPhone } from "../src/modules/auth/repository";

describe("single active session per phone account", () => {
  it("recognizes Indian phone variants as the same identity", () => {
    expect(areSamePhoneNumber("+919999999991", "919999999991")).toBe(true);
    expect(areSamePhoneNumber("+91 99999-99991", "9999999991")).toBe(true);
    expect(areSamePhoneNumber("+919999999991", "+919999999992")).toBe(false);
  });

  it("canonicalizes legacy phone formats and revokes prior sessions before issuing the new one", async () => {
    const statements: { sql: string; values: unknown[] }[] = [];
    const user = { id: "existing-user", name: "Asha", area: "Pune", phone: "+919999999991" };
    const db = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            const statement = { sql, values };
            statements.push(statement);
            return { ...statement, all: async () => ({ results: [user] }) };
          },
        };
      },
      batch: vi.fn(async () => [
        { results: [] }, { results: [] }, { results: [] }, { results: [] }, { results: [] }, { results: [user] },
      ]),
    };

    const result = await createUserSession(
      db as never,
      "+919999999991",
      "hashed-new-session-token",
      1_800_000_000,
      1_802_592_000,
    );

    expect(result).toEqual(user);
    expect(db.batch).toHaveBeenCalledTimes(1);
    expect(statements).toHaveLength(7); // one ambiguity check, then six transactional statements
    expect(statements[0]!.sql).toContain("LIMIT 2");
    const batchStatements = statements.slice(1);
    expect(batchStatements[0]!.sql).toContain("WHERE NOT EXISTS");
    expect(batchStatements[0]!.sql).toContain("REPLACE(REPLACE(REPLACE");
    expect(batchStatements[1]!.sql).toContain("UPDATE users SET phone=?");
    expect(batchStatements[2]!.sql).toContain("UPDATE sessions SET revoked_at=? WHERE revoked_at IS NULL");
    expect(batchStatements[3]!.sql).toContain("UPDATE push_devices SET active=0");
    expect(batchStatements[4]!.sql).toContain("INSERT INTO sessions(hash,user_id,created_at,expires_at)");
    expect(batchStatements[2]!.values[0]).toBe(1_800_000_000);
  });

  it("stops before changing data when historical phone variants point to multiple accounts", async () => {
    const batch = vi.fn();
    const db = {
      prepare() {
        return { bind: () => ({ all: async () => ({ results: [{ id: "account-a" }, { id: "account-b" }] }) }) };
      },
      batch,
    };

    await expect(createUserSession(
      db as never,
      "+919999999991",
      "hashed-new-session-token",
      1_800_000_000,
      1_802_592_000,
    )).rejects.toMatchObject({ code: "PHONE_ACCOUNT_CONFLICT", status: 409 });
    expect(batch).not.toHaveBeenCalled();
  });

  it("updates a changed phone with an atomic uniqueness predicate", async () => {
    let updateSql = "";
    const db = {
      prepare(sql: string) {
        return {
          bind: () => ({
            first: async () => {
              updateSql = sql;
              return { id: "user-a" };
            },
          }),
        };
      },
    };

    await updateUserPhone(db as never, "user-a", "+919999999991", 1_800_000_000);
    expect(updateSql).toContain("NOT EXISTS");
    expect(updateSql).toContain("RETURNING id");
  });
});
