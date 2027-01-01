import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../src/App.css", import.meta.url), "utf8");
const gameComponent = readFileSync(
  new URL("../src/components/FruitSlice.tsx", import.meta.url),
  "utf8",
);
const fruitLogic = readFileSync(
  new URL("../src/utils/fruitSlice.ts", import.meta.url),
  "utf8",
);

const rule = (selector) => {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `Expected a CSS rule for ${selector}`);
  return match[1];
};

test("scales overlay layout with the rendered game canvas", () => {
  assert.match(rule(".wrap"), /container-type:\s*inline-size/);
  assert.match(rule("#root"), /width:\s*100%/);
  assert.match(rule("main"), /width:\s*100%/);
  assert.match(rule(".overlay"), /gap:\s*clamp\([^;]*cqi/);
  assert.match(rule(".overlay"), /padding:\s*clamp\([^;]*cqi/);
  assert.match(rule(".icon-big"), /font-size:\s*clamp\([^;]*cqi/);
  assert.match(rule(".title"), /font-size:\s*clamp\([^;]*cqi/);
  assert.match(rule(".tip"), /font-size:\s*clamp\([^;]*cqi/);
  assert.match(rule(".hud-lives"), /justify-content:\s*center/);
  assert.match(rule(".overlay"), /background:\s*rgba\(20,\s*14,\s*28,\s*0\.84\)/);
});
test("uses the fruit slice canvas aspect ratio in the layout rules", () => {
  const wrap = rule(".wrap");
  assert.ok(
    wrap.includes("max(200px, calc((100svh - 96px) * 0.75))"),
    "Expected the fruit slice responsive wrap width",
  );
  assert.ok(wrap.includes("calc((100vh - 96px) * 0.75)"));
  assert.match(wrap, /width:\s*min\(480px,\s*100%,/);
  assert.match(fruitLogic, /export const W = 480;/);
  assert.match(fruitLogic, /export const H = 640;/);
  assert.doesNotMatch(gameComponent, /width: "min\(520px/);
});
