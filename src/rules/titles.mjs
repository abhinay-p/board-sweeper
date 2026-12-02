/**
 * What a job title alone says: whether it is an internship, and whether it is
 * plainly meant for someone else (graduate students, another year, abroad).
 */

const INTERN = /\b(intern|interns|internship|internships|co-?ops?|coops?|college student|summer student|student (?:engineer|technician|researcher)|undergraduate (?:research|engineer))\b/i;

/** @param {string} title */
export const isIntern = (title) => INTERN.test(title);

/** @type {[RegExp, string][]} */
const TITLE_NO = [
  [/\bph\.?\s?d\b|doctoral|post-?doc/i, 'PhD'],
  [/\bmba\b|\bll\.m\b|\bjd\b|law (?:student|clerk)/i, 'MBA or law'],
  [/\b(?:manager|coordinator|recruiter|lead|specialist|director)\b.*\bintern(?:ship)?s? (?:experience|program)|\bintern(?:ship)?s? (?:experience|program) (?:manager|coordinator|lead|specialist|recruiter)/i, 'a job running internships'],
  [/\bmaster['’]?s\b(?![^|]*bachelor)|(?<!under)\bgraduate (?:\w+ )?(?:student|intern|research|co-?op)|post[- ]?grad|\bms\/ph|\bgrad intern\b|\(ms\)|\bms intern\b/i, 'graduate students only'],
  [/high school|externship|returnship|new grad|full[- ]time (?!co-?op|intern)|(?<!college )graduate program/i, 'not an internship'],
  [/werkstudent|praktik|stagiaire|\bstage\b|alternance|becari|pasant|estagi|stagista|tirocin/i, 'not in the US'],
];

/**
 * Why a title rules the posting out, or null.
 * @param {string} title
 * @param {number} year the internship year being searched for
 * @returns {string|null}
 */
export function titleReject(title, year) {
  for (const [re, why] of TITLE_NO) if (re.test(title)) return why;
  const target = String(year);
  const years = title.match(/\b20(2[3-9])\b(?!-\d{3})/g);
  if (years && !years.includes(target) && years.some((y) => y < target || y > target)) return `for ${years.join('/')}`;
  return null;
}
