import { test, expect, type Page } from "@playwright/test";
import { makePdf } from "../tests/helpers/makepdf";
import { dragCandidates } from "../src/study/graphs";
import { templateById } from "../src/study/graphlib/index";
import { shockSpec } from "../src/study/graphlib/types";

/** Collects anything that should never happen on any screen: script errors and blocked-by-policy resources. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`error: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  return problems;
}

const api = async (page: Page, url: string) => (await page.request.get(url)).json();

/** Open a tab, then one of its sub-screens. */
async function goTo(page: Page, tab: string, sub?: string) {
  await page.locator(`[data-tab="${tab}"]`).click();
  if (!sub) return;
  // Practice and Learn have a row of sub-screens; Today's and Library's others are reached by links (or the address)
  if (["practice", "learn"].includes(tab)) await page.locator(`#subnav [data-sub="${sub}"]`).click();
  else if (!(await page.evaluate((h) => location.hash === h, `#/${tab}/${sub}`))) await page.evaluate((h) => { location.hash = h; }, `#/${tab}/${sub}`);
}

/** The study screens by their old names, now spread over the tabs. */
const PLACE: Record<string, [string, string]> = {
  today: ["today", "today"], progress: ["today", "progress"], cards: ["practice", "flashcards"], quiz: ["practice", "quiz"],
  problems: ["practice", "problems"], exam: ["practice", "tests"], tutor: ["learn", "tutor"],
};
async function openStudy(page: Page, sub?: string) {
  await page.goto("/");
  const [tab, s] = PLACE[sub ?? "cards"];
  await goTo(page, tab, s);
}

/** The hostile text must show up as text. If it ever ran, it set window.__xss; if it ever became markup, there is an <img src="x">. */
async function expectNothingRan(page: Page, where: string) {
  const state = await page.evaluate(() => ({ ran: (window as any).__xss ?? null, imgs: document.querySelectorAll('img[src="x"]').length, scripts: [...document.querySelectorAll("script")].filter((s) => s.textContent?.includes("__xss")).length }));
  expect(state, where).toEqual({ ran: null, imgs: 0, scripts: 0 });
}

test.describe("the five things that must always work", () => {
  test("flip a card and rate it", async ({ page }) => {
    const problems = watch(page);
    // Its own fresh card, so this works whatever the tests before it have already studied.
    const made = await page.request.post("/api/study/cards", { data: { course: "ECON301", front: `What is opportunity cost? (${Date.now()})`, back: "The value of the next best alternative." } });
    expect(made.ok()).toBe(true);
    await openStudy(page);
    const before = (await api(page, "/api/study/today?course=all")).accuracy.reviews;
    await page.locator("#startStudy").click();
    await expect(page.locator("#revealBtn")).toBeVisible();
    await expect(page.locator("[data-grade]")).toHaveCount(0);
    await page.locator("#revealBtn").click();
    await expect(page.locator("[data-grade]")).toHaveCount(4);
    await page.locator('[data-grade="3"]').click();
    await expect.poll(async () => (await api(page, "/api/study/today?course=all")).accuracy.reviews).toBe(before + 1);
    expect(problems).toEqual([]);
  });

  test("take a quiz to the end", async ({ page }) => {
    const problems = watch(page);
    await openStudy(page, "quiz");
    await page.locator("#startQuiz").click();
    await expect(page.locator("#exitQuiz")).toBeVisible();
    let answered = 0;
    // the results screen has no options and no "next" button
    for (let i = 0; i < 40 && (await page.locator("#studyBody [data-opt], #nextQ, #dragDot").count()); i++) {
      if (await page.locator("#nextQ").isVisible()) { await page.locator("#nextQ").click(); await page.waitForFunction(() => !document.querySelector("#nextQ")); continue; }
      // a drag question: check the dot where it starts (one click; the button goes away once the answer is in)
      if (await page.locator("#dragDot").count()) await page.locator("#checkAnswer").click();
      else {
        await page.locator("#studyBody [data-opt]").first().click();
        if (await page.locator("#checkAnswer").isVisible()) await page.locator("#checkAnswer").click();
      }
      await expect(page.locator("#nextQ")).toBeVisible();
      answered++;
    }
    expect(answered).toBeGreaterThan(2);
    // the quiz ended on its results screen, and the answers were recorded
    await expect(page.locator("#studyBody [data-opt]")).toHaveCount(0);
    const home = await api(page, "/api/study/quiz/home?course=all");
    expect(home.questions.filter((x: any) => x.asked > 0).length).toBeGreaterThan(2);
    expect(problems).toEqual([]);
  });

  test("answer a practice problem and see the worked steps", async ({ page }) => {
    const problems = watch(page);
    await openStudy(page, "problems");
    await page.locator("#startPractice").click();
    await expect(page.locator("#problemInput")).toBeVisible();
    const stem = await page.locator("#studyBody").innerText();
    await page.locator("#problemInput").fill(stem.includes("monopolist") ? "15" : stem.includes("saving per worker") ? "6.3" : "20");
    await page.locator("#checkProblem").click();
    await expect(page.locator("#nextP")).toBeVisible();
    await expect(page.locator("#studyBody")).toContainText(/correct|right/i);
    expect(problems).toEqual([]);
  });

  test("sit a mock exam and hand it in", async ({ page }) => {
    const problems = watch(page);
    await openStudy(page, "exam");
    await page.locator('[data-ex-preset="quick"]').click();
    // the exam page must never be sent an answer key: check what the server actually returns
    const started = page.waitForResponse((r) => r.url().includes("/api/study/exam/start"));
    await page.locator("[data-ex-start]").first().click();
    const sent = await (await started).text();
    expect(sent).toContain('"items"');
    expect(sent).not.toMatch(/"answer"|"explanation"|"steps"|"rubric"/);
    await expect(page.locator("#examHandIn")).toBeVisible({ timeout: 15_000 });
    const firstOptions = page.locator("#studyBody [data-ex-opt]");
    if (await firstOptions.count()) await firstOptions.first().click();
    page.once("dialog", (d) => d.accept());
    await page.locator("#examHandIn").click();
    await expect(page.locator("#examHandIn")).toHaveCount(0);
    await expect(page.locator("#studyBody")).toContainText(/\d+\s*(of|\/)\s*\d+|%/);
    expect(problems).toEqual([]);
  });

  test("open the plan and start its first step", async ({ page }) => {
    const problems = watch(page);
    await openStudy(page, "progress");
    await expect(page.getByText("Today's plan")).toBeVisible();
    await expect(page.locator("[data-plan-go]").first()).toBeVisible();
    await page.locator("[data-plan-go]").first().click();
    // whatever the step is, it takes you out of the Progress screen into doing something
    await expect(page.getByText("Today's plan")).toHaveCount(0);
    expect(problems).toEqual([]);
  });
});

test.describe("deleting and restoring", () => {
  test("a deleted card can be brought back with Undo", async ({ page }) => {
    await openStudy(page);
    const total = async () => (await api(page, "/api/study/today?course=all")).counts.total;
    const before = await total();
    await page.locator("[data-del-card]").first().click();
    await expect(page.locator("#toast")).toContainText("moved to trash");
    expect(await total()).toBe(before - 1);
    await page.locator("[data-toast-action]").click();
    await expect(page.locator("#toast")).toContainText("put back");
    expect(await total()).toBe(before);
  });

  test("the Trash list restores, keeps focus inside, and closes with Escape", async ({ page }) => {
    await openStudy(page);
    await page.locator("[data-del-card]").first().click();
    await expect(page.locator("#toast")).toContainText("moved to trash");
    const opener = page.locator("#studyBody [data-trash-open]");
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "Trash" });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("[data-trash-restore]")).toHaveCount(1);
    for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("#dialogPanel"))).toBe(true);
    await dialog.locator("[data-trash-restore]").click();
    await expect(dialog).toContainText("The trash is empty");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("a backup can be looked into without changing anything, then restored", async ({ page }) => {
    await openStudy(page, "progress");
    await page.locator("#studyBody [data-restore-open]").click();
    const dialog = page.getByRole("dialog", { name: "Restore a backup" });
    await dialog.locator("[data-restore-look]").last().click();
    await expect(dialog.getByRole("table")).toContainText("Flashcards");
    const before = (await api(page, "/api/study/backups")).length;
    await dialog.locator("[data-restore-go]").click();
    await page.waitForLoadState("load");
    await expect.poll(async () => (await api(page, "/api/study/backups")).length).toBe(before + 1);
    await expect(page.locator('[data-tab="today"]')).toBeVisible();
  });
});

test.describe("text typed into the app can never run as code", () => {
  test("hostile text in a note, card, question, problem and exam name is shown as text on every screen", async ({ page }) => {
    const problems = watch(page);
    await openStudy(page);
    await expect(page.locator("#studyBody")).toContainText("Hostile card");
    await expectNothingRan(page, "cards home");

    // every card, front and back
    await page.locator("#startStudy").click();
    await expect(page.locator("#revealBtn")).toBeVisible();
    let cards = 0;
    let sawHostileCard = false;
    for (let i = 0; i < 12 && (await page.locator("#revealBtn").isVisible()); i++) {
      await page.locator("#revealBtn").click();
      await expect(page.locator("[data-grade]")).toHaveCount(4);
      sawHostileCard ||= (await page.locator("#studyBody").innerText()).includes("Hostile card");
      await expectNothingRan(page, `card ${i} answer`);
      await page.locator('[data-grade="4"]').click();
      // Wait for what comes next (the next card, or the end of the session) instead of a fixed pause,
      // which was too short on a slower machine.
      await page.waitForFunction(() => !!document.querySelector("#revealBtn") || !document.querySelector("[data-grade]"));
      cards++;
    }
    expect(cards).toBeGreaterThan(1);
    expect(sawHostileCard).toBe(true);
    await expectNothingRan(page, "after the card session");

    // every question with its feedback
    await openStudy(page, "quiz");
    await expectNothingRan(page, "quiz home");
    await page.locator('[data-qlen="20"]').click();
    await page.locator("#startQuiz").click();
    await expect(page.locator("#exitQuiz")).toBeVisible();
    let sawHostileQuestion = false;
    for (let i = 0; i < 60 && (await page.locator("#studyBody [data-opt], #nextQ, #dragDot").count()); i++) {
      if (await page.locator("#nextQ").isVisible()) { await page.locator("#nextQ").click(); await page.waitForFunction(() => !document.querySelector("#nextQ")); continue; }
      sawHostileQuestion ||= (await page.locator("#studyBody").innerText()).includes("Hostile question");
      if (await page.locator("#dragDot").count()) await page.locator("#checkAnswer").click();
      else {
        await page.locator("#studyBody [data-opt]").last().click();
        if (await page.locator("#checkAnswer").isVisible()) await page.locator("#checkAnswer").click();
      }
      await expect(page.locator("#nextQ")).toBeVisible();
      await expectNothingRan(page, `quiz feedback ${i}`);
    }
    expect(sawHostileQuestion).toBe(true);

    // every problem with its worked solution
    await openStudy(page, "problems");
    await expectNothingRan(page, "problems home");
    await page.locator('[data-pr-len="10"]').click();
    await page.locator("#startPractice").click();
    await expect(page.locator("#giveUp")).toBeVisible();
    let sawHostileProblem = false;
    for (let i = 0; i < 6 && (await page.locator("#giveUp").isVisible()); i++) {
      sawHostileProblem ||= (await page.locator("#studyBody").innerText()).includes("Hostile problem");
      await page.locator("#hintBtn").click();
      await page.locator("#giveUp").click();
      await expect(page.locator("#nextP")).toBeVisible();
      await expectNothingRan(page, `problem solution ${i}`);
      await page.locator("#nextP").click();
      // the next problem, or the end of the practice set
      await page.waitForFunction(() => !!document.querySelector("#giveUp") || !document.querySelector("#nextP"));
    }
    expect(sawHostileProblem).toBe(true);

    for (const sub of ["tutor", "exam", "progress"]) {
      await openStudy(page, sub);
      // wait until the screen has loaded (the loading dots are gone), so the check below looks at real content
      await page.waitForFunction(() => !document.querySelector("#studyBody .dots") && document.querySelector("#studyBody")!.textContent!.length > 200);
      await expectNothingRan(page, sub);
    }
    await expect(page.locator("#studyBody")).toContainText("Hostile");

    // the note list and the note itself
    await page.locator('[data-tab="library"]').click();
    await page.locator('[data-open*="hostile"]').click();
    await expect(page.locator("#sourceBody")).toContainText("javascript:alert(1)");
    await expectNothingRan(page, "note viewer");
    expect(await page.locator("#sourceBody a").count()).toBe(0);

    // the trash list and the undo message carry the card's text too
    await page.keyboard.press("Escape");
    await openStudy(page);
    await page.locator("[data-del-card]").first().click();
    await expect(page.locator("#toast")).toContainText("moved to trash");
    await page.locator("#studyBody [data-trash-open]").click();
    await expectNothingRan(page, "trash list");
    await page.getByRole("dialog").locator("[data-trash-restore]").first().click();
    expect(problems).toEqual([]);
  });

  test("a cited answer still links to its passage when the quote has an apostrophe and an ampersand", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await goTo(page, "learn", "ask");
    await page.locator("#q").fill("What is fixed cost?");
    await page.locator("#send").click();
    const chip = page.locator("#messages button.cite").first();
    await expect(chip).toBeVisible();
    await expect(chip).toHaveText("1");
    await expect(chip).toHaveAttribute("data-quote", "A firm's fixed cost doesn't change with output & is paid even at Q = 0");
    await chip.click();
    await expect(page.locator("#sourceBody .hl")).toContainText("A firm's fixed cost doesn't change with output & is paid even at Q = 0");
    expect(problems).toEqual([]);
  });
});

test.describe("the browser enforces the security rules too", () => {
  test("the page runs no inline script and loads nothing from elsewhere", async ({ page }) => {
    const blocked: string[] = [];
    await page.exposeFunction("__reportViolation", (d: string) => blocked.push(d));
    await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => (window as any).__reportViolation(`${e.violatedDirective} ${e.blockedURI}`)));
    const outside: string[] = [];
    page.on("request", (r) => {
      if (!r.url().startsWith("http://localhost:") && !r.url().startsWith("data:")) outside.push(r.url());
    });
    await openStudy(page, "progress");
    await page.locator('[data-tab="library"]').click();
    await page.locator('[data-tab="learn"]').click();
    expect(blocked).toEqual([]);
    expect(outside).toEqual([]);
    // an injected inline script is refused by the policy
    await page.evaluate(() => {
      const s = document.createElement("script");
      s.textContent = "window.__inline = 1";
      document.head.appendChild(s);
    });
    expect(await page.evaluate(() => (window as any).__inline ?? null)).toBeNull();
  });

  test("the server refuses a body that isn't JSON, even from its own page", async ({ page }) => {
    await page.goto("/");
    const status = await page.evaluate(async () => (await fetch("/api/settings", { method: "POST", headers: { "content-type": "text/plain" }, body: '{"newPerDay":99}' })).status);
    expect(status).toBe(415);
  });
});

test.describe("fixing cards while studying", () => {
  test("undo a rating, edit a card, and flag one out of the session", async ({ page }) => {
    const problems = watch(page);
    for (let i = 0; i < 3; i++) {
      const made = await page.request.post("/api/study/cards", { data: { course: "ECON300", front: `Fix-me card ${i} ${Date.now()}`, back: "Some answer." } });
      expect(made.ok()).toBe(true);
    }
    await openStudy(page);
    await page.locator("#startStudy").click();
    const reviews = async () => (await api(page, "/api/study/today?course=all")).accuracy.reviews;
    const question = () => page.locator("#studyBody .flip > div").nth(1).innerText();
    const before = await reviews();

    // rate, then undo: the card comes back with its answer showing, and the review is gone
    await page.locator("#revealBtn").click();
    const front = await question();
    await page.locator('[data-grade="4"]').click();
    await expect(page.locator("#toast")).toContainText("Rated Easy");
    expect(await reviews()).toBe(before + 1);
    await page.locator("[data-toast-action]").click();
    await expect(page.locator("[data-grade]")).toHaveCount(4);
    expect(await question()).toBe(front);
    expect(await reviews()).toBe(before);

    // edit the wording
    await page.locator("[data-ct-edit]").click();
    await page.locator('[data-ct-field="back"]').fill("A better answer, in my own words.");
    await page.locator("[data-ct-form] button:not([type])").click();
    await expect(page.locator("#toast")).toContainText("Card saved");
    await expect(page.locator("#studyBody")).toContainText("A better answer, in my own words.");
    await expect(page.locator("#studyBody")).toContainText("edited by you");

    // flag it: it leaves the session; undo puts it back
    const left = await page.locator("#studyBody").innerText();
    await page.locator("[data-ct-flag-open]").click();
    await page.locator('[data-ct-flag="unclear"]').click();
    await expect(page.locator("#toast")).toContainText("flagged");
    await page.locator("[data-toast-action]").click();
    await expect.poll(question).toBe(front);
    expect(left).toContain("A better answer");
    expect(problems).toEqual([]);
  });
});

test.describe("math", () => {
  test("formulas on a card are typeset, dollar amounts are not, and a broken formula is refused", async ({ page }) => {
    const problems = watch(page);
    const stamp = Date.now();
    const made = await page.request.post("/api/study/cards", { data: { course: "ECON300", front: `A $5 rebate with \\(MPC = 0.75\\): what is \\(\\frac{1}{1 - MPC}\\)? (${stamp})`, back: "\\(\\frac{1}{1 - 0.75} = 4\\)" } });
    expect(made.ok()).toBe(true);
    const broken = await page.request.post("/api/study/cards", { data: { course: "ECON300", front: "Broken \\(\\frac{1}{2\\)", back: "x" } });
    expect(broken.status()).toBe(400);
    expect((await broken.json()).error).toContain("formula can't be shown");

    await openStudy(page);
    await page.locator("#startStudy").click();
    // find our card in the session (it is new, so it is in today's queue); read the card itself, once the player is up
    const body = page.locator("#studyBody .flip");
    const position = page.locator("#studyBody").getByText(/^\d+ \/ \d+$/);
    await expect(page.locator("#revealBtn")).toBeVisible();
    for (let i = 0; i < 30 && !(await body.innerText()).includes(String(stamp)); i++) {
      const at = await position.innerText();
      await page.locator("#revealBtn").click();
      await page.locator('[data-grade="3"]').click();
      await expect(position).not.toHaveText(at);
      await expect(page.locator("#revealBtn")).toBeVisible();
    }
    await expect(body).toContainText(String(stamp));
    await expect(body.locator(".katex")).toHaveCount(2);
    await expect(body).toContainText("$5 rebate"); // money stays text
    await page.locator("#revealBtn").click();
    await expect(body.locator(".katex")).toHaveCount(3);
    expect(await body.locator(".katex-error").count()).toBe(0);
    expect(problems).toEqual([]);
  });
});

test.describe("adding a PDF", () => {
  test("Add PDF on the Notes screen puts the PDF in the Inbox, split by page", async ({ page }, info) => {
    const problems = watch(page);
    // its own file per run (desktop and phone share one server, and the same bytes are only ever added once)
    const pdf = Buffer.from(makePdf([`Monetary policy shifts the LM curve in the IS-LM model (${info.project.name} ${Date.now()}).`, "A second page about fiscal policy."]));
    const name = `Handout ${info.project.name}`;
    await page.goto("/");
    await page.locator('[data-tab="library"]').click();
    await page.locator("#pdfInput").setInputFiles({ name: `${name}.pdf`, mimeType: "application/pdf", buffer: pdf });
    await expect(page.locator("#toast")).toContainText(`Added “${name}” (2 pages) to your Inbox`);
    await page.locator("[data-toast-action]").click();
    await expect(page.locator("main")).toContainText("Inbox");
    await page.locator('[data-tab="library"]').click();
    await expect(page.locator("#notesGrid")).toContainText(name);
    // the same file again is recognised, not added twice
    await page.locator("#pdfInput").setInputFiles({ name: "copy.pdf", mimeType: "application/pdf", buffer: pdf });
    await expect(page.locator("#toast")).toContainText("already added");
    expect(problems).toEqual([]);
  });
});

test.describe("mistake review", () => {
  test("due mistakes show on Quiz and Problems; a problem comes back with new numbers", async ({ page }) => {
    const problems = watch(page);
    const hook = await page.request.post("/api/__test/mistakes-due", { data: {} });
    expect(hook.status(), await hook.text()).toBe(200);
    await openStudy(page, "problems");
    const banner = page.locator("[data-mistakes='problems']");
    await expect(banner).toBeVisible();
    await banner.click();
    const stem = page.locator("#studyBody").getByText(/A monopolist faces inverse demand P = \d+ - Q/);
    await expect(stem).toBeVisible();
    await expect(page.locator("#studyBody")).not.toContainText("P = 40 - Q and has marginal cost of 10.");
    await page.locator("#exitPractice").click();
    await page.locator('#subnav [data-sub="quiz"]').click();
    await page.locator("[data-mistakes='quiz']").click();
    await expect(page.locator("#studyBody")).toContainText("Which cost does not change with output?");
    expect(problems).toEqual([]);
  });
});

test.describe("search", () => {
  test("searching notes ranks matches and marks the matching words; a match opens the note", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.locator('[data-tab="library"]').click();
    await page.locator("#notesSearch").fill("marginal revenue");
    await expect(page.locator("#notesGrid")).toContainText("best first");
    await expect(page.locator("#notesGrid mark").first()).toBeVisible();
    await expect(page.locator("#notesGrid [data-open]").first()).toContainText("Monopoly pricing");
    await page.locator("#notesGrid [data-open]").first().click();
    await expect(page.locator("#source")).toBeVisible();
    await page.locator("#notesSearch").fill("zzzz qqqq");
    await expect(page.locator("#notesGrid")).toContainText("No notes match that search.");
    expect(problems).toEqual([]);
  });
});

test.describe("step by step", () => {
  test("a problem worked step by step: each step checked, its value shown, and a step score at the end", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.locator('[data-course="ECON300"]').dispatchEvent("click");
    await expect(page.locator("main")).toContainText("Macroeconomics");
    await goTo(page, "practice", "problems");
    await page.locator("#startPractice").click();
    await page.locator("#stepMode").click();
    await expect(page.locator("#studyBody")).toContainText("Step 1 of 2: Output per worker");
    // a wrong first step: marked, and the right value given so the next step can still be done
    await page.locator("#stepInput").fill("20");
    await page.locator("#checkStep").click();
    await expect(page.locator("#studyBody")).toContainText("the app's value: 21");
    await expect(page.locator("#studyBody")).toContainText("Step 2 of 2: Saving per worker");
    await page.locator("#stepInput").fill("6.3");
    await page.locator("#stepInput").press("Enter");
    await expect(page.locator("#nextP")).toBeVisible();
    await expect(page.locator("#studyBody")).toContainText("Steps right: 1 of 2 (50%)");
    expect(problems).toEqual([]);
  });
});

test.describe("drag the equilibrium", () => {
  test("drag the dot (mouse, then keys), check, and see which mistake it was and the right point", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.locator('[data-course="ECON196"]').dispatchEvent("click");
    await expect(page.locator("main")).toContainText("Accounting");
    await goTo(page, "practice", "quiz");
    await page.locator("#startQuiz").click();
    const dot = page.locator("#dragDot");
    await expect(dot).toBeVisible();
    // first try: leave the dot on the old equilibrium
    await page.locator("#checkAnswer").click();
    await expect(page.locator("#studyBody")).toContainText("That's the old equilibrium");
    await expect(page.locator("#studyBody figure")).toContainText("New equilibrium");
    await page.locator("#nextQ").click();
    // second try (asked again at the end): drag to the right spot with the pointer, fine-tune with the keys
    await expect(dot).toBeVisible();
    const svg = page.locator("[data-drag-graph]");
    const box = (await svg.boundingBox())!;
    // the graph is 420 x 300 units with margins 56 / 64 / 30 / 44; x 60 of 100, y 9 of 20
    const at = (x: number, y: number) => ({ x: box.x + ((56 + (x / 100) * 300) / 420) * box.width, y: box.y + ((256 - (y / 20) * 226) / 300) * box.height });
    const p = at(58, 9);
    await page.mouse.click(p.x, p.y);
    await dot.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(page.locator("#studyBody")).toContainText("Right. The new equilibrium is where MS′ meets MD");
    await expect(page.locator("#studyBody")).toContainText("Interest rate falls");

    // then walk through it on the graph: three steps, each drawn by the app, each with a quote from the note
    await page.locator("[data-walk]").click();
    const dlg = page.locator("#dialogPanel");
    await expect(dlg).toContainText("Step 1 of 3");
    await expect(dlg).toContainText("Start where MS meets MD at point E.");
    await expect(dlg.locator("figure svg")).toBeVisible();
    await page.locator("[data-wt-next]").click();
    await expect(dlg).toContainText("Buying bonds raises the money supply, so MS moves right to MS′.");
    await expect(dlg.locator("figure svg")).toContainText("MS′");
    await page.locator("[data-wt-next]").click();
    await expect(dlg.locator("figure svg")).toContainText("E′");
    await page.locator("[data-wt-next]").click(); // Done
    await expect(dlg).toHaveCount(0);
    expect(problems).toEqual([]);
  });
});

test.describe("graphs", () => {
  test("a quiz question shows its graph, drawn by the app and described for screen readers", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    // on a phone the class list sits in a closed drawer; choosing the class directly is enough here
    await page.locator('[data-course="ECON300"]').dispatchEvent("click");
    await expect(page.locator("main")).toContainText("Macroeconomics");
    await goTo(page, "practice", "quiz");
    await page.locator("#startQuiz").click();
    const figure = page.locator("#studyBody figure svg[role=img]");
    await expect(figure).toBeVisible();
    await expect(figure).toHaveAttribute("aria-label", /SS where sf\(k\) meets \(n\+d\)k, at Capital per worker \(k\) = 81, Investment per worker = 8\.1/);
    await expect(figure.locator("path")).not.toHaveCount(0);
    await expect(figure).toContainText("SS");
    await expect(figure).toContainText("81");
    expect(problems).toEqual([]);
  });
});

test.describe("today", () => {
  test("Study opens on Today; Start walks the plan step by step, and the run can be resumed", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.evaluate(() => localStorage.removeItem("today-run"));
    await page.locator('[data-tab="today"]').click();
    await expect(page.getByRole("heading", { name: "Today's plan" })).toBeVisible();
    await expect(page.locator("#studyBody")).toContainText("Exam 2");
    await expect(page.locator("#studyBody")).toContainText("To raise it:");
    // the seeded Exam 2 is 5 days out: no cram mode
    await expect(page.locator("#studyBody")).not.toContainText("Cram mode");
    await page.locator('[data-today-min="90"]').click();
    await expect(page.locator('[data-today-min="90"]')).toHaveAttribute("aria-pressed", "true");
    // the 90-minute plan has loaded (not just the button): its budget line says so
    await expect(page.locator("#studyBody")).toContainText("of your 90 minutes");
    const steps = await page.locator("#studyBody [data-plan-steps] > li").count();
    expect(steps).toBeGreaterThan(0);

    await page.locator("[data-today-start]").click();
    const bar = page.locator("#todayBar");
    await expect(bar).toBeVisible();
    await expect(bar).toContainText(`step 1 of ${steps}`);

    // leave and come back: Today offers to continue
    await page.reload();
    await page.locator('[data-tab="today"]').click();
    await expect(page.locator("[data-today-resume]")).toBeVisible();
    await page.locator("[data-today-resume]").click();
    await expect(bar).toContainText(`step 1 of ${steps}`);

    for (let i = 0; i < steps; i++) {
      await expect(bar).toContainText(`step ${i + 1} of ${steps}`);
      await bar.locator("[data-today-next]").click();
    }
    await expect(page.getByRole("heading", { name: "Done for today" })).toBeVisible();
    await expect(bar).toBeHidden();
    expect(problems).toEqual([]);
  });
});

test.describe("inbox", () => {
  test("suggests a class for an unfiled note and files it in one tap; says nothing for a non-class note", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "runs once: filing the note changes the test data the phone run shares");
    const problems = watch(page);
    await page.goto("/");
    await goTo(page, "library", "inbox");
    const pricing = page.locator("#notesGrid > div", { hasText: "Pricing review" });
    await expect(pricing).toContainText("Microeconomics");
    await expect(page.locator("#notesGrid > div", { hasText: "Visa appointment" }).locator("[data-file-to]")).toHaveCount(0);
    await pricing.locator("[data-file-to]").click();
    await expect(page.locator("#toast")).toContainText("Filed under Microeconomics");
    await expect(page.locator("#notesGrid")).not.toContainText("Pricing review");
    expect(problems).toEqual([]);
  });
});

test.describe("the look", () => {
  test("night study is the default look", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/dark/);
    const look = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, font: getComputedStyle(document.body).fontFamily }));
    expect(look.bg).toBe("rgb(8, 11, 22)");
    expect(look.font).toContain("Inter");
  });
});

test.describe("icons", () => {
  test("every icon draws", async ({ page }) => {
    await page.goto("/");
    const empty = await page.evaluate(async () => {
      const { icon, ICON_NAMES } = await import("/js/icons.js");
      const box = document.createElement("div");
      return ICON_NAMES.filter((n: string) => {
        box.innerHTML = icon(n);
        const svg = box.querySelector("svg");
        return !svg || svg.children.length === 0;
      });
    });
    expect(empty).toEqual([]);
  });
});

test.describe("getting around", () => {
  // only Practice and Learn have a second row; Today and Library are one screen each (with links to the rest)
  const TABS: Record<string, string[]> = {
    today: [],
    practice: ["Quiz", "Problems", "Flashcards", "Practice tests", "Mistakes"],
    learn: ["Ask", "Tutor", "Graphs"],
    library: [],
  };

  test("four tabs, each with its own sub-screens", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    for (const [tab, subs] of Object.entries(TABS)) {
      await page.locator(`[data-tab="${tab}"]`).click();
      for (const other of Object.keys(TABS)) await expect(page.locator(`[data-tab="${other}"]`)).toHaveAttribute("aria-selected", String(other === tab));
      if (subs.length) await expect(page.locator("#subnav [data-sub]")).toHaveText(subs);
      else await expect(page.locator("#subnavRow")).toBeHidden();
    }
    expect(problems).toEqual([]);
  });

  test("Today links to Progress, and the Today tab brings you back", async ({ page }) => {
    await page.goto("/");
    await goTo(page, "today");
    await page.locator('#studyBody a[href="#/today/progress"]').click();
    await expect(page).toHaveURL(/#\/today\/progress$/);
    await expect(page.locator("#studyBody")).toContainText("Every lecture");
    await page.locator('[data-tab="today"]').click();
    await expect(page).toHaveURL(/#\/today\/today$/);
  });

  test("a reload keeps your place", async ({ page }) => {
    await page.goto("/");
    await goTo(page, "practice", "problems");
    await expect(page).toHaveURL(/#\/practice\/problems$/);
    await page.reload();
    await expect(page.locator('#subnav [data-sub="problems"]')).toHaveAttribute("aria-current", "page");
    await expect(page.locator('[data-tab="practice"]')).toHaveAttribute("aria-selected", "true");
  });

  test("old and broken links open the right place", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/#/nope/x");
    await expect(page.locator('[data-tab="today"]')).toHaveAttribute("aria-selected", "true");
    await page.goto("/#/quiz");
    await page.reload();
    await expect(page.locator('[data-tab="practice"]')).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('#subnav [data-sub="quiz"]')).toHaveAttribute("aria-current", "page");
    expect(problems).toEqual([]);
  });

  test("leaving a quiz mid-way and coming back keeps your place", async ({ page }) => {
    await openStudy(page, "quiz");
    await page.locator("#startQuiz").click();
    // wait for the first question to draw before deciding what kind it is
    await expect(page.locator("#studyBody [data-opt], #dragDot").first()).toBeVisible();
    if (await page.locator("#dragDot").count()) await page.locator("#checkAnswer").click();
    else {
      await page.locator("#studyBody [data-opt]").first().click();
      if (await page.locator("#checkAnswer").isVisible()) await page.locator("#checkAnswer").click();
    }
    await expect(page.locator("#nextQ")).toBeVisible();
    const before = await page.locator("#studyBody").innerText();
    await page.locator('[data-tab="library"]').click();
    await page.locator('[data-tab="practice"]').click();
    await expect(page.locator("#exitQuiz")).toBeVisible();
    await expect(page.locator("#nextQ")).toBeVisible();
    expect(await page.locator("#studyBody").innerText()).toBe(before);
  });

  test("no sideways scrolling on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    for (const tab of Object.keys(TABS)) {
      await page.locator(`[data-tab="${tab}"]`).click();
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(wide, tab).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("class switcher and jump palette", () => {
  test("the class switcher shows countdowns and changes what you see", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.locator("#scopeBtn").click();
    const row = page.locator('#classMenu [data-course="ECON301"]');
    await expect(row).toContainText(/\d+ DAYS?/);
    await row.click();
    await expect(page.locator("#classMenu")).toBeHidden();
    await expect(page.locator("#scopeCode")).toHaveText("ECON301");
    await goTo(page, "library", "notes");
    await expect(page.locator("#notesGrid")).toContainText("Theory of costs");
    await expect(page.locator("#notesGrid")).not.toContainText("Golden rule");
    expect(problems).toEqual([]);
  });

  for (const key of ["Meta+k", "Control+k"]) {
    test(`${key} jumps to a screen and to a note`, async ({ page }) => {
      const problems = watch(page);
      await page.goto("/");
      await expect(page.locator('[data-tab="today"]')).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press(key);
      await page.locator("#pickerInput").fill("tests");
      await page.keyboard.press("Enter");
      await expect(page.locator('[data-tab="practice"]')).toHaveAttribute("aria-selected", "true");
      await expect(page.locator('#subnav [data-sub="tests"]')).toHaveAttribute("aria-current", "page");
      await page.keyboard.press(key);
      await page.locator("#pickerInput").fill("monopoly pri");
      await expect(page.locator('#pickerList [data-pick^="note:"]').first()).toBeVisible();
      await page.locator('#pickerList [data-pick^="note:"]').first().click();
      await expect(page.locator("#sourceTitle")).toContainText("Monopoly pricing");
      expect(problems).toEqual([]);
    });
  }
});

test.describe("scrolling and motion", () => {
  test("the reading bar follows the scroll", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    await page.goto("/");
    await goTo(page, "library", "notes");
    await expect(page.locator("#notesGrid > div").first()).toBeVisible();
    await page.locator("#notesGrid").evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect.poll(async () => page.evaluate(() => document.getElementById("readbar")!.getBoundingClientRect().width / document.getElementById("topbar")!.getBoundingClientRect().width)).toBeGreaterThan(0.9);
  });

  test("with reduced motion, content that would fade in is shown at once", async ({ page }) => {
    await page.goto("/");
    const shown = await page.evaluate(async () => {
      const el = document.createElement("div");
      el.className = "reveal";
      el.textContent = "later content";
      document.getElementById("studyBody")!.appendChild(el);
      await new Promise((r) => setTimeout(r, 50));
      return el.classList.contains("in");
    });
    expect(shown).toBe(true);
  });
});

test.describe("today, new look", () => {
  test("Today shows the date, the plan, and readiness only where it was measured", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.evaluate(() => localStorage.removeItem("today-run"));
    await goTo(page, "today", "today");
    const weekday = new Date().toLocaleDateString("en-GB", { weekday: "long" });
    await expect(page.locator("#studyBody .sd-kicker").first()).toContainText(weekday);
    await expect(page.getByRole("heading", { name: "Today's plan" })).toBeVisible();
    await expect(page.locator("#studyBody .sd-hero")).toHaveCount(1);
    const plan = await api(page, "/api/study/plan?course=all&minutes=45");
    for (const p of plan.plans.slice(0, 4)) {
      const card = page.locator("[data-readiness]", { hasText: p.exam.name }).first();
      await expect(card).toBeVisible();
      if (p.readiness.practiced === 0) {
        await expect(card).toContainText("Not measured yet");
        await expect(card).not.toContainText("%");
      } else await expect(card).toContainText(`${Math.round(p.readiness.score * 100)}%`);
    }
    expect(problems).toEqual([]);
  });
});

test.describe("practice, new look", () => {
  test("graphs are numbered, captioned figures", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.locator('[data-course="ECON300"]').dispatchEvent("click");
    await goTo(page, "practice", "quiz");
    await page.locator("#startQuiz").click();
    const caption = page.locator("#studyBody figure.sd-figure figcaption").first();
    await expect(caption).toBeVisible();
    await expect(caption).toHaveText(/^Figure 1\. /);
    await expect(caption).toContainText("Capital per worker (k)");
    expect(problems).toEqual([]);
  });
});

test.describe("learn and library, new look", () => {
  test("answers cite sources as footnotes with a numbered list underneath", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await goTo(page, "learn", "ask");
    await page.locator("#q").fill("What is fixed cost?");
    await page.locator("#send").click();
    await expect(page.locator("#messages sup button.cite").first()).toHaveText("1");
    const sources = page.locator("#messages ol.sd-sources li");
    await expect(sources.first()).toContainText("Theory of costs");
    await sources.first().locator("button").click();
    await expect(page.locator("#sourceTitle")).toContainText("Theory of costs");
    expect(problems).toEqual([]);
  });

  test("Library lists notes as rows and filters them", async ({ page }) => {
    await page.goto("/");
    await goTo(page, "library", "notes");
    await expect(page.locator("#notesGrid > .sd-row").first()).toBeVisible();
    await page.locator("#notesSearch").fill("theory of costs");
    await expect(page.locator("#notesGrid")).toContainText("Theory of costs");
    await expect(page.locator("#notesGrid")).not.toContainText("Golden rule");
  });

  test("a long note gets a contents list, and Markdown lists and italics render", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await goTo(page, "library", "notes");
    await page.locator("#notesSearch").fill("business cycles");
    await page.locator("#notesGrid [data-open]", { hasText: "Business cycles" }).first().click();
    const toc = page.locator("#sourceToc a");
    await expect(toc).toHaveText(["Expansion", "Recession", "Recovery", "Summary"]);
    await expect(page.locator("#sourceBody ol li")).toHaveText(["Cut the policy rate", "Buy bonds"]);
    await expect(page.locator("#sourceBody em")).toHaveText("trend");
    await toc.last().click();
    await expect(page.locator("#sourceBody h2", { hasText: "Summary" })).toBeInViewport();
    expect(problems).toEqual([]);
  });
});

test.describe("runs survive getting around", () => {
  async function quizAtQuestion1(page: Page) {
    await openStudy(page, "quiz");
    await page.locator("#startQuiz").click();
    await expect(page.locator("#studyBody [data-opt], #dragDot").first()).toBeVisible();
    await expect(page.locator("#exitQuiz")).toBeVisible();
  }

  test("a quiz survives Learn → Today → Practice, and the Back button", async ({ page }) => {
    await quizAtQuestion1(page);
    await goTo(page, "learn", "ask");
    await goTo(page, "today", "today");
    await goTo(page, "practice", "quiz");
    await expect(page.locator("#exitQuiz")).toBeVisible();
    await goTo(page, "learn", "ask");
    await page.goBack();
    await expect(page.locator("#exitQuiz")).toBeVisible();
  });

  test("a quiz survives a visit to the Inbox, and leaving the Inbox brings back your class", async ({ page }) => {
    await page.goto("/");
    await page.locator("#scopeBtn").click();
    await page.locator('#classMenu [data-course="ECON301"]').click();
    await expect(page.locator("#scopeCode")).toHaveText("ECON301");
    await goTo(page, "practice", "quiz");
    await page.locator("#startQuiz").click();
    await expect(page.locator("#exitQuiz")).toBeVisible();
    await goTo(page, "library", "inbox");
    await expect(page.locator("#scopeCode")).toHaveText("INBOX");
    await goTo(page, "library", "notes");
    await expect(page.locator("#scopeCode")).toHaveText("ECON301");
    await goTo(page, "practice", "quiz");
    await expect(page.locator("#exitQuiz")).toBeVisible();
  });
});

test.describe("answers stay safe after formatting", () => {
  test("a citation inside a link's hover text stays text; real citations become footnotes", async ({ page }) => {
    await page.goto("/");
    const out = await page.evaluate(async () => {
      const { renderAnswer } = await import("/js/chat.js");
      const title = '[ECON301 2026-11-03: Hostile] <b id=inj1>INJ</b>';
      const text = `See [here](http://localhost/ "${title}"). Fixed cost [ECON301 2026-10-08: Theory of costs | "A firm's fixed cost"]. (General knowledge)`;
      const { html } = renderAnswer(text, { notesUsed: [], citations: [] });
      const box = document.createElement("div");
      box.innerHTML = html;
      const a = box.querySelector("a");
      return { title: a?.getAttribute("title"), injected: !!box.querySelector("#inj1"), cites: box.querySelectorAll("sup button.cite").length, linkCites: a?.querySelectorAll("button").length ?? -1, general: box.textContent!.includes("General knowledge") };
    });
    expect(out.title).toBe('[ECON301 2026-11-03: Hostile] <b id=inj1>INJ</b>');
    expect(out.injected).toBe(false);
    expect(out.linkCites).toBe(0);
    expect(out.cites).toBe(1);
    expect(out.general).toBe(true);
  });
});

test.describe("phone width with a badge", () => {
  test("no sideways scrolling on a phone when the Samples or Demo badge shows", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await page.evaluate(() => { const b = document.getElementById("sourceBadge")!; b.textContent = "Samples"; b.classList.remove("hidden"); });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide).toBeLessThanOrEqual(0);
  });
});

test.describe("with motion on", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("Today fades in once; changing the minutes doesn't blank it again", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => localStorage.removeItem("today-run"));
    await goTo(page, "today", "today");
    await page.waitForTimeout(900);
    await page.locator('[data-today-min="30"]').click();
    await expect(page.locator('[data-today-min="30"]')).toHaveAttribute("aria-pressed", "true");
    const faded = await page.evaluate(() => Math.min(...[...document.querySelectorAll("#studyBody .reveal")].map((e) => Number(getComputedStyle(e).opacity))));
    expect(faded).toBe(1);
  });
});

test.describe("plan items", () => {
  test("Progress lists the weakest topics the app has measured, one link away from Today", async ({ page }) => {
    await page.goto("/");
    await goTo(page, "today");
    await page.locator('#studyBody a[href="#/today/progress"]').click();
    const prog = await api(page, "/api/study/progress?course=all");
    if (prog.weakSpots.length) await expect(page.locator("#studyBody")).toContainText(prog.weakSpots[0].section);
    else await expect(page.locator("#studyBody")).toContainText("No weak spots yet");
  });

  test("Ask shows your question as a line and the answer as a document, not chat bubbles", async ({ page }) => {
    await page.goto("/");
    await goTo(page, "learn", "ask");
    await page.locator("#q").fill("What is fixed cost?");
    await page.locator("#send").click();
    await expect(page.locator("#messages .question-line").last()).toContainText("What is fixed cost?");
    const answer = page.locator("#messages .answer-doc").last();
    await expect(answer).toContainText("fixed cost");
    await expect(page.locator("#messages .bubble")).toHaveCount(0);
  });

  test("Library is a search box and one Add button; the Inbox is a notice; Trash and Backups are in the class menu", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await goTo(page, "library", "notes");
    await expect(page.locator("#notesView #pdfInput")).toBeAttached();
    await expect(page.locator("#libChips")).toHaveCount(0);
    await expect(page.locator("#notesView [data-trash-open]")).toHaveCount(0);
    const inbox = page.locator("[data-inbox-notice]");
    await expect(inbox).toContainText("Inbox");
    await inbox.locator("a").click();
    await expect(page).toHaveURL(/#\/library\/inbox$/);
    await page.locator("#scopeBtn").click();
    await page.locator("#classMenu [data-trash-open]").click();
    await expect(page.getByRole("dialog", { name: "Trash" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.locator("#scopeBtn").click();
    await page.locator("#classMenu [data-restore-open]").click();
    await expect(page.getByRole("dialog", { name: "Restore a backup" })).toBeVisible();
    await page.keyboard.press("Escape");
    // Escape closes the class menu even when focus has left it (e.g. after clicking the page)
    await page.locator("#scopeBtn").click();
    await expect(page.locator("#classMenu")).toBeVisible();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Escape");
    await expect(page.locator("#classMenu")).toBeHidden();
    expect(problems).toEqual([]);
  });
});

test.describe("new users", () => {
  test("Today shows Getting started until it's done or hidden, and each step goes somewhere", async ({ page }) => {
    const problems = watch(page);
    await page.route("**/api/chats/all", (r) => r.fulfill({ json: [] }));
    await page.goto("/");
    await page.evaluate(() => localStorage.removeItem("getting-started-hidden"));
    await page.reload();
    await goTo(page, "today", "today");
    const card = page.locator("[data-getting-started]");
    await expect(card).toBeVisible();
    await expect(card).toContainText("Ask your notes a question");
    await card.getByRole("link", { name: "Ask" }).click();
    await expect(page.locator('[data-tab="learn"]')).toHaveAttribute("aria-selected", "true");
    await goTo(page, "today", "today");
    await page.locator("[data-start-hide]").click();
    await expect(card).toHaveCount(0);
    await page.reload();
    await expect(page.locator("#studyBody .sd-kicker").first()).toBeVisible();
    await expect(page.locator("[data-getting-started]")).toHaveCount(0);
    expect(problems).toEqual([]);
  });
});

test.describe("polish", () => {
  test("links in notes open in a new tab, and table fixes leave code blocks alone", async ({ page }) => {
    await page.goto("/");
    const out = await page.evaluate(async () => {
      const { renderMarkdown, fitTableRows } = await import("/js/chat.js");
      const box = document.createElement("div");
      box.innerHTML = renderMarkdown("See [the syllabus](https://example.com/s).");
      const a = box.querySelector("a")!;
      const code = "| A | B |\n|---|---|\n| 1 | 2 |\n```\n| x | y | z |\n```";
      return { target: a.getAttribute("target"), rel: a.getAttribute("rel"), code: fitTableRows("```\n| H |\n|---|\n| a | b |\n```") };
    });
    expect(out.target).toBe("_blank");
    expect(out.rel).toContain("noopener");
    expect(out.code).toBe("```\n| H |\n|---|\n| a | b |\n```");
  });

  test("a broken link typed while the app is open is corrected in the address bar", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('[data-tab="today"]')).toHaveAttribute("aria-selected", "true");
    await page.evaluate(() => { location.hash = "#/nope/x"; });
    await expect(page).toHaveURL(/#\/today\/today$/);
  });

  test("the class menu takes focus, and Escape closes it", async ({ page }) => {
    await page.goto("/");
    await page.locator("#scopeBtn").click();
    await expect(page.locator("#classMenu")).toBeVisible();
    expect(await page.evaluate(() => !!document.activeElement?.closest("#classMenu"))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.locator("#classMenu")).toBeHidden();
    await expect(page.locator("#scopeBtn")).toBeFocused();
  });

  test("the jump palette has a button on tablet-size screens", async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1000 });
    await page.goto("/");
    await page.locator("#jumpBtn").click();
    await expect(page.locator("#pickerInput")).toBeFocused();
  });
});

test.describe("adding an exam", () => {
  test("the start date defaults to the class's first lecture, and follows the class you pick", async ({ page }) => {
    await openStudy(page, "exam");
    await page.locator("[data-ex-open]").first().click();
    const course = page.locator('[data-ex-form="course"]');
    await expect(course).toBeVisible();
    await course.selectOption("ECON300");
    await expect(page.locator('[data-ex-form="from"]')).toHaveValue("2026-10-13");
  });
});

test.describe("polish, part 2", () => {
  test("search snippets read as plain text, without Markdown marks", async ({ page }) => {
    await page.goto("/");
    await goTo(page, "library", "notes");
    await page.locator("#notesSearch").fill("bullet bold");
    await expect(page.locator("#notesGrid mark").first()).toBeVisible();
    await expect(page.locator("#notesGrid")).not.toContainText("**");
  });

  test("with a source note open on a wide screen, the top bar stays on one line", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await goTo(page, "library", "notes");
    await page.locator("#notesGrid [data-open]").first().click();
    await expect(page.locator("#source")).toBeVisible();
    const h = await page.evaluate(() => Math.max(document.getElementById("jumpBtn")!.getBoundingClientRect().height, document.getElementById("scopeBtn")!.getBoundingClientRect().height));
    expect(h).toBeLessThan(48);
  });
});

test.describe("obsidian", () => {
  test("the class menu offers to connect Obsidian", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.locator("#scopeBtn").click();
    await expect(page.locator("#obsidianCard")).toContainText("Connect Obsidian");
    expect(problems).toEqual([]);
  });
});

test.describe("graph library", () => {
  test("lists the Macro graphs, opens one, and shows a shift", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.locator('[data-course="ECON300"]').dispatchEvent("click");
    await expect(page.locator("main")).toContainText("Macroeconomics");
    await goTo(page, "learn", "graphs");
    await expect(page.locator("#studyBody [data-graph]")).toHaveCount(8);
    await expect(page.locator('[data-graph="dadas"]')).toContainText("Labels not confirmed yet");
    await page.locator('[data-graph="loanable"]').click();
    await expect(page.locator("#studyBody h2")).toHaveText("Loanable funds");
    await expect(page.locator("#studyBody svg")).toHaveCount(1);
    await expect(page.locator("#studyBody [data-fact]").first()).toBeVisible();
    await expect(page.locator("#studyBody")).toContainText("Not found in your notes");
    await page.locator('[data-shock="taxes-rise"]').click();
    await expect(page.locator("#studyBody svg text", { hasText: "S′" })).toHaveCount(1);
    await page.locator('[data-confirm="yes"]').click();
    await expect(page.locator("#studyBody")).toContainText("Marked as looking like class");
    await page.locator("[data-graphs-back]").click();
    await expect(page.locator("#studyBody [data-graph]")).toHaveCount(8);
    expect(problems).toEqual([]);
  });

  test("dynamic AD-AS steps through the periods after a shock", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.locator('[data-course="ECON300"]').dispatchEvent("click");
    await goTo(page, "learn", "graphs");
    await page.locator('[data-graph="dadas"]').click();
    await page.locator('[data-shock="demand-falls"]').click();
    await expect(page.locator("#studyBody")).toContainText("Period 1 of 12");
    await page.locator("[data-period-next]").click();
    await expect(page.locator("#studyBody")).toContainText("Period 2 of 12");
    expect(problems).toEqual([]);
  });

  test("says so for a class without a graph library", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await page.locator('[data-course="ECON301"]').dispatchEvent("click");
    await goTo(page, "learn", "graphs");
    await expect(page.locator("#studyBody")).toContainText("No graph library for this class yet");
    expect(problems).toEqual([]);
  });
});

test.describe("graph drill", () => {
  /** Start a drill on loanable funds and return the question the server sent (its numbers give the true answers). */
  async function startDrill(page: Page) {
    await page.goto("/");
    await page.locator('[data-course="ECON300"]').dispatchEvent("click");
    await expect(page.locator("main")).toContainText("Macroeconomics");
    await goTo(page, "learn", "graphs");
    await page.locator('[data-graph="loanable"]').click();
    const reply = page.waitForResponse((r) => /\/api\/graphs\/loanable\/drill$/.test(r.url()));
    await page.locator("[data-drill-start]").click();
    return (await reply).json();
  }

  async function placeLabels(page: Page, q: any) {
    const spec = templateById("loanable")!.spec(q.params);
    const right: Record<string, string> = { "x-axis": spec.x.label, "y-axis": spec.y.label };
    spec.curves.forEach((c, i) => (right[`c${i}`] = c.label));
    for (const [slot, label] of Object.entries(right)) {
      await page.locator(`[data-chip="${label}"]`).click();
      await page.locator(`[data-slot="${slot}"]`).click();
      await expect(page.locator(`[data-slot="${slot}"]`)).toContainText(label);
    }
    await page.locator("#drillCheckLabels").click();
    await expect(page.locator("#studyBody")).toContainText("All labels right");
  }

  async function dragToAnswer(page: Page, q: any) {
    await page.locator("#drillToShift").click();
    await expect(page.locator("#studyBody")).toContainText(q.scenario);
    const target = dragCandidates(shockSpec(templateById("loanable")!, q.shockId, q.params)).correct!;
    const svg = page.locator("[data-drag-graph]");
    const box = (await svg.boundingBox())!;
    const f = q.figure;
    const px = box.x + ((56 + ((target.x - f.x.min) / (f.x.max - f.x.min)) * 300) / 420) * box.width;
    const py = box.y + ((256 - ((target.y - f.y.min) / (f.y.max - f.y.min)) * 226) / 300) * box.height;
    await page.mouse.click(px, py);
    await page.locator("#drillCheckShift").click();
    await expect(page.locator("#studyBody")).toContainText("Right.");
    await page.locator("#drillToExplain").click();
  }

  test("label it, shift it, explain it", async ({ page }) => {
    const problems = watch(page);
    const q = await startDrill(page);
    await placeLabels(page, q);
    await dragToAnswer(page, q);
    await page.locator("#drillAnswer").fill("Taxes go up so national saving rises and S shifts right.");
    await page.locator("#drillExplain").click();
    await expect(page.locator("#studyBody")).toContainText("2 of 3 points");
    await expect(page.locator("#studyBody [data-point]")).toHaveCount(3);
    await expect(page.locator("#studyBody")).toContainText("Taxes go up");
    await page.locator("#drillNext").click();
    await expect(page.locator("[data-chip]").first()).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("a half-written explanation survives a trip to the notes", async ({ page }) => {
    const problems = watch(page);
    const q = await startDrill(page);
    await placeLabels(page, q);
    await dragToAnswer(page, q);
    await page.locator("#drillAnswer").fill("Saving rises because");
    await page.locator('[data-tab="library"]').click();
    await page.locator('[data-tab="learn"]').click();
    await page.locator('#subnav [data-sub="graphs"]').click();
    await expect(page.locator("#drillAnswer")).toHaveValue("Saving rises because");
    expect(problems).toEqual([]);
  });

  test("a wrong label is marked, and the drill goes on", async ({ page }) => {
    const problems = watch(page);
    await startDrill(page);
    await page.locator("#drillCheckLabels").click();
    await expect(page.locator('#studyBody [data-slot-result="wrong"]')).toHaveCount(4);
    await expect(page.locator("#drillToShift")).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("with AI paused, the explanation says so and Next still works", async ({ page }) => {
    const problems = watch(page);
    await page.request.post("/api/settings", { data: { aiPaused: true } });
    try {
      const q = await startDrill(page);
      await placeLabels(page, q);
      await dragToAnswer(page, q);
      await page.locator("#drillAnswer").fill("Saving rises.");
      await page.locator("#drillExplain").click();
      await expect(page.locator("#studyBody")).toContainText("AI is paused");
      await page.locator("#drillNext").click();
      await expect(page.locator("[data-chip]").first()).toBeVisible();
    } finally {
      await page.request.post("/api/settings", { data: { aiPaused: false } });
    }
    // the browser logs the paused reply (409) itself; nothing else may appear
    expect(problems).toEqual(["console: Failed to load resource: the server responded with a status of 409 (Conflict)"]);
  });
});

test.describe("graph drills in Today's plan", () => {
  test("a Macro exam's plan has a graph drill, and Start opens it", async ({ page }) => {
    const problems = watch(page);
    // A Macro final two days out (cram mode puts the graph drill first), removed again at the end.
    const date = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    const exam = await (await page.request.post("/api/study/exams", { data: { course: "ECON300", name: "Macro final", date, from: "2026-09-01" } })).json();
    try {
      await page.goto("/");
      await page.evaluate(() => localStorage.removeItem("today-run"));
      await page.locator('[data-course="ECON300"]').dispatchEvent("click");
      await expect(page.locator("main")).toContainText("Macroeconomics");
      await page.locator('[data-tab="today"]').click();
      await expect(page.locator("#studyBody [data-plan-steps] > li").first()).toContainText("Graph drill: ");
      await page.locator("[data-today-start]").click();
      await expect(page.locator("#studyBody")).toContainText("Step 1 of 3: Label it");
      await expect(page.locator("[data-chip]").first()).toBeVisible();
      await expect(page).toHaveURL(/#\/learn\/graphs$/);
    } finally {
      await page.request.delete(`/api/study/exams/${exam.id}`);
      await page.evaluate(() => localStorage.removeItem("today-run"));
    }
    expect(problems).toEqual([]);
  });
});

test.describe("source library", () => {
  test("paste a chapter as a textbook under a class: it lands there, labelled, and is searchable", async ({ page }) => {
    const problems = watch(page);
    const unique = `Overhead spreading is the habit of sharing fixed cost across units (${test.info().project.name}). `;
    await page.goto("/");
    await goTo(page, "library", "notes");
    await page.locator('[data-course="ECON301"]').dispatchEvent("click"); // the class menu
    await expect(page.locator("#srcCourse")).toHaveValue("ECON301"); // follows the class you're looking at
    await page.locator("#srcKind").selectOption("textbook");
    await page.locator("#pasteToggle").click();
    await expect(page.locator("#pasteForm")).toBeVisible();
    await page.locator("#pasteTitle").fill(`Chapter 4, Costs (${test.info().project.name})`);
    await page.locator("#pasteText").fill(unique.repeat(3));
    await page.locator("#pasteAdd").click();
    const row = page.locator("#notesGrid .sd-row", { hasText: `Chapter 4, Costs (${test.info().project.name})` });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Textbook");
    await expect(row).toContainText("ECON301");
    await expect(page.locator("#pasteText")).toHaveValue("");
    const hits = await api(page, "/api/notes/search?course=ECON301&q=overhead%20spreading");
    expect(hits.hits.length).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  test("a syllabus or past exam says plainly that it is search-only, and an empty paste is refused kindly", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await goTo(page, "library", "notes");
    await page.locator("#srcKind").selectOption("past-exam");
    await expect(page.locator("#srcKindHint")).toContainText("never turned into cards, quizzes or problems");
    await page.locator("#srcKind").selectOption("textbook");
    await expect(page.locator("#srcKindHint")).toBeHidden();
    await page.locator("#pasteToggle").click();
    await page.locator("#pasteText").fill("hi");
    await page.locator("#pasteAdd").click();
    await expect(page.locator("#pasteStatus")).toContainText("Paste some text first");
    // the refusal is a 400 the browser logs on its own; anything else (a script error) is still a failure
    expect(problems.filter((p) => !/status of 400/.test(p))).toEqual([]);
  });
});
