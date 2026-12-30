import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyPolicy, ownSettings, isManagedGroup, normalizeConfig, resolveConfig, exportSettings, search, sourceGroupId, MANAGED_SOURCE,
} from "../src/core.js";

const root = new URL("../", import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const resolve = (config) => resolveConfig(config, config.managed?.layers);
const names = (config) => config.groups.map((g) => g.name);

const POLICY = {
  openIn: "newForegroundTab",
  groups: [{
    name: "Payments", globals: { DOMAIN: "corp.io" },
    environments: [{ id: "uat", name: "UAT", variables: { ENV: "uat" } }, { id: "live", name: "LIVE", variables: { ENV: "live" } }],
    links: [{ key: "ledger", template: "ledger.{{ENV}}.{{DOMAIN}}" }, { key: "admin", template: "admin.{{DOMAIN}}", excluded: ["uat"] }],
  }],
};
const mine = (extra = {}) => normalizeConfig({
  groups: [{ id: "default", name: "Default", environments: [{ id: "dev", name: "DEV" }], links: [{ key: "home", template: "home.io" }], ...extra }],
});

test("no policy leaves the settings as they are", () => {
  for (const policy of [{}, undefined, null]) assert.deepEqual(applyPolicy(mine(), policy), mine());
});

test("a policy group becomes a group of its own, found by search", () => {
  const config = applyPolicy(mine(), POLICY);
  assert.deepEqual(names(config), ["Default", "Payments"]);
  assert.deepEqual(config.groups.map((g) => isManagedGroup(config, g)), [false, true]);
  const eff = resolve(config);
  assert.deepEqual(search("ledger live", eff).map((r) => r.url), ["https://ledger.live.corp.io"]);
  assert.deepEqual(search("admin", eff).map((r) => r.env.name), ["LIVE"]); // "excluded" works too
  assert.equal(eff.groups[1].links[0].source, MANAGED_SOURCE);
  assert.equal(eff.openIn, "newForegroundTab");
});

test("a policy group joins the user's own with the same name, and the user's values win", () => {
  const config = applyPolicy(mine({ name: "payments", links: [{ key: "Ledger", template: "mine.io" }], globals: { DOMAIN: "local.io" } }), POLICY);
  assert.deepEqual(names(config), ["payments"]);
  const [group] = resolve(config).groups;
  assert.deepEqual(group.links.map((l) => l.template), ["mine.io", "admin.{{DOMAIN}}"]);
  assert.equal(group.environments.find((e) => e.id === "live").variables.DOMAIN, "local.io");
});

test("nothing from the policy is saved or exported, but the user's additions to its groups are", () => {
  const config = applyPolicy(mine(), { ...POLICY, sources: [{ repo: "corp/links" }] });
  config.groups[1].links.push({ key: "extra", template: "extra.io", overrides: {} });
  const saved = ownSettings(config);
  assert.equal(saved.openIn, "currentTab");
  assert.equal(saved.managed, undefined);
  assert.deepEqual(saved.sources, []);
  assert.doesNotMatch(JSON.stringify(exportSettings(saved)), /ledger|corp/);

  const again = applyPolicy(normalizeConfig(saved), { ...POLICY, sources: [{ repo: "corp/links" }] });
  assert.deepEqual(again, config); // loading what was saved gives the same settings
  // With the policy gone, the group stays because the user added to it, and is theirs to rename.
  const after = applyPolicy(normalizeConfig(saved), {});
  assert.deepEqual(names(after), ["Default", "Payments"]);
  assert.equal(isManagedGroup(after, after.groups[1]), false);
});

test("a group made for the policy goes when the policy does, if the user added nothing", () => {
  const saved = normalizeConfig(ownSettings(applyPolicy(mine(), POLICY)));
  assert.deepEqual(names(saved), ["Default", "Payments"]); // kept, so its place in the tabs is too
  assert.deepEqual(names(applyPolicy(saved, {})), ["Default"]);
  assert.deepEqual(names(applyPolicy(saved, { groups: [{ ...POLICY.groups[0], name: "PAYMENTS" }] })), ["Default", "PAYMENTS"]);
});

test("a new user doesn't get an empty Default group beside the policy's", () => {
  assert.deepEqual(names(applyPolicy(normalizeConfig({}), POLICY)), ["Payments"]);
  assert.deepEqual(names(applyPolicy(normalizeConfig({}), { openIn: "currentTab" })), ["Default"]);
});

test("policy files feed the group they name, which is created if needed", () => {
  const feeds = (policy, config = mine()) => {
    const c = applyPolicy(config, policy);
    return c.sources.map((s) => [s.repo, c.groups.find((g) => g.id === sourceGroupId(c, s)).name]);
  };
  assert.deepEqual(feeds({ sources: [{ repo: "corp/a", group: "Tools" }, { repo: "corp/b" }] }), [["corp/a", "Tools"], ["corp/b", "Default"]]);
  assert.deepEqual(feeds({ ...POLICY, sources: [{ repo: "corp/a" }] }), [["corp/a", "Payments"]]);
  // An exported file refers to groups by id, which may be the id of an unrelated group here.
  const exported = { groups: [{ ...POLICY.groups[0], id: "group-2" }], sources: [{ repo: "corp/a", group: "group-2" }] };
  assert.deepEqual(feeds(exported, mine({ id: "group-2", name: "Personal" })), [["corp/a", "Payments"]]);
});

test("a file in both the policy and the user's settings is listed once, as managed", () => {
  const config = applyPolicy(normalizeConfig({ ...mine(), sources: [{ repo: "corp/a", group: "default" }] }), { sources: [{ repo: "corp/a" }] });
  assert.deepEqual(config.sources.map((s) => [s.repo, s.managed]), [["corp/a", true]]);
});

test("a policy from a newer format is refused, and an unknown openIn is ignored", () => {
  assert.throws(() => applyPolicy(mine(), { formatVersion: 99 }), /newer version/);
  assert.equal(applyPolicy(mine(), { openIn: "sideways" }).managed, undefined);
});

test("the policy schema accepts every field of an exported settings file", () => {
  const schema = readJson(readJson("manifest.json").storage.managed_schema);
  const check = (value, s, path = "") => {
    const type = Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value;
    assert.equal(type, s.type, path);
    if (type === "array") value.forEach((v, i) => check(v, s.items, `${path}[${i}]`));
    if (type !== "object") return;
    for (const [k, v] of Object.entries(value)) {
      const inner = s.properties?.[k] || s.additionalProperties;
      assert.ok(inner, `${path}.${k} isn't in the schema`);
      check(v, inner, `${path}.${k}`);
    }
  };
  check(exportSettings(normalizeConfig({ ...POLICY, sources: [{ repo: "corp/a", group: "payments" }] })), schema);
});
