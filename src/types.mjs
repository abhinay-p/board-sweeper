/**
 * Shapes shared between modules. Types only: this file exports no values.
 *
 * @typedef {object} Prior What the tracker already says about a company.
 * @property {string[]} areas areas most of its tracked roles have
 * @property {boolean|null} hardware whether it makes hardware; null when unknown
 *
 * @typedef {object} Lane How a profile classifies a role.
 * @property {string|null} lane the profile's name for the kind of role, or null to leave it out
 * @property {string[]} areas tags printed with the role
 * @property {string} why the reason, printed with the role or as the reason it was left out
 * @property {boolean} [weak] the title only fits if the description shows real hardware work
 * @property {boolean} [byCompany] it fits only because of the company, so a person checks it
 *
 * @typedef {object} RoleInput What classify() and screen() see: the listing only. Description checks belong in review().
 * @property {string} title
 * @property {string} company
 * @property {string[]} locations
 * @property {string|null} term
 *
 * @typedef {object} RuleLib Generic text rules a profile builds on.
 * @property {number} year
 * @property {typeof import('./rules/vocab.mjs')} vocab
 * @property {(title: string) => boolean} isIntern
 * @property {(title: string|null|undefined) => string} titleKey
 * @property {(name: string|null|undefined) => string} companyKey
 * @property {(term: string|null|undefined) => boolean} isEarlyTerm Spring or Winter of the profile's year
 * @property {(locations: string[]) => 'us'|'abroad'|'unknown'} country
 * @property {(locations: string[]) => boolean} inCalifornia
 * @property {(locations: string[]) => boolean} inNewYorkState
 * @property {(locations: string[]) => boolean} inNycArea
 * @property {(locations: string[]) => boolean} inSocal
 *
 * @typedef {object} ReviewInput What review() sees once a posting has been opened.
 * @property {string} title
 * @property {string} company
 * @property {string} desc
 * @property {string} lane
 *
 * @typedef {object} Profile Who is searching and what they want. Loaded from a profile file.
 * @property {string} rulesVersion change it whenever classify, screen or review change; earlier verdicts are then forgotten. Year, graduation and aliases are counted automatically
 * @property {string[]} [legacyRulesHashes] old seen.json "rules" values this profile's verdicts are identical to
 * @property {number} year the internship year, 2025-2028 (see SUPPORTED_YEARS in src/rules/index.mjs)
 * @property {{year: number, month: number}} graduation expected graduation; month is 1-12
 * @property {Record<string, string>} lists public listing files to read, by format name (simplify, vansh, roleinbox)
 * @property {string} linksSince postings listed before this day (YYYY-MM-DD) are not used to discover boards
 * @property {string} seedsFile boards to read even if no list links to them, relative to the profile file
 * @property {Record<string, number>} caps most roles per lane per run; lanes not listed get 10
 * @property {string[]} [boardLanes] lanes whose postings on a table list (notify, spacejobs) mark that board as one to read every run
 * @property {string[]} engineeringAreas areas that mark a tracked company as one that makes hardware
 * @property {[RegExp, string][]} [companyAliases] [pattern, key] pairs so spellings of one company match; no g or y flags
 * @property {(company: string, lib: RuleLib) => string|null} [exclude] a reason to leave out every role at this company
 * @property {(role: RoleInput, prior: Prior, lib: RuleLib) => Lane} classify
 * @property {(role: RoleInput, lane: Lane, lib: RuleLib) => string|null} [screen] a reason to leave out a classified role before opening it
 * @property {(role: ReviewInput, ctx: {lane: Lane, prior: Prior}, lib: RuleLib) => {reject?: string, checks?: string[]}} [review] after opening: a reason to leave it out, or things for a person to check
 * @property {(role: {term: string|null, lane: string}, lib: RuleLib) => boolean} [uncapped] roles that don't count toward the caps
 *
 * @typedef {object} BoardEntry One job board in data/boards.json.
 * @property {string} kind greenhouse, workday, ...
 * @property {string} board the board's id within its kind
 * @property {string} [company]
 * @property {number} weight 3 = seed, 2.5 = tracker link, 2 = hardware or tracked company, 1 = other list link
 * @property {number} fails failed reads in a row
 * @property {number} [lastTry] epoch ms
 * @property {number} [lastOk] epoch ms
 * @property {number} [count] internships at the last read
 * @property {number} [empty] reads in a row with no internships
 * @property {string} [error] why the last read failed
 *
 * @typedef {object} Job A posting as a board lists it.
 * @property {string} id
 * @property {string} title
 * @property {string} url
 * @property {string[]} locations
 * @property {string|null} [posted] YYYY-MM-DD
 * @property {string} [company]
 * @property {string} [req]
 * @property {string} [desc]
 * @property {string} [department]
 * @property {string} [path]
 * @property {boolean} [approx]
 * @property {string|null} [olderThan]
 * @property {boolean} [multi]
 *
 * @typedef {object} Detail What opening one posting tells.
 * @property {string} [title]
 * @property {string} [company]
 * @property {string|null} [posted]
 * @property {string[]} [locations]
 * @property {string} [desc]
 * @property {string} [url]
 * @property {string} [id]
 * @property {boolean} [guess] only the page text could be read
 * @property {boolean} [closed]
 * @property {string} [error]
 *
 * @typedef {object} BoardReader
 * @property {(board: string, opts?: {since?: string, company?: string}) => Promise<Job[]>} list
 * @property {(job: {board: string, id: string, url: string, path?: string}) => Promise<Detail>} [detail]
 *
 * @typedef {object} Kept A role the run keeps: printed as READY or CHECK.
 * @property {string} key
 * @property {string} company
 * @property {string} title
 * @property {string} req
 * @property {string|null} term
 * @property {string|null} posted
 * @property {string} posting
 * @property {string} location
 * @property {string} lane
 * @property {string[]} area
 * @property {'yes'|'unclear'} verdict
 * @property {string} why
 * @property {string} quote
 * @property {string[]} notes
 * @property {string} about
 * @property {string[]} sources
 * @property {string[]} checks
 * @property {boolean} hard
 * @property {string} [role] title plus requisition number, set before printing
 * @property {string} [listCompany]
 *
 * @typedef {object} BoardStats
 * @property {number} read
 * @property {number} failed
 * @property {number} empty
 * @property {number} internships
 * @property {Record<string, number>} errors
 *
 * @typedef {object} RunResult What a run finds; written to run.json.
 * @property {string} ranAt
 * @property {string} since
 * @property {string|null} until
 * @property {Record<string, BoardStats|number>} boards "known" is the inventory size; every other key is a kind
 * @property {Record<string, string>} listErrors
 * @property {number} postings
 * @property {Record<string, number>} rejected
 * @property {Kept[]} found
 * @property {Kept[]} ready
 * @property {Kept[]} check
 * @property {number} later
 * @property {Record<string, unknown[][]>} samples
 *
 * @typedef {object} Logger Structured lines on stderr.
 * @property {(event: string, fields?: Record<string, unknown>) => void} info
 * @property {(event: string, fields?: Record<string, unknown>) => void} warn
 * @property {(everyMs: number, fn: () => void) => () => void} every repeats fn until the returned stop() is called
 */

export {};
