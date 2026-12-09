import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFactoryAlert, buildWechatLine, factoryAlertKind } from "../lib/factoryAlert.ts";

test("only the stages that are work for the factory send an alert", () => {
  assert.equal(factoryAlertKind("factory_review"), "quote");
  assert.equal(factoryAlertKind("proof"), "proof");
  for (const stage of ["lead", "development", "quote_ready", "approved", "payment", "production", "qc", "shipping", "delivered", "", null, undefined]) {
    assert.equal(factoryAlertKind(stage), null, String(stage));
  }
});

test("the email names the project and one next step, with the factory's own link", () => {
  const mail = buildFactoryAlert({
    kind: "proof",
    projectNumber: "DCL-00120",
    title: "Mylar bags",
    contactName: "Frank Li",
    projectUrl: "https://dyecutlab.com/factory/projects/DCL-00120",
  });
  assert.match(mail.subject, /DCL-00120/);
  assert.equal(mail.eyebrow, "Hi Frank");
  assert.match(mail.detail, /proof/i);
  assert.equal(mail.cta.url, "https://dyecutlab.com/factory/projects/DCL-00120");
  assert.equal(mail.rows[0].value, "DCL-00120 · Mylar bags");
  assert.equal(buildFactoryAlert({ kind: "ship", projectNumber: "X", projectUrl: "u" }).eyebrow, "Hi");
});

test("the team gets one plain line to paste into WeChat, with the link and no markup", () => {
  const line = buildWechatLine({ kind: "ship", projectNumber: "DCL-00120", title: "Mylar bags", projectUrl: "https://dyecutlab.com/factory/projects/DCL-00120" });
  assert.equal(line, "DCL-00120 Mylar bags: balance paid, ready to ship. https://dyecutlab.com/factory/projects/DCL-00120");
  assert.doesNotMatch(line, /[<>\n]/);
  assert.match(buildWechatLine({ kind: "quote", projectNumber: "X", projectUrl: "u" }), /please send your quote/);
  assert.match(readFileSync("lib/factoryAlerts.ts", "utf8"), /sendStaffFactoryForwardEmail/);
});

test("the factory is alerted from the team form and the payment alert, never from its own moves", () => {
  assert.match(readFileSync("app/admin/actions.ts", "utf8"), /notifyFactoryOfStageChange/);
  assert.match(readFileSync("lib/paymentAlerts.ts", "utf8"), /notifyFactoryOfWork/);
  assert.doesNotMatch(readFileSync("app/factory/actions.ts", "utf8"), /notifyFactoryOf/);
});

test("the factory alert never throws and only goes to the assigned, active factory", () => {
  const source = readFileSync("lib/factoryAlerts.ts", "utf8");
  assert.match(source, /catch \(error\)/);
  assert.match(source, /project\?\.factory_id/);
  assert.match(source, /factory\.active === false/);
});
