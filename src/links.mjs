/**
 * Which job board a posting link belongs to, a key that is the same for every
 * link to one posting, and the list of boards to read. Boards are discovered from
 * links that were real postings (public lists and the tracker), never guessed.
 */

/** @param {string} u */
const clean = (u) => { try { return new URL(u); } catch { return null; } };
/** The last item of a list the caller has checked is not empty. @param {string[]} a */
const last = (a) => a[a.length - 1];
/** Board kinds named by the host's second label. @type {Record<string, string>} */
const HOSTED = { applytojob: 'jazzhr', bamboohr: 'bamboohr', pinpointhq: 'pinpoint', breezy: 'breezy', jibeapply: 'jibeapply' };

/**
 * @param {string} link
 * @returns {{kind: string, board: string, id: string}|null}
 */
export function boardOf(link) {
  const u = clean(link); if (!u) return null;
  const h = u.hostname.replace(/^www\./, '').toLowerCase(); const p = u.pathname; const seg = p.split('/').filter(Boolean);
  let m;
  if (/^(job-boards|boards)\.greenhouse\.io$/.test(h)) {
    const board = u.searchParams.get('for') ?? seg[0]; const id = u.searchParams.get('token') ?? u.searchParams.get('gh_jid') ?? p.match(/\/jobs\/(\d+)/)?.[1];
    return board && id && board !== 'embed' ? { kind: 'greenhouse', board: board.toLowerCase(), id } : null;
  }
  if (h === 'jobs.ashbyhq.com' && seg[1]) return { kind: 'ashby', board: decodeURIComponent(seg[0]), id: seg[1] };
  if (/^jobs\.(eu\.)?lever\.co$/.test(h) && seg[1]) return { kind: 'lever', board: (h.includes('eu.') ? 'eu:' : '') + seg[0], id: seg[1] };
  if (h.endsWith('.myworkdayjobs.com')) {
    const tenant = h.split('.')[0]; const s = seg.filter((x) => !/^[a-z]{2}(-[A-Za-z]{2})?$/.test(x)); const at = s.indexOf('job') === -1 ? s.indexOf('details') : s.indexOf('job');
    if (at < 1) return null;
    return { kind: 'workday', board: `${h}/${tenant}/${s[at - 1]}`, id: last(decodeURIComponent(last(s)).split('_')).replace(/-\d$/, '') };
  }
  if (/^wd\d+\.myworkdaysite\.com$/.test(h)) {
    const s = seg.filter((x) => !/^[a-z]{2}(-[A-Za-z]{2})?$/.test(x)); const r = s.indexOf('recruiting');
    return r >= 0 && s[r + 2] && s.includes('job') ? { kind: 'workday', board: `${h}/${s[r + 1]}/${s[r + 2]}`, id: last(last(s).split('_')).replace(/-\d$/, '') } : null;
  }
  if (/^(jobs|careers)\.smartrecruiters\.com$/.test(h) && seg[1]) return { kind: 'smartrecruiters', board: seg[0], id: seg[1].match(/^\d+/)?.[0] ?? seg[1] };
  if (h.endsWith('.oraclecloud.com') && (m = p.match(/\/sites\/([^/]+)\/(?:requisitions\/preview|job)\/(\d+)/))) return { kind: 'oracle', board: `${h}/${m[1]}`, id: m[2] };
  if (h.endsWith('.icims.com') && (m = p.match(/\/jobs\/(\d+)/))) return { kind: 'icims', board: h.split('.')[0], id: m[1] };
  if ((m = h.match(/^(recruiting2?)\.ultipro\.(com|ca)$/)) && /jobboard/i.test(seg[1] ?? '')) return { kind: 'ultipro', board: `${m[1]}/${m[2]}/${seg[0]}/${seg[2]}`, id: u.searchParams.get('opportunityId') ?? last(seg) };
  if (h === 'ats.rippling.com') { const s = seg.filter((x) => !/^[a-z]{2}-[A-Z]{2}$/.test(x)); return s[2] ? { kind: 'rippling', board: s[0], id: s[2] } : null; }
  if (h === 'apply.workable.com' && seg[0] && seg[0] !== 'j') return { kind: 'workable', board: seg[0], id: last(seg) };
  if ((m = h.match(/^([\w-]+)\.(applytojob|bamboohr|pinpointhq|breezy|jibeapply)\.(?:com|hr)$/))) return { kind: HOSTED[m[2]], board: m[1], id: (m[2] === 'applytojob' ? seg[1] ?? seg.at(-1) : seg.at(-1)) ?? '' };
  if (h.endsWith('.eightfold.ai')) return { kind: 'eightfold', board: `${h}/${u.searchParams.get('domain') ?? ''}`, id: p.match(/job\/(\d+)/)?.[1] ?? u.searchParams.get('pid') ?? '' };
  if (h === 'amazon.jobs' && (m = p.match(/jobs\/(\d+)/))) return { kind: 'amazon', board: 'amazon', id: m[1] };
  return null;
}

/**
 * A key that is the same for every link to one posting.
 * @param {string} link
 * @returns {string|null}
 */
export function postingKey(link) {
  const u = clean(link); if (!u) return null;
  const jid = u.searchParams.get('gh_jid');
  const b = boardOf(link);
  if (jid || b?.kind === 'greenhouse') return `gh:${jid ?? b?.id}`;
  if (b?.kind === 'workday') return `wd:${b.board.split('/')[1]}:${b.id.toLowerCase()}`;
  if (b && b.id) return `${b.kind}:${['ashby', 'lever', 'amazon', 'rippling', 'smartrecruiters', 'eightfold'].includes(b.kind) ? '' : `${b.board.toLowerCase()}:`}${b.id.toLowerCase()}`;
  return `url:${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/(apply|application)?\/?$/, '')}${[...u.searchParams].filter(([k]) => !/^(utm_|source|src|ref|gh_src|lang|ats|embed|iisn|iis|mode|hl)/i.test(k)).map(([k, v]) => `&${k}=${v}`).sort().join('')}`.toLowerCase();
}

/**
 * Merge seeds and the boards seen in `links` into the inventory, in place.
 * @param {Record<string, import('./types.mjs').BoardEntry>} inv the saved inventory, keyed "kind|board"
 * @param {{link: string, company?: string, weight: number}[]} links
 * @param {{kind: string, board: string, company?: string}[]} seeds always read, at weight 3
 * @returns {Record<string, import('./types.mjs').BoardEntry>}
 */
export function mergeInventory(inv, links, seeds) {
  const put = (/** @type {string} */ kind, /** @type {string} */ board, /** @type {string|undefined} */ company, /** @type {number} */ weight) => {
    const e = (inv[`${kind}|${board}`] ??= { kind, board, company, weight: 0, fails: 0 });
    e.weight = Math.max(e.weight, weight); e.company ||= company;
  };
  for (const s of seeds) put(s.kind, s.board, s.company, 3);
  for (const { link, company, weight } of links) {
    const b = boardOf(link);
    if (b && b.board && !(b.kind === 'eightfold' && b.board.endsWith('/'))) put(b.kind, b.board, company, weight);
  }
  return inv;
}
