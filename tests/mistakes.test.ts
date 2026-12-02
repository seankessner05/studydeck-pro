import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeStudyDbs, studyDb } from "../src/study/db";
import { CLEAR_AFTER, backfillMistakes, dueIds, mistakeCounts, mutateProblem, recordMiss, recordReview } from "../src/study/mistakes";
import { addGeneratedProblems, answerProblem, getProblem, startPractice } from "../src/study/problems";
import { addGeneratedQuestions, answerQuestion, startQuiz } from "../src/study/questions";

afterAll(() => closeStudyDbs());
const DAY = 86_400_000;
const tmpDb = () => studyDb(fs.mkdtempSync(path.join(os.tmpdir(), "sd-mistakes-")));
const t0 = new Date(2026, 11, 1, 10);
const later = (days: number) => new Date(t0.getTime() + days * DAY + 60_000);

const monopoly = {
  stem: "A monopolist faces inverse demand P = 40 - Q and has marginal cost of 10. Find the profit-maximizing quantity.",
  givens: [{ name: "a", value: 40, label: "demand intercept" }, { name: "mc", value: 10, label: "marginal cost" }],
  steps: [{ name: "q", label: "Quantity", expr: "(a - mc) / 2", explain: "Set MR = 40 - 2Q equal to MC.", value: 15 }],
  answer: 15, unit: "", difficulty: 1 as const, quote: "q", section: "s",
};

describe("the review schedule", () => {
  it("brings a miss back after 1, 3 and 7 days, and clears it after three right in a row", () => {
    const db = tmpDb();
    const m = { kind: "question" as const, refId: "q1", course: "ECON300", noteId: "ECON300/n.md" };
    recordMiss(db, m, t0);
    expect(dueIds(db, "question", "ECON300", t0)).toEqual([]); // not due yet
    expect(dueIds(db, "question", "ECON300", later(1))).toEqual(["q1"]);
    // a right answer before it is due doesn't count
    recordReview(db, { ...m, correct: true, firstTry: true }, t0);
    expect(mistakeCounts(db, "ECON300", later(1)).dueQuestions).toBe(1);
    recordReview(db, { ...m, correct: true, firstTry: true }, later(1));
    expect(dueIds(db, "question", "ECON300", later(2))).toEqual([]);
    expect(dueIds(db, "question", "ECON300", later(1 + 3))).toEqual(["q1"]);
    recordReview(db, { ...m, correct: true, firstTry: true }, later(4));
    recordReview(db, { ...m, correct: true, firstTry: true }, later(4 + 7));
    expect(mistakeCounts(db, "ECON300", later(30))).toMatchObject({ open: 0, cleared: 1 });
    expect(CLEAR_AFTER).toBe(3);
  });

  it("a miss starts it over; a second try within the same run doesn't count", () => {
    const db = tmpDb();
    const m = { kind: "problem" as const, refId: "p1", course: "ECON301", noteId: null };
    recordMiss(db, m, t0);
    recordReview(db, { ...m, correct: true, firstTry: true }, later(1));
    recordReview(db, { ...m, correct: false, firstTry: false }, later(1)); // retry in the run: ignored
    recordReview(db, { ...m, correct: false, firstTry: true }, later(4));
    const row = db.prepare("SELECT streak, misses, interval_days FROM mistakes").get() as any;
    expect(row).toMatchObject({ streak: 0, misses: 2, interval_days: 1 });
  });
});

describe("new numbers for a practice problem, made by code", () => {
  const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };

  it("changes the givens, rewrites them in the text, and recomputes every step", () => {
    const v = mutateProblem(monopoly, seq(0.9, 0.1))!;
    const a = v.givens[0].value, mc = v.givens[1].value;
    expect(Number.isInteger(a) && Number.isInteger(mc)).toBe(true);
    expect(v.stem).toContain(`P = ${a} - Q`);
    expect(v.stem).toContain(`marginal cost of ${mc}.`);
    expect(v.answer).toBeCloseTo((a - mc) / 2);
    expect(v.answer).not.toBe(15);
  });

  it("keeps percents, shares and money written the way they were", () => {
    const p = { ...monopoly, stem: "Households spend 80% of extra income; the government spends $1,500 more. Find the change in GDP.", givens: [{ name: "mpc", value: 0.8, label: "MPC" }, { name: "dg", value: 1500, label: "spending" }], steps: [{ name: "y", label: "GDP", expr: "dg / (1 - mpc)", explain: "Multiplier.", value: 7500 }], answer: 7500 };
    const v = mutateProblem(p, seq(0.2, 0.8))!;
    expect(v.stem).toMatch(/spend \d+% of extra income/);
    expect(v.stem).toMatch(/\$\d{1,3},\d{3} more/);
    const mpc = v.givens[0].value;
    expect(mpc).toBeGreaterThan(0.05);
    expect(mpc).toBeLessThan(0.95);
    expect(v.stem).toContain(`${Math.round(mpc * 100)}%`);
  });

  it("leaves a problem alone when its text has a number that may depend on the givens, or a given isn't written once", () => {
    expect(mutateProblem({ ...monopoly, stem: monopoly.stem.replace("Find", "So MR = 40 - 2Q. Find") })).toBeUndefined(); // 40 twice
    expect(mutateProblem({ ...monopoly, stem: monopoly.stem + " At Q = 12 the price is 28." })).toBeUndefined(); // stray numbers
  });
});

describe("reviewing from the deck", () => {
  it("records misses when you answer, and serves due problems with new numbers that grade against the new answer", () => {
    const db = tmpDb();
    addGeneratedProblems(db, { id: "ECON301/m.md", course: "ECON301" }, "v1", [monopoly as any]);
    const id = (db.prepare("SELECT id FROM problems").get() as { id: string }).id;
    const run = startPractice(db, { course: "ECON301" }, t0);
    answerProblem(db, { runId: run.runId, problemId: id, submitted: "20" }, t0); // wrong
    expect(mistakeCounts(db, "ECON301", later(1)).dueProblems).toBe(1);

    const review = startPractice(db, { course: "ECON301", ids: dueIds(db, "problem", "ECON301", later(1)), variants: true }, later(1), () => 0.85);
    const pub = review.problems[0];
    expect(pub.id.startsWith("v-")).toBe(true);
    expect(pub.stem).not.toBe(monopoly.stem);
    const variant = getProblem(db, pub.id)!;
    expect(variant.baseId).toBe(id);
    const r = answerProblem(db, { runId: review.runId, problemId: pub.id, submitted: String(variant.answer) }, later(1));
    expect(r.correct).toBe(true);
    expect(db.prepare("SELECT streak FROM mistakes").get()).toMatchObject({ streak: 1 });
  });

  it("serves due questions as a quiz run", () => {
    const db = tmpDb();
    addGeneratedQuestions(db, { id: "ECON300/n.md", course: "ECON300" }, "v1", [{ kind: "single", stem: "Which way does AD shift when confidence rises?", options: ["Right", "Left", "No shift", "Up only"], answer: [0], explanation: "More spending at every price level.", quote: "q", section: "s" } as any]);
    const qid = (db.prepare("SELECT id FROM questions").get() as { id: string }).id;
    const run = startQuiz(db, { course: "ECON300" }, t0);
    answerQuestion(db, { runId: run.runId, questionId: qid, picked: [1] }, t0);
    const due = dueIds(db, "question", "ECON300", later(1));
    expect(startQuiz(db, { course: "ECON300", ids: due, length: due.length }, later(1)).questions.map((q) => q.id)).toEqual([qid]);
  });
});

describe("filling the deck from past answers", () => {
  const q = (stem: string) => ({ kind: "single", stem, options: ["Right", "Left", "No shift", "Up only"], answer: [0], explanation: "Because.", quote: "q", section: "s" }) as any;

  it("replays first-try answers through the deck's rules, and running it again changes nothing", () => {
    const db = tmpDb();
    addGeneratedQuestions(db, { id: "ECON300/n.md", course: "ECON300" }, "v1", [q("Which way does AD shift when confidence rises?"), q("Which way does AS shift when oil gets cheaper?"), q("Which way does LM shift when money supply rises?")]);
    addGeneratedProblems(db, { id: "ECON301/m.md", course: "ECON301" }, "v1", [monopoly as any]);
    const [q1, q2, q3] = (db.prepare("SELECT id FROM questions ORDER BY stem").all() as { id: string }[]).map((r) => r.id);
    const pid = (db.prepare("SELECT id FROM problems").get() as { id: string }).id;
    // history: q1 missed then right on the second try; q2 right; q3 missed, then right on a later day when it was due
    const r1 = startQuiz(db, { course: "ECON300" }, t0);
    answerQuestion(db, { runId: r1.runId, questionId: q1, picked: [1] }, t0);
    answerQuestion(db, { runId: r1.runId, questionId: q1, picked: [0] }, t0);
    answerQuestion(db, { runId: r1.runId, questionId: q2, picked: [0] }, t0);
    answerQuestion(db, { runId: r1.runId, questionId: q3, picked: [2] }, t0);
    const r2 = startQuiz(db, { course: "ECON300" }, later(1));
    answerQuestion(db, { runId: r2.runId, questionId: q3, picked: [0] }, later(1));
    const p1 = startPractice(db, { course: "ECON301" }, t0);
    answerProblem(db, { runId: p1.runId, problemId: pid, submitted: "20" }, t0);
    const live = db.prepare("SELECT kind, ref_id, due_at, streak, misses FROM mistakes ORDER BY kind, ref_id").all();
    db.exec("DELETE FROM mistakes"); // as if the deck hadn't existed yet

    expect(backfillMistakes(db)).toEqual({ questions: 2, problems: 1 });
    expect(db.prepare("SELECT kind, ref_id, due_at, streak, misses FROM mistakes ORDER BY kind, ref_id").all()).toEqual(live);
    expect(mistakeCounts(db, "all", later(30))).toMatchObject({ dueQuestions: 2, dueProblems: 1, open: 3 });
    expect(backfillMistakes(db)).toEqual({ questions: 0, problems: 0 });
    expect(mistakeCounts(db, "all", later(30)).open).toBe(3);
  });

  it("leaves an entry the deck already has alone", () => {
    const db = tmpDb();
    addGeneratedQuestions(db, { id: "ECON300/n.md", course: "ECON300" }, "v1", [q("Which way does AD shift when confidence rises?")]);
    const qid = (db.prepare("SELECT id FROM questions").get() as { id: string }).id;
    const run = startQuiz(db, { course: "ECON300" }, t0);
    answerQuestion(db, { runId: run.runId, questionId: qid, picked: [1] }, t0);
    db.prepare("UPDATE mistakes SET streak = 2").run();
    expect(backfillMistakes(db)).toEqual({ questions: 0, problems: 0 });
    expect((db.prepare("SELECT streak, misses FROM mistakes").get() as { streak: number; misses: number })).toEqual({ streak: 2, misses: 1 });
  });
});
