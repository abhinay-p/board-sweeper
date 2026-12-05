/**
 * An example profile: hardware, robotics and aerospace internships anywhere in the
 * US for a bachelor's student graduating in May 2028, plus software roles that start
 * in Spring or Winter. Copy it to profile.mjs at the top of the checkout (or point
 * SWEEPER_PROFILE at your copy) and change what you want.
 *
 * Change rulesVersion whenever you change classify, screen or review: verdicts saved
 * in seen.json by the old rules are then dropped and every posting is opened again.
 * Changes to year, graduation and companyAliases are noticed without it.
 */

/** @type {import('../src/types.mjs').Profile} */
export default {
  rulesVersion: 'example-1',
  year: 2027,
  graduation: { year: 2028, month: 5 },
  // Public listing files, keyed by their format.
  lists: {
    simplify: 'https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json',
    vansh: 'https://raw.githubusercontent.com/vanshb03/Summer2027-Internships/dev/.github/scripts/listings.json',
    roleinbox: 'https://raw.githubusercontent.com/CO0Oper/Internships-jobs/main/data/postings.json',
    notify: 'https://raw.githubusercontent.com/notify-careers/summer-2027-engineering-internships-us/main/README.md',
    spacejobs: 'https://raw.githubusercontent.com/spacejobsnow/Summer2027-Space-Internships/main/data/internships.json',
  },
  // Boards are discovered from list links posted on or after this day.
  linksSince: '2026-07-01',
  // Boards to read every run even if no list links to them: [{"kind": "greenhouse", "board": "...", "company": "..."}].
  seedsFile: './seeds.json',
  caps: { hardware: 30, software: 10 },
  // Lanes whose postings on a table list (notify, spacejobs) make that company's board one to read every run.
  boardLanes: ['hardware'],
  // Tracker areas that mark a company as one that builds hardware.
  engineeringAreas: ['Hardware', 'Embedded', 'Robotics', 'Aerospace', 'Defense'],
  companyAliases: [[/^alphabet\b.*/, 'google']],

  classify(role, prior, lib) {
    const { R, OFF } = lib.vocab;
    const t = role.title.replace(/\b(intern(?:ship)?s?|co-?ops?|summer|spring|winter|fall|20\d\d)\b/gi, ' ');
    const off = t.match(OFF);
    if (off && !R.hardware.test(t) && !R.embedded.test(t)) return { lane: null, areas: [], why: `off-topic: ${off[0].toLowerCase()}` };
    const areas = [];
    if (R.embedded.test(t)) areas.push('Embedded');
    if (R.hardware.test(t)) areas.push('Hardware');
    if (R.robotics.test(t)) areas.push('Robotics');
    if (R.space.test(t)) areas.push('Aerospace');
    if (R.defense.test(t)) areas.push('Defense');
    if (areas.length) return { lane: 'hardware', areas, why: 'hardware role' };
    if (R.software.test(t)) {
      return lib.isEarlyTerm(role.term) ? { lane: 'software', areas: ['Software'], why: 'spring or winter software' } : { lane: null, areas: [], why: 'software outside spring and winter' };
    }
    return { lane: null, areas: [], why: 'not in a wanted area' };
  },

  review(role, _ctx, lib) {
    return { checks: lib.vocab.SCHOOL_ONLY.test(role.title) ? ['may be limited to one school'] : [] };
  },

  // Spring and Winter hardware roles are rarer, so they never wait for a later run.
  uncapped: (role, lib) => lib.isEarlyTerm(role.term) && role.lane !== 'software',
};
