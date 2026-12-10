import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const EM_DASH = "\u2014";
const DATE_PATTERN = "^\\d{4}-\\d{2}-\\d{2}$";
const SECRET_PATTERNS = [
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, label: "private key" },
  { re: /\bAKIA[0-9A-Z]{16}\b/, label: "AWS access key id" },
  {
    re: /(?:api[_-]?key|secret|token|password)\s*[:=]\s*['"]?[A-Za-z0-9_/+-]{12,}/i,
    label: "embedded credential",
  },
];

export function repoRootFrom(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (
      fs.existsSync(path.join(dir, "SPEC.md")) &&
      fs.existsSync(path.join(dir, "package.json"))
    ) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw new Error(`SPEC.md not found from ${start}`);
    }
    dir = parent;
  }
}

function unquote(raw) {
  if (
    (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) ||
    (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2)
  ) {
    return raw.slice(1, -1);
  }
  return raw;
}

export function parseSimpleYaml(yaml) {
  const data = {};
  const keys = [];
  const lines = yaml.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") continue;
    if (/^\s/.test(line)) {
      return { error: `unsupported nested YAML at line ${i + 1}` };
    }
    const colon = line.indexOf(":");
    if (colon <= 0) return { error: `invalid YAML line: ${line}` };
    const key = line.slice(0, colon).trim();
    const raw = line.slice(colon + 1).trim();
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      return { error: `duplicate key ${key}` };
    }
    let value;
    if (raw.startsWith("[")) {
      if (!raw.endsWith("]")) return { error: `invalid list for ${key}` };
      const inner = raw.slice(1, -1).trim();
      value =
        inner === "" ? [] : inner.split(",").map((part) => unquote(part.trim()));
    } else if (raw === "") {
      return { error: `empty value for ${key}` };
    } else {
      value = unquote(raw);
    }
    data[key] = value;
    keys.push(key);
  }
  return { data, keys };
}

export function parseFrontmatter(markdown) {
  const text = String(markdown).replace(/^\uFEFF/, "");
  const open = text.match(/^---[ \t]*\r?\n/);
  if (!open) return { error: "missing opening frontmatter delimiter" };
  const rest = text.slice(open[0].length);
  const closeMatch = rest.match(/\r?\n---[ \t]*(?:\r?\n|$)/);
  if (!closeMatch) return { error: "missing closing frontmatter delimiter" };
  const yaml = rest.slice(0, closeMatch.index);
  const parsed = parseSimpleYaml(yaml);
  if (parsed.error) return parsed;
  const body = rest.slice(closeMatch.index + closeMatch[0].length);
  return { data: parsed.data, keys: parsed.keys, body };
}

function isRealDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function checkRule(key, value, rule) {
  const errors = [];
  if (rule.type === "string") {
    if (typeof value !== "string") {
      errors.push(`${key} must be a string`);
      return errors;
    }
    if (rule.const !== undefined && value !== rule.const) {
      errors.push(`${key} must be ${rule.const}`);
    }
    if (rule.minLength !== undefined && value.length < rule.minLength) {
      errors.push(`${key} is empty`);
    }
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) {
      errors.push(`${key} does not match ${rule.pattern}`);
    }
    if (rule.pattern === DATE_PATTERN && !isRealDate(value)) {
      errors.push(`${key} is not a real date`);
    }
  } else if (rule.type === "array") {
    if (!Array.isArray(value)) {
      errors.push(`${key} must be an array`);
      return errors;
    }
    if (rule.minItems !== undefined && value.length < rule.minItems) {
      errors.push(`${key} must not be empty`);
    }
    const itemRule = rule.items || {};
    value.forEach((item, index) => {
      if (itemRule.type === "string" && typeof item !== "string") {
        errors.push(`${key}[${index}] must be a string`);
      } else if (
        itemRule.minLength !== undefined &&
        (typeof item !== "string" || item.length < itemRule.minLength)
      ) {
        errors.push(`${key}[${index}] is empty`);
      }
    });
  } else {
    errors.push(`${key} has an unsupported schema type`);
  }
  return errors;
}

export function validateFrontmatter(data, schema) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return ["frontmatter is not an object"];
  }
  const errors = [];
  for (const key of schema.required || []) {
    if (!Object.prototype.hasOwnProperty.call(data, key)) {
      errors.push(`missing required field ${key}`);
    }
  }
  for (const [key, rule] of Object.entries(schema.properties || {})) {
    if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
    for (const error of checkRule(key, data[key], rule)) {
      errors.push(error);
    }
  }
  return errors;
}

export function extractFencedBlocks(markdown) {
  const blocks = [];
  const re = /```(?:yaml|yml)?[ \t]*\r?\n([\s\S]*?)```/g;
  let match;
  while ((match = re.exec(markdown))) blocks.push(match[1]);
  return blocks;
}

export function extractRequiredSections(spec) {
  const marker = "The body should include, at minimum:";
  const index = spec.indexOf(marker);
  if (index < 0) {
    return { error: "required-section marker missing from SPEC.md" };
  }
  const lines = spec.slice(index + marker.length).split(/\r?\n/);
  const sections = [];
  for (const line of lines) {
    if (line.trim() === "") {
      if (sections.length === 0) continue;
      break;
    }
    const match = line.match(/^\d+\.\s+(.*)$/);
    if (!match) {
      if (sections.length === 0) continue;
      break;
    }
    let item = match[1].trim();
    item = item.replace(/;\s+and$/, "");
    item = item.replace(/;\s*$/, "");
    item = item.replace(/\.\s*$/, "");
    sections.push(item);
  }
  if (sections.length === 0) return { error: "no required sections parsed from SPEC.md" };
  return { sections };
}

export function missingSections(markdown, sections) {
  const found = new Set();
  for (const line of markdown.split(/\r?\n/)) {
    const match = line.match(/^#{1,6}\s+(.*)$/);
    if (match) found.add(match[1].trim().toLowerCase());
  }
  return sections.filter((section) => !found.has(section.toLowerCase()));
}

export function examplePolicyErrors(markdown, rel) {
  const errors = [];
  if (/clara-reviewed/i.test(markdown)) {
    errors.push(
      `${rel} uses "Clara-reviewed". This repository cannot verify a Clara review.`,
    );
  }
  if (/certifies the company/i.test(markdown)) {
    errors.push(`${rel} claims validation certifies the company`);
  }
  for (const { re, label } of SECRET_PATTERNS) {
    if (re.test(markdown)) errors.push(`${rel} contains a ${label}`);
  }
  return errors;
}

function read(root, rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function checkRepository(root) {
  const errors = [];
  const spec = read(root, "SPEC.md");
  const readme = read(root, "README.md");
  const changelog = read(root, "CHANGELOG.md");
  const license = read(root, "LICENSE");
  const agents = read(root, "AGENTS.md");
  const pkg = JSON.parse(read(root, "package.json"));
  const schema = JSON.parse(
    read(root, "schema/clara-risk-md-v0.frontmatter.schema.json"),
  );
  const requiredFile = JSON.parse(read(root, "schema/required-sections.json"));

  const specVersion = (spec.match(/Version\s+(\d+\.\d+)/) || [])[1] || null;
  const changelogVersion = (changelog.match(/##\s+(\d+\.\d+)/) || [])[1] || null;
  const readmeVersion = (readme.match(/\bv(\d+\.\d+)\b/) || [])[1] || null;
  if (!specVersion || !changelogVersion || !readmeVersion) {
    errors.push("could not read v0.x version from SPEC.md, CHANGELOG.md, and README.md");
  } else if (
    specVersion !== changelogVersion ||
    specVersion !== readmeVersion
  ) {
    errors.push(
      `version mismatch: SPEC ${specVersion}, CHANGELOG ${changelogVersion}, README ${readmeVersion}`,
    );
  } else if (
    pkg.version !== specVersion &&
    !String(pkg.version).startsWith(`${specVersion}.`)
  ) {
    errors.push(
      `package.json version ${pkg.version} does not match spec version ${specVersion}`,
    );
  }

  if (!license.includes("Apache License") || !license.includes("Version 2.0")) {
    errors.push("LICENSE is not Apache License Version 2.0");
  }

  for (const phrase of [
    "have not yet been released",
    "does not include that tooling yet",
  ]) {
    if (spec.includes(phrase) || readme.includes(phrase)) {
      errors.push(`stale phrase still present: ${phrase}`);
    }
  }

  const keptSentence =
    "No tool, company, or agent may infer a Clara review from format compliance alone.";
  if (!spec.includes(keptSentence)) {
    errors.push("SPEC.md is missing the Clara-review provenance sentence");
  }
  if (!readme.includes("not an adopted insurance standard")) {
    errors.push("README.md is missing the not-a-standard boundary");
  }
  if (!readme.includes("npm run check:docs")) {
    errors.push("README.md is missing the check:docs pointer");
  }
  for (const snippet of [
    "npm run check:docs",
    "Clara-reviewed",
    "adopted insurance standard",
    "credentials",
  ]) {
    if (!agents.includes(snippet)) {
      errors.push(`AGENTS.md is missing required note: ${snippet}`);
    }
  }

  if (!pkg.scripts || pkg.scripts["check:docs"] !== "node scripts/check-spec.mjs") {
    errors.push("package.json check:docs script is missing");
  }
  if (!pkg.scripts || typeof pkg.scripts.test !== "string") {
    errors.push("package.json test script is missing");
  }

  const extracted = extractRequiredSections(spec);
  if (extracted.error) errors.push(extracted.error);
  else if (!sameJson(extracted.sections, requiredFile.sections)) {
    errors.push(
      "schema/required-sections.json does not match the ordered list in SPEC.md section 3",
    );
  }

  const fenced = extractFencedBlocks(spec).filter((block) =>
    block.includes("schema_version"),
  );
  if (fenced.length !== 2) {
    errors.push(`SPEC.md should contain 2 frontmatter examples, found ${fenced.length}`);
  }
  let canonical = null;
  fenced.forEach((block, index) => {
    const parsed = parseFrontmatter(block.trimStart());
    if (parsed.error) {
      errors.push(`SPEC.md frontmatter example ${index + 1}: ${parsed.error}`);
      return;
    }
    for (const error of validateFrontmatter(parsed.data, schema)) {
      errors.push(`SPEC.md frontmatter example ${index + 1}: ${error}`);
    }
    if (!sameJson(parsed.keys, schema.required)) {
      errors.push(
        `schema required keys do not match SPEC.md frontmatter example ${index + 1}`,
      );
    }
    if (!canonical) canonical = parsed.data;
    else if (!sameJson(canonical, parsed.data)) {
      errors.push("SPEC.md frontmatter examples disagree");
    }
  });

  const exampleDir = path.join(root, "examples");
  const exampleFiles = listFiles(exampleDir).filter((file) => file.endsWith(".md"));
  if (exampleFiles.length === 0) errors.push("examples/ has no markdown record");
  for (const file of exampleFiles) {
    const rel = path.relative(root, file);
    const markdown = fs.readFileSync(file, "utf8");
    const parsed = parseFrontmatter(markdown);
    if (parsed.error) {
      errors.push(`${rel}: ${parsed.error}`);
      continue;
    }
    for (const error of validateFrontmatter(parsed.data, schema)) {
      errors.push(`${rel}: ${error}`);
    }
    if (extracted.sections) {
      for (const section of missingSections(markdown, extracted.sections)) {
        errors.push(`${rel}: missing section ${section}`);
      }
    }
    if (canonical && !sameJson(parsed.data, canonical) && rel === "examples/acme-2026-q3.md") {
      errors.push(`${rel}: frontmatter drifted from the SPEC.md example`);
    }
    for (const error of examplePolicyErrors(markdown, rel)) errors.push(error);
  }

  const scanRoots = [
    path.join(root, "README.md"),
    path.join(root, "AGENTS.md"),
    path.join(root, "examples"),
    path.join(root, "schema"),
    path.join(root, "scripts"),
    path.join(root, "docs"),
  ];
  const scanFiles = [];
  for (const target of scanRoots) {
    if (!fs.existsSync(target)) continue;
    const stat = fs.statSync(target);
    if (stat.isDirectory()) scanFiles.push(...listFiles(target));
    else scanFiles.push(target);
  }
  for (const file of scanFiles) {
    if (!/\.(md|json|mjs|yml|yaml)$/.test(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    if (text.includes(EM_DASH)) {
      errors.push(`${path.relative(root, file)} contains an em dash`);
    }
  }

  return errors;
}

const entry = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href
  : "";
if (import.meta.url === entry) {
  const root = repoRootFrom(path.dirname(fileURLToPath(import.meta.url)));
  const errors = checkRepository(root);
  if (errors.length) {
    console.error("RISK.md checks failed:");
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }
  console.log("RISK.md checks passed.");
}
