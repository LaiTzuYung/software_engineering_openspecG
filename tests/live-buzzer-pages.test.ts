import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { screenPage, studentPage, teacherLoginPage, teacherPage } from "../src/live-buzzer/pages.ts";

let savedTeacherPin: string | undefined;
beforeEach(() => {
  savedTeacherPin = process.env.TEACHER_PIN;
  delete process.env.TEACHER_PIN;
});
afterEach(() => {
  if (savedTeacherPin === undefined) delete process.env.TEACHER_PIN;
  else process.env.TEACHER_PIN = savedTeacherPin;
});

function createTeacherPageHarness(fetchImpl: (url: string, ...args: any[]) => Promise<any> = () => new Promise(() => {})) {
  const elements = new Map<string, any>();
  const ioCalls: unknown[] = [];
  const socketHandlers = new Map<string, (payload: unknown) => void>();
  const bodyClasses = new Set<string>();
  const document = {
    body: { classList: { add(name: string) { bodyClasses.add(name); }, remove(name: string) { bodyClasses.delete(name); } } },
    querySelector(selector: string) {
      let element = elements.get(selector);
      if (element === undefined) {
        element = {
          children: [], textContent: "", className: "", value: "", dataset: {}, selectedOptions: [],
          append(...children: unknown[]) { this.children.push(...children); },
          replaceChildren(...children: unknown[]) { this.children = [...children]; },
        };
        elements.set(selector, element);
      }
      return element;
    },
    createElement(tag: string) {
      return { tag, children: [] as unknown[], textContent: "", className: "", style: {}, classList: { add() {} }, append(...children: unknown[]) { this.children.push(...children); } };
    },
  };
  const script = teacherPage.match(/<script>([\s\S]*?)<\/script>/u)?.[1];
  assert.ok(script);
  const socket = {
    on(event: string, handler: (payload: unknown) => void) { socketHandlers.set(event, handler); return this; },
    emitWithAck() { return Promise.resolve({ ok: false }); },
  };
  const runtime = new Function("document", "io", "sessionStorage", "fetch", "Option", `${script};return {show,renderImportPreview,renderExportPreview,renderRestorePreview};`)(
    document,
    (options: unknown) => { ioCalls.push(options); return socket; },
    { getItem() { return "test-pin"; } },
    fetchImpl,
    class Option {},
  ) as { show: (view: unknown) => void; renderImportPreview: (preview: unknown) => void; renderExportPreview: (preview: unknown) => void; renderRestorePreview: (preview: unknown) => void };
  return { elements, ioCalls, socketHandlers, bodyClasses, show: runtime.show, renderImportPreview: runtime.renderImportPreview, renderExportPreview: runtime.renderExportPreview, renderRestorePreview: runtime.renderRestorePreview };
}

function createReconnectPageHarness(page: string, role: "student" | "screen") {
  const elements = new Map<string, any>();
  const handlers = new Map<string, (payload?: any) => unknown>();
  const bodyClasses = new Set<string>();
  const element = () => ({
    children: [] as any[], textContent: "", className: "", value: "", dataset: {}, hidden: false,
    classList: { add() {}, remove() {} },
    append(...items: any[]) { this.children.push(...items); },
    replaceChildren(...items: any[]) { this.children = [...items]; },
    addEventListener() {}, querySelectorAll() { return []; },
  });
  const document = {
    body: { classList: { add(name: string) { bodyClasses.add(name); }, remove(name: string) { bodyClasses.delete(name); } } },
    querySelector(selector: string) {
      if (!elements.has(selector)) elements.set(selector, element());
      return elements.get(selector);
    },
    createElement() { return element(); },
  };
  const socket = {
    on(event: string, handler: (payload?: any) => unknown) { handlers.set(event, handler); return this; },
    emitWithAck() {
      return Promise.resolve(role === "student"
        ? { ok: true, view: { activityCode: "1234", stage: "preparing", group: { id: "g1", name: "甲組" }, rankingRule: { name: "純速度", explanation: "" }, questions: [], results: null } }
        : { ok: true, activity: { activityCode: "1234", stage: "preparing", groupCount: 1, rankingRule: { name: "純速度", explanation: "" }, questions: [] } });
    },
    removeAllListeners() {}, disconnect() {},
  };
  const script = page.match(/<script>([\s\S]*?)<\/script>/u)?.[1];
  assert.ok(script);
  new Function("document", "io", "sessionStorage", "fetch", "Option", `${script};`)(
    document,
    () => socket,
    { getItem(key: string) { return key === "liveBuzzerSession" ? "session-token" : null; }, setItem() {}, removeItem() {} },
    () => new Promise(() => {}),
    class Option {},
  );
  return { elements, handlers, bodyClasses };
}

test("匯入摘要與回寫預覽都顯示定位方式及標記替換值", () => {
  const harness = createTeacherPageHarness();
  harness.renderImportPreview({ locatingMode: "marker", importSource: "xlsx", sheetName: "學習單", totalQuestionCount: 1, singleQuestionCount: 1, groupQuestionCount: 0, questions: [], warnings: [] });
  const serialize = (element: any): string => `${element.textContent}${element.children.map(serialize).join("")}`;
  assert.match(serialize(harness.elements.get("#import-preview")), /定位方式：\{\{答\}\} 標記/u);
  harness.renderExportPreview({ locatingMethod: "定位方式：{{答}} 標記", targets: [{ cell: { sheetName: "學習單", address: "G11" }, currentValue: "答：{{答}}", answer: "答：D3", status: "將寫入" }] });
  assert.match(serialize(harness.elements.get("#export-preview")), /定位方式：\{\{答\}\} 標記/u);
  assert.match(serialize(harness.elements.get("#export-preview")), /答：\{\{答\}\}.*答：D3/u);
});

test("teacher and student pages render ranking controls, results and no-success reasons", () => {
  assert.match(teacherPage, /preview\.locatingMethod/u);
  assert.match(teacherPage, /id="create"[^>]*>建立活動/u);
  assert.match(teacherPage, /id="create-ranking-rule"[\s\S]*?<option value="speed">純速度<\/option>[\s\S]*?<option value="cap">均分上限<\/option>/u);
  assert.match(teacherPage, /每組最多成功 /u);
  assert.match(teacherPage, /已達上限（跳過）/u);
  assert.match(teacherPage, /原始順位：/u);
  assert.match(teacherPage, /最終順位：/u);
  assert.match(teacherPage, /data\.stage==='preparing'/u);
  assert.match(teacherPage, /id="export-restore-button"[^>]*>還原預覽/u);
  assert.match(teacherPage, /id="export-restore-confirm-button"[^>]*>確認還原/u);
  assert.match(teacherPage, /\.restore-will\{[^}]*background:/u);
  assert.match(teacherPage, /\.restore-manual\{[^}]*background:/u);
  assert.match(studentPage, /排名規則：/u);
  assert.match(studentPage, /result\.explanation/u);
  assert.match(studentPage, /view\.stage==='ended'/u);
  assert.match(studentPage, /function leaveActivity\(\)/u);
  assert.match(studentPage, /leaveButton\.addEventListener\('click',leaveActivity\)/u);
  assert.match(studentPage, /drafts\[questionNumber\]=\{\}/u);
  assert.match(studentPage, /input\.value=drafts\[question\.number\]\?\./u);
  assert.match(studentPage, /socket\.emitWithAck\('student:submit'/u);

  for (const page of [teacherPage, studentPage]) {
    const script = page.match(/<script>([\s\S]*?)<\/script>/u)?.[1];
    assert.ok(script);
    assert.doesNotThrow(() => new Function(script));
  }
  const buzzingRender = studentPage.split("if(view.stage==='buzzing'){")[1]?.split("\n  }\n}\nfunction connectStudent")[0];
  assert.ok(buzzingRender);
  assert.doesNotMatch(buzzingRender, /順位|已達上限|跳過|遞補|成功組|不成功/u);
});

test("teacher export text documents the persisted activity and in-memory previews", () => {
  assert.match(teacherPage, /活動會保存於本機，伺服器重新啟動後自動恢復；回寫預覽需重新按一次。/u);
  assert.match(teacherPage, /回寫與還原預覽快照只存在伺服器記憶體/u);
});

test("teacher login stores the PIN and the teacher page connects on load, handles views, and enables reconnect", () => {
  assert.match(teacherLoginPage, /sessionStorage\.setItem\('teacherPin',pin\);location\.href='\/teacher'/u);
  assert.match(teacherPage, /<script src="\/socket\.io\/socket\.io\.js"><\/script><script>/u);
  const firstLoad = createTeacherPageHarness();
  assert.deepEqual(firstLoad.ioCalls, [{ auth: { role: "teacher", pin: "test-pin" }, reconnection: true }]);
  assert.equal(typeof firstLoad.socketHandlers.get("activity:teacher-view"), "function");
  assert.equal(typeof firstLoad.socketHandlers.get("connect_error"), "function");
  for (const [id, event] of [
    ["#create", "onclick"], ["#start", "onclick"], ["#end", "onclick"],
    ["#descriptions", "onchange"], ["#preview", "onclick"], ["#confirm", "onclick"],
    ["#export-preview-button", "onclick"], ["#export-confirm-button", "onclick"],
    ["#export-restore-button", "onclick"], ["#export-csv-button", "onclick"],
    ["#export-restore-confirm-button", "onclick"],
  ]) assert.equal(typeof firstLoad.elements.get(id)?.[event], "function", `${id} ${event} should remain registered`);
  assert.match(teacherPage, /refreshSets\(\)\.then\(\(\)=>api\('\/api\/teacher\/view'\)\)\.then\(show\)/u);

  const afterReload = createTeacherPageHarness();
  assert.equal(afterReload.ioCalls.length, 1, "重新載入老師頁時會依 sessionStorage 重新建立 Socket 連線");
});

test("all live pages keep retrying on temporary outages and only clear identity for explicit auth errors", () => {
  const temporaryMessage = "連線中斷，重新連線中…";
  const teacherInvalidMessage = "伺服器已重新啟動，請輸入新的老師 PIN";
  const studentInvalidMessage = "活動已更換或身分已失效，請重新加入";
  for (const page of [teacherPage, studentPage, screenPage]) {
    assert.match(page, new RegExp(temporaryMessage));
    assert.match(page, /connect_error/u);
    assert.match(page, /disconnect/u);
    assert.match(page, /reconnection:true/u);
  }
  assert.match(teacherPage, new RegExp(teacherInvalidMessage));
  assert.match(teacherPage, /auth:invalid/u);
  assert.match(teacherPage, /invalid-teacher-pin/u);
  assert.match(studentPage, new RegExp(studentInvalidMessage));
  assert.match(studentPage, /auth:invalid/u);
  assert.match(studentPage, /invalid-student-session/u);
  const studentReconnect = studentPage.split('function connectStudent(token){')[1]?.split('\nfunction leaveActivity')[0];
  assert.ok(studentReconnect);
  assert.match(studentReconnect, /socket\.on\('connect_error',showDisconnected\)/u);
  assert.doesNotMatch(studentReconnect, /clearSavedIdentity\(\)|joinForm\.hidden=false/u);
  assert.match(studentReconnect, /catch\{showDisconnected\(\)\}/u);
  assert.match(teacherLoginPage, new RegExp(teacherInvalidMessage));
});

test("teacher clears only the connection notice on Socket reconnect", async () => {
  const harness = createTeacherPageHarness();
  const message = harness.elements.get("#message");
  harness.socketHandlers.get("disconnect")?.(undefined);
  assert.equal(message.textContent, "連線中斷，重新連線中…");
  assert.equal(harness.bodyClasses.has("connection-lost"), true);

  message.textContent = "回寫失敗，請重試";
  await harness.socketHandlers.get("connect")?.(undefined);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(message.textContent, "回寫失敗，請重試", "重連不應清除其他錯誤");
  assert.equal(harness.bodyClasses.has("connection-lost"), false);

  harness.socketHandlers.get("disconnect")?.(undefined);
  assert.equal(message.textContent, "連線中斷，重新連線中…");
  await harness.socketHandlers.get("connect")?.(undefined);
  assert.equal(message.textContent, "");
  assert.equal(harness.bodyClasses.has("connection-lost"), false);
});

test("student clears connection notice on the first restored view", () => {
  const harness = createReconnectPageHarness(studentPage, "student");
  const message = harness.elements.get("#message");
  harness.handlers.get("disconnect")?.();
  assert.equal(message.textContent, "連線中斷，重新連線中…");
  assert.equal(harness.bodyClasses.has("connection-lost"), true);
  harness.handlers.get("activity:student-view")?.({
    activityCode: "1234", stage: "preparing", group: { id: "g1", name: "甲組" },
    rankingRule: { name: "純速度", explanation: "" }, questions: [], results: null,
  });
  assert.equal(message.textContent, "");
  assert.equal(harness.bodyClasses.has("connection-lost"), false);
});

test("screen clears connection notice and restores its activity on Socket reconnect", async () => {
  const harness = createReconnectPageHarness(screenPage, "screen");
  harness.handlers.get("disconnect")?.();
  const root = harness.elements.get("#screen");
  assert.equal(root.children[0]?.textContent, "連線中斷，重新連線中…");
  assert.equal(harness.bodyClasses.has("connection-lost"), true);
  await harness.handlers.get("connect")?.();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(harness.bodyClasses.has("connection-lost"), false);
  assert.notEqual(root.children[0]?.textContent, "連線中斷，重新連線中…");
  const serialize = (item: any): string => `${item.textContent}${item.children.map(serialize).join("")}`;
  assert.match(root.children.map(serialize).join(""), /活動代碼：1234/u);
});

test("還原預覽依手動修改狀態顯示不同顏色及原值欄，且預覽不會送出確認", async () => {
  const calls: string[] = [];
  const harness = createTeacherPageHarness(async (url: string) => {
    calls.push(url);
    return { ok: true, json: async () => ({ id: "restore-preview", targets: [
      { cell: { sheetName: "學習單", address: "G5" }, currentValue: "答案", originalValue: "（1）", status: "已被手動修改" },
      { cell: { sheetName: "學習單", address: "G6" }, currentValue: "第二答案", originalValue: "(2)", status: "將還原" },
    ] }) };
  });
  await harness.elements.get("#export-restore-button").onclick();
  assert.equal(calls.includes("/api/teacher/export/restore"), true);
  assert.equal(calls.includes("/api/teacher/export/restore/confirm"), false);
  assert.equal(harness.elements.get("#export-restore-confirm-button").disabled, false);
  harness.renderRestorePreview({ id: "restore-preview", targets: [
    { cell: { sheetName: "學習單", address: "G5" }, currentValue: "答案", originalValue: "（1）", status: "已被手動修改" },
    { cell: { sheetName: "學習單", address: "G6" }, currentValue: "第二答案", originalValue: "(2)", status: "將還原" },
  ] });
  const container = harness.elements.get("#export-preview");
  const table = container.children[0];
  const rows = table.children.at(-1).children;
  assert.equal(rows[0].children.at(-1).className, "restore-manual");
  assert.equal(rows[1].children.at(-1).className, "restore-will");
  assert.equal(rows[0].children[2].textContent, "（1）");
});

test("screen page connects as a read-only screen and renders all three stages with projection styling", () => {
  assert.match(screenPage, /目前沒有進行中的活動/u);
  assert.match(screenPage, /等待老師開始/u);
  assert.match(screenPage, /已送出 /u);
  assert.match(screenPage, /原始順位/u);
  assert.match(screenPage, /沒有組別送出/u);
  assert.match(screenPage, /role:'screen'/u);
  assert.match(screenPage, /activity:screen-view/u);
  assert.match(screenPage, /font:30px/u);
  const script = screenPage.match(/<script>([\s\S]*?)<\/script>/u)?.[1];
  assert.ok(script);
  assert.doesNotThrow(() => new Function(script));
  assert.match(studentPage, /otherSubmissions/u);
  assert.match(studentPage, /已達上限（跳過）/u);
  const resultRendering = studentPage.split("if(view.stage==='ended'){ ")[1]?.split("if(view.stage==='buzzing')")[0]
    ?? studentPage.split("if(view.stage==='ended'){\n")[1]?.split("if(view.stage==='buzzing')")[0];
  assert.ok(resultRendering);
  assert.match(resultRendering, /result\.answers/u);
  assert.match(resultRendering, /submitted\.group\.name/u);
  assert.doesNotMatch(resultRendering, /submitted\.answer/u);
});

test("teacher page renders buzzing submissions even when an update omits the ranking descriptor", () => {
  const harness = createTeacherPageHarness();
  harness.socketHandlers.get("activity:teacher-view")?.({
    activityCode: "2468", stage: "buzzing", canWriteSpreadsheet: false, questionSetSource: "legacy",
    questionDescriptionsVisible: false,
    groups: [{ id: "group-1", name: "第 1 組", onlineStudentPages: 1 }],
    questions: [{
      number: 7,
      explanation: null,
      subquestions: [{ number: 1 }],
      groups: [{
        groupId: "group-1", groupName: "第 1 組", submitted: true, sequence: 1,
        rank: 1, originalRank: 1, finalRank: 1, successful: true, skipped: false,
        explanation: "", answers: [{ subquestionNumber: 1, answer: "即時答案" }],
      }],
    }],
  });

  const serialize = (element: any): string => `${element.textContent}${element.children.map(serialize).join("")}`;
  assert.match(serialize(harness.elements.get("#view")), /已送出/u);
  assert.match(serialize(harness.elements.get("#view")), /原始順位：1/u);
  assert.match(serialize(harness.elements.get("#view")), /答案：即時答案/u);
  assert.match(serialize(harness.elements.get("#view")), /本題成功組/u);
});
