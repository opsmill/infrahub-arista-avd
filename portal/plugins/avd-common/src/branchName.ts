/**
 * Branch name rules shared by the form fields (quick feedback) and the
 * avd:preflight:check action (the check that counts), so both agree.
 */

/** Infrahub refuses branch names longer than this. */
const MAX_BRANCH_LENGTH = 250;

/**
 * Lower case; every run of characters outside `[a-z0-9-]` becomes one `-`;
 * leading and trailing `-` are removed.
 */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** `<prefix><slug(source)>`, or an empty string when the slug is empty. */
export function deriveBranchName(prefix: string, source: string): string {
  const slug = slugify(source);
  return slug ? `${prefix}${slug}` : '';
}

/**
 * Why Infrahub would refuse the branch name, as a sentence, or `undefined`
 * when the name is acceptable.
 */
export function branchNameProblem(name: string): string | undefined {
  if (!name) {
    return 'The branch name is empty: enter a name with at least one letter or digit.';
  }
  if (/\s/.test(name)) {
    return `The branch name "${name}" contains a space.`;
  }
  if (name.endsWith('.lock') || name.endsWith('/')) {
    return `The branch name "${name}" must not end with ".lock" or "/".`;
  }
  if (!/^[a-z0-9]/i.test(name)) {
    return `The branch name "${name}" must start with a letter or a digit.`;
  }
  if (name.length > MAX_BRANCH_LENGTH) {
    return `The branch name is too long: ${name.length} characters, at most ${MAX_BRANCH_LENGTH}.`;
  }
  return undefined;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * The branch name the fabric view suggests for "Generate":
 * `generate-<slug(fabric)>-<YYYYmmdd-HHMM>`, in UTC.
 */
export function suggestGenerateBranch(fabric: string, at: Date): string {
  const stamp =
    `${at.getUTCFullYear()}${twoDigits(at.getUTCMonth() + 1)}${twoDigits(
      at.getUTCDate(),
    )}` + `-${twoDigits(at.getUTCHours())}${twoDigits(at.getUTCMinutes())}`;
  return `generate-${slugify(fabric)}-${stamp}`;
}
