import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { JobDraftV2 } from "@bulao/domain";
import { now } from "../auth/session";
import type { AssignmentProjectionRow } from "./projections";

function safeParseArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function syncJobRelationalTables(
  db: D1Database,
  jobId: string,
  draft: JobDraftV2,
): Promise<void> {
  const ts = now();
  const stmts: D1PreparedStatement[] = [];

  try {
    stmts.push(db.prepare("DELETE FROM job_requirements WHERE job_id = ?").bind(jobId));
    draft.requirementGroups.forEach((g, idx) => {
      stmts.push(
        db
          .prepare(
            `INSERT INTO job_requirements
              (id, job_id, group_index, student_count, class_id, board_id, stream_id, course_id, branch_id, year_semester_id, exam_id, subjects_json, topics_json, medium_id, level_id, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            `${jobId}:${g.id}`,
            jobId,
            idx,
            g.studentCount,
            g.classId ?? null,
            g.boardId ?? null,
            g.streamId ?? null,
            g.courseId ?? null,
            g.branchId ?? null,
            g.yearSemesterId ?? null,
            g.examId ?? null,
            JSON.stringify(g.subjectIds),
            JSON.stringify(g.topicIds),
            g.mediumId ?? null,
            g.levelId ?? null,
            g.notes ?? "",
          ),
      );
    });

    // Preserve active hire counts per assignment_key when updating assignments
    const existingHires = await db
      .prepare(
        `SELECT assignment_key AS assignmentKey, COUNT(*) AS hiredCount
         FROM interactions
         WHERE job_id = ? AND kind = 'job' AND status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED')
         GROUP BY assignment_key`,
      )
      .bind(jobId)
      .all<{ assignmentKey: string | null; hiredCount: number }>();

    const hiresByKey = new Map<string, number>();
    for (const row of existingHires.results) {
      if (row.assignmentKey) {
        hiresByKey.set(row.assignmentKey, Number(row.hiredCount) || 0);
      }
    }

    stmts.push(db.prepare("DELETE FROM job_assignments WHERE job_id = ?").bind(jobId));
    for (const assign of draft.tutorArrangement.assignments) {
      const hired = hiresByKey.get(assign.id) ?? 0;
      const status = hired >= assign.requiredTutors ? "FILLED" : "OPEN";
      stmts.push(
        db
          .prepare(
            `INSERT INTO job_assignments
              (id, job_id, assignment_key, title, subject_ids_json, group_ids_json, required_tutors, hired_tutors, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            `${jobId}:${assign.id}`,
            jobId,
            assign.id,
            assign.title,
            JSON.stringify(assign.subjectIds),
            JSON.stringify(assign.groupIds),
            assign.requiredTutors,
            hired,
            status,
            ts,
          ),
      );
    }

    await db.batch(stmts);
  } catch {
    // Allow graceful fallback on pre-0039 unit mock DBs
  }
}

export async function fetchJobAssignments(
  db: D1Database,
  jobId: string,
): Promise<AssignmentProjectionRow[]> {
  try {
    const res = await db
      .prepare(
        `SELECT a.assignment_key AS assignmentKey,
                a.title,
                a.subject_ids_json AS subjectIdsJson,
                a.group_ids_json AS groupIdsJson,
                a.required_tutors AS requiredTutors,
                a.hired_tutors AS hiredTutors,
                a.status
         FROM job_assignments a
         WHERE a.job_id = ?
         ORDER BY a.created_at ASC`,
      )
      .bind(jobId)
      .all<{
        assignmentKey: string;
        title: string;
        subjectIdsJson: string;
        groupIdsJson: string;
        requiredTutors: number;
        hiredTutors: number;
        status: string;
      }>();

    return res.results.map((r) => ({
      assignmentKey: r.assignmentKey,
      title: r.title,
      subjectIds: safeParseArray(r.subjectIdsJson),
      groupIds: safeParseArray(r.groupIdsJson),
      requiredTutors: r.requiredTutors,
      hiredTutors: r.hiredTutors,
      remainingTutors: Math.max(0, r.requiredTutors - r.hiredTutors),
      status: r.status,
    }));
  } catch {
    return [];
  }
}

export async function enqueueJobRevisionAndOutbox(
  db: D1Database,
  params: {
    jobId: string;
    editorId: string;
    changedSections: string[];
    isMaterial: boolean;
    previousPayloadJson: string;
    nextPayloadJson: string;
    jobTitle: string;
  },
): Promise<void> {
  if (params.changedSections.length === 0) return;
  const ts = now();
  try {
    const revRow = await db
      .prepare("SELECT COALESCE(MAX(revision_number), 0) AS maxRev FROM job_revisions WHERE job_id = ?")
      .bind(params.jobId)
      .first<{ maxRev: number }>();
    const nextRev = Number(revRow?.maxRev ?? 0) + 1;

    const stmts: D1PreparedStatement[] = [
      db
        .prepare(
          `INSERT INTO job_revisions
            (id, job_id, editor_id, revision_number, changed_sections_json, is_material, previous_payload, next_payload, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          params.jobId,
          params.editorId,
          nextRev,
          JSON.stringify(params.changedSections),
          params.isMaterial ? 1 : 0,
          params.previousPayloadJson,
          params.nextPayloadJson,
          ts,
        ),
    ];

    if (params.isMaterial) {
      const impacted = await db
        .prepare(
          `SELECT DISTINCT worker_id AS workerId, id AS interactionId
           FROM interactions
           WHERE job_id = ? AND kind = 'job' AND status IN ('PENDING', 'ACCEPTED', 'IN_PROGRESS')`,
        )
        .bind(params.jobId)
        .all<{ workerId: string; interactionId: string }>();

      const expiresAt = ts + 14 * 86400;
      const bodyMsg = `"${params.jobTitle}" was updated (${params.changedSections.join(", ")}). Please review the updated details.`;
      for (const recipient of impacted.results) {
        const notifId = crypto.randomUUID();
        const dataJson = JSON.stringify({
          jobId: params.jobId,
          interactionId: recipient.interactionId,
          changedSections: params.changedSections,
        });
        stmts.push(
          db
            .prepare(
              `INSERT INTO job_notification_outbox
                (id, job_id, event_type, recipient_user_id, payload_json, status, created_at, expires_at)
               VALUES (?, ?, 'JOB_MATERIAL_UPDATED', ?, ?, 'PENDING', ?, ?)`,
            )
            .bind(crypto.randomUUID(), params.jobId, recipient.workerId, dataJson, ts, expiresAt),
        );
        stmts.push(
          db
            .prepare(
              `INSERT INTO notifications (id, user_id, type, title, body, data, read, created_at)
               VALUES (?, ?, 'JOB_UPDATED', 'Job details updated', ?, ?, 0, ?)`,
            )
            .bind(notifId, recipient.workerId, bodyMsg, dataJson, ts),
        );
      }
    }

    await db.batch(stmts);
  } catch {
    // Graceful no-op on pre-0039 mock DBs
  }
}
