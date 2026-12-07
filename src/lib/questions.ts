import { engagementAssumptions, customerOf } from "./sow";
import type { AppLine, Estimate, Project } from "./model";

export type QuestionCategory = "scope" | "identity" | "technical" | "timeline" | "commercial" | "team" | "assumptions";

export const QUESTION_CATEGORIES: { id: QuestionCategory; title: string; blurb: string }[] = [
  { id: "scope", title: "Scope and systems", blurb: "What is being connected and how big it is." },
  { id: "identity", title: "Identities, access and governance", blurb: "Who is covered and how access is managed." },
  { id: "technical", title: "Environment and security", blurb: "Hosting, connectivity, compliance and data." },
  { id: "timeline", title: "Timeline and delivery", blurb: "Dates, go-lives and constraints." },
  { id: "commercial", title: "Expectations and commercials", blurb: "Success measures, budget and support after go-live." },
  { id: "team", title: "People and responsibilities", blurb: "Who does what on each side." },
  { id: "assumptions", title: "Assumptions to confirm", blurb: "What the estimate currently assumes." },
];

/**
 * missing: nothing in the supplied material answers it.
 * assumed: the estimate uses a default that nobody has confirmed.
 * confirm: a figure came from the documents or the team and should be checked with the customer.
 */
export type QuestionBasis = "missing" | "assumed" | "confirm";

export interface Question {
  id: string;
  category: QuestionCategory;
  text: string;
  /** Customer-safe reason, shown to the customer when the person sending chooses to. */
  why: string;
  basis: QuestionBasis;
  priority: "high" | "normal";
}

export interface QuestionSet {
  questions: Question[];
  /** Topics the supplied material already answers, so they are not asked again. */
  covered: { id: string; category: QuestionCategory; topic: string; evidence: string; question: Question }[];
  /** Whether any document or notes were available to search. */
  hadSources: boolean;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const label = (a: AppLine) => a.name.trim() || a.type || "Unnamed system";
const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** Whether the app's own name sits close to wording that gives its version, hosting or size. */
function describedIn(text: string, a: AppLine): boolean {
  const n = esc(label(a));
  const detail = "(version|release|v\\d|on[- ]?prem|on premise|cloud|hosted|saas|\\d[\\d,]*\\s*(users|accounts|identities|employees|records))";
  return new RegExp(`${n}[^.\\n]{0,140}${detail}|${detail}[^.\\n]{0,60}${n}`, "i").test(text);
}

function snippet(text: string, at: number, len: number): string {
  const from = Math.max(0, at - 70);
  const body = text.slice(from, at + len + 90).replace(/\s+/g, " ").trim();
  return `${from > 0 ? "... " : ""}${body} ...`;
}

export function buildQuestions(p: Project, e: Estimate, sourceText = ""): QuestionSet {
  const src = `${sourceText}\n${p.extraAssumptions}\n${p.paramNotes}${p.startDate ? `\nPlanned start date ${p.startDate}` : ""}`;
  const hadSources = src.trim().length > 40;
  const questions: Question[] = [];
  const covered: QuestionSet["covered"] = [];
  const Q = (r: number) => e.lines[r]?.e ?? 0;
  const live = p.apps.filter((a) => a.qty > 0 && !a.phase2);
  const explicit = (row: number) => p.inputs[row] !== undefined && p.inputs[row] !== null;

  const add = (
    id: string,
    category: QuestionCategory,
    topic: string,
    text: string,
    why: string,
    o: { found?: RegExp; basis?: QuestionBasis; priority?: "high" | "normal" } = {},
  ) => {
    const question: Question = { id, category, text, why, basis: o.basis ?? "missing", priority: o.priority ?? "normal" };
    const hit = o.found ? src.match(o.found) : null;
    if (hit) {
      covered.push({ id, category, topic, evidence: snippet(src, hit.index ?? 0, hit[0].length), question });
      return;
    }
    questions.push(question);
  };

  const systems = live.filter((a) => a.type || a.name);
  const undescribed = systems.filter((a) => !describedIn(src, a));
  if (undescribed.length)
    add(
      "systems-detail",
      "scope",
      "Product, version and hosting of each system",
      `For each of these systems, please tell us the product and version, whether it is cloud or on premise, and roughly how many accounts it holds: ${list(undescribed.map(label))}.`,
      "Each connector is built and tested differently depending on the product, version and where it runs.",
      { priority: "high" },
    );

  const multi = live.filter((a) => a.qty > 1);
  if (multi.length)
    add(
      "systems-instances",
      "scope",
      "Number of separate instances",
      `We have counted ${list(multi.map((a) => `${a.qty} separate ${label(a)} systems`))}. Please list each one, or correct the number.`,
      "The estimate is built per system, so one extra instance adds connector and testing effort.",
      { basis: "confirm", priority: "high" },
    );

  const noType = live.filter((a) => !a.type);
  if (noType.length)
    add("systems-unknown", "scope", "Unidentified systems", `We could not tell what product ${list(noType.map(label))} ${noType.length === 1 ? "is" : "are"}. What is it, and does it have an API, a database or only file exports?`, "We need to know how it can be connected.", { priority: "high" });

  const provisioning = live.filter((a) => (a.lcm || a.ar || a.pwd) && a.write === "NA");
  if (provisioning.length)
    add(
      "provisioning-method",
      "scope",
      "How access is provisioned",
      `When access changes in ${list(provisioning.map(label))}, should SailPoint update the system directly, raise a ticket for an administrator, or should someone do it by hand?`,
      "Direct provisioning needs write access and more build and testing than ticketed or manual fulfilment.",
      { priority: "high" },
    );

  const others = live.filter((a) => !a.auth && !a.phase2).length;
  if (others > 0)
    add(
      "scope-priority",
      "scope",
      "Must-have versus later-phase systems",
      "Which of these systems are essential for the first go-live, and which could follow in a later phase if the timeline or budget is tight?",
      "It lets us propose a phased plan without reworking the scope.",
      { found: /phase\s*2|later phase|second phase|must[- ]have|nice[- ]to[- ]have|MoSCoW|priority (systems|applications)/i },
    );

  const phase2 = p.apps.filter((a) => a.phase2 && a.qty >= 0);
  if (phase2.length)
    add("phase2-confirm", "scope", "Items planned for a later phase", `We have set ${list(phase2.map(label))} aside for a later phase. Is that acceptable, and do you have a target for when they would follow?`, "These are not in the current estimate.", { basis: "confirm" });

  const auths = live.filter((a) => a.auth);
  if (!auths.length)
    add("auth-source", "identity", "Authoritative source of identities", "Which system is the master record of who works for you (for example an HR system or a directory), and which other systems hold people that need to be included?", "Everything else is built on a trusted list of people.", { priority: "high" });
  else {
    add(
      "identity-types",
      "identity",
      "Types of identity",
      `Beyond permanent employees, which other groups need an identity (contractors, temporary staff, partners, students, service accounts), and which system is the master for each? ${auths.every((a) => (a.profiles ?? 1) === 1) ? `We have assumed ${list(auths.map(label))} covers one type of identity.` : ""}`.trim(),
      "Each additional type of identity can need its own rules and lifecycle events.",
      { found: /contractor|non-?employee|temporary staff|contingent|vendor staff|student|volunteer|casual/i, priority: "high" },
    );
    add(
      "identity-count",
      "identity",
      "Number of identities",
      "Roughly how many people will be managed (employees, contractors and others), and how many join, move and leave in a year?",
      "Volumes drive load testing and the size of the data-cleanse and certification effort.",
      { found: /\d[\d,]*\s*(employees|identities|staff|users|people|FTE)/i },
    );
  }

  add(
    "data-quality",
    "identity",
    "Quality of identity data",
    "How reliable is the data in your HR and directory systems? For example, are there duplicate people, missing managers or emails, or no common unique ID that links a person across systems?",
    "Poor data usually needs cleansing before accounts can be matched to people.",
    { found: /data quality|duplicate (record|identit|account)|cleans|unique (id|identifier)/i },
  );

  if (Q(52) > 0) {
    add(
      "lcm-events",
      "identity",
      "Joiner, mover and leaver processes",
      `Which lifecycle events should be automated (new starter, role change, leaver, rehire, long-term leave, contractor end date)? ${!explicit(53) && p.assumeDefaults ? "We have assumed a simple joiner and leaver process for now." : ""}`.trim(),
      "Each lifecycle event is configured and tested separately.",
      { found: /joiner|mover|leaver|rehire/i, basis: !explicit(53) && p.assumeDefaults ? "assumed" : "missing", priority: "high" },
    );
    add(
      "birthright",
      "identity",
      "Birthright access and roles",
      "Is there an existing role or access model (for example a role per job title or department)? What access should every new starter receive automatically?",
      "This sets the number of birthright roles and how much role design is needed.",
      { found: /birthright|role model|RBAC|role[- ]based|access profile/i, basis: !explicit(59) && p.assumeDefaults ? "assumed" : "missing" },
    );
  }

  if (Q(61) > 0) {
    add(
      "ar-approvals",
      "identity",
      "Access request and approvals",
      "Who should be able to request access, who approves it (manager, application owner, security), and are there any requests that need more than one approval?",
      "Approval design and the number of requestable items drive workflow effort.",
      { found: /approv(al|er)|request(able)? (access|item)|self[- ]service request/i, basis: !explicit(62) && p.assumeDefaults ? "assumed" : "missing", priority: "high" },
    );
    add(
      "itsm",
      "technical",
      "Service desk or ticketing tool",
      "Do you use a service desk tool such as ServiceNow or Jira Service Management, and should requests or tasks be raised there?",
      "Ticket integration is a separate piece of work.",
      { found: /service ?now|jira|ITSM|service desk|ticketing|remedy|freshservice/i },
    );
  }

  if (Q(48) > 0)
    add("certifications", "identity", "Access reviews", "Who reviews access (managers, system owners), how often, and for which systems? Is there a regulator or audit requirement behind it?", "It sets the number of certification campaigns to configure.", { found: /certification|attestation|recertification|access review|campaign/i });

  if (live.some((a) => a.sod) || Q(65) > 0)
    add("sod", "identity", "Segregation of duties", "Do you already have a segregation of duties policy or conflict matrix? Roughly how many rules, and should conflicts be blocked or only reported?", "Preventive policies take noticeably more design and testing than detective ones.", { found: /segregation of duties|SoD|toxic combination|conflict matrix/i });

  if (live.some((a) => a.pwd) || Q(39) > 0)
    add("password", "identity", "Password management", "Do users need self-service password reset or sync across systems? Is there a desktop password reset requirement?", "Password management adds connector and client-side work.", { found: /password/i });

  add(
    "sso-mfa",
    "technical",
    "Sign-in and multi-factor authentication",
    "How do people sign in today (for example Entra ID, Okta, ADFS), and is multi-factor authentication already in place for administrators and users?",
    "It determines how the new service is secured and how people reach it.",
    { found: /\bSSO\b|single sign|SAML|\bMFA\b|multi[- ]?factor|\bOkta\b|Entra|Azure AD|ADFS|PingFederate|Ping Identity/i },
  );

  const onPrem = live.filter((a) => /active directory|ldap|jdbc|database|direct|mainframe|oracle|sql server|unix|linux|windows|file ?share|flat ?file|delimited/i.test(`${a.type} ${a.name}`));
  if (onPrem.length)
    add(
      "connectivity",
      "technical",
      "Network access to on-premise systems",
      `How are ${list(onPrem.map(label))} reached from outside your network? Can you host a virtual machine for SailPoint's connector, and how long does a firewall change usually take?`,
      "On-premise systems usually need a virtual appliance and approved network paths before work can begin.",
      { found: /firewall|virtual appliance|\bVPN\b|private link|network access|whitelist|allow[- ]?list/i, priority: "high" },
    );

  add(
    "compliance",
    "technical",
    "Compliance and security requirements",
    "Which regulations or standards apply (for example SOX, APRA CPS 234, ISO 27001, IRAP, GDPR), and is a security review, penetration test or data-residency requirement expected before go-live?",
    "These can add approval steps, documentation and testing that sit outside the build.",
    { found: /\bSOX\b|APRA|CPS ?23\d|ISO ?27001|IRAP|GDPR|\bPCI\b|HIPAA|data residency|security review|pen(etration)? test|regulatory requirement|compliance requirement/i },
  );

  if (p.thirdTenant == null)
    add("environments", "technical", "Test environments", "Do you need a separate test (sandbox) environment as well as production, and are there test versions of the connected systems with realistic data?", "Testing against realistic data needs a safe place to run it.", { found: /sandbox|non-?prod|test environment|UAT environment|dev(elopment)? tenant|staging/i });

  if (p.migration === null)
    add("migration", "scope", "New implementation or migration", "Is this a new implementation, or a move from an existing identity platform such as SailPoint IdentityIQ? If a move, which version?", "A migration needs a different plan and effort.", { found: /migrat|upgrade|IdentityIQ|IIQ|legacy|replace/i, priority: "high" });
  else if (p.migration)
    add(
      "migration-detail",
      "scope",
      "Existing platform to migrate",
      `Please share how ${p.legacySystem.trim() || "the existing platform"} is set up today: version, number of applications, custom rules, workflows, reports and plugins, and what must be rebuilt rather than retired.`,
      "Customisations have no automatic equivalent and are where migrations vary most.",
      { found: /custom rule|workflow|plugin|BeanShell|rule library/i, priority: "high" },
    );

  add(
    "start-date",
    "timeline",
    "Start date and deadline",
    "When would you like the work to start, and is there a date it must be finished by (for example a contract end, audit, merger or system retirement)?",
    "A fixed end date decides how many people are needed and whether the work is phased.",
    { found: /start date|commence|kick[- ]?off date|go[- ]?live date|deadline|must be (live|complete)|by (the )?(end of )?(Q[1-4]|january|february|march|april|may|june|july|august|september|october|november|december|20\d\d)/i, priority: "high" },
  );

  add(
    "go-live",
    "timeline",
    "Go-live approach",
    `Do you want everything live at once, or in waves (by system, business unit or country)? ${Q(88) > 1 ? `We have planned ${Q(88)} go-lives.` : ""}`.trim(),
    "Every go-live adds its own testing and support period.",
    { found: /phased (go[- ]?live|delivery|rollout)|in waves|wave \d|big[- ]?bang|single go[- ]?live|staged (go[- ]?live|rollout)/i, basis: Q(88) > 1 ? "confirm" : "missing" },
  );
  add(
    "blackouts",
    "timeline",
    "Blackout periods and availability",
    "Are there change freezes, financial year-end, holidays or peak periods when work or go-lives cannot happen? When will the right people from your team be away?",
    "These move the dates the plan can use.",
    { found: /blackout|change freeze|code freeze|year[- ]end|holiday|peak period|embargo/i },
  );
  if (e.weeks > 26)
    add("phasing", "timeline", "Willingness to phase", `The plan currently runs about ${Math.round(e.weeks)} weeks. Would you be open to splitting it into phases, or does it need to run as one project?`, "Long single projects carry more delivery risk.", { found: /phase(d)? (approach|delivery)|multi[- ]phase/i, basis: "confirm" });
  if (p.params.onsiteKickoff)
    add("onsite", "timeline", "On-site attendance", "Which locations would on-site sessions take place in, and are your teams comfortable working remotely for the rest of the project?", "It affects travel, scheduling and cost.", { found: /on-?site|remote(ly)?|hybrid/i });

  add(
    "success",
    "commercial",
    "Success criteria",
    "What does a successful outcome look like at go-live (for example automated joiners and leavers, a faster access request, a clean audit result)? Which of these are must-haves?",
    "It keeps the scope focused on what matters most to you.",
    { found: /success criteria|business objective|key objective|expected outcome|desired outcome|business case|success (looks|means)/i, priority: "high" },
  );
  add(
    "budget",
    "commercial",
    "Budget and approval",
    "Is there a budget range or funding approval process we should plan around, and would you prefer a fixed price or time and materials?",
    "It helps us shape options that fit before we finalise the proposal.",
    { found: /budget|funding|fixed[- ]price|time and materials|T&M|cap(ped)? price/i },
  );
  add(
    "acceptance",
    "commercial",
    "Acceptance and sign-off",
    "Who signs off each stage, and how is acceptance defined (for example agreed test cases passed, or no high-severity defects open)?",
    "Clear acceptance avoids rework and delays at the end.",
    { found: /acceptance criteria|sign[- ]?off|go\/no[- ]?go|UAT exit/i },
  );
  add(
    "support-model",
    "commercial",
    "Support after go-live",
    "Who will run the solution day to day after go-live, and do you expect SailPoint to provide ongoing support or a managed service afterwards?",
    "It decides how much hypercare and training to include.",
    { found: /managed service|\bBAU\b|run team|support model|operational support/i },
  );
  add(
    "training",
    "commercial",
    "Training",
    "How many administrators need training, and should it be hands-on in their own tenant or standard sessions?",
    "Training time is quoted in hours.",
    { found: /train(ed|ing)[^.\n]{0,80}\b\d+\s*(admin\w*|people|users|staff)|\b\d+\s*(admin\w*|people|users)[^.\n]{0,60}train/i },
  );

  if (p.clientPm == null)
    add("pm", "team", "Customer project manager", "Will you provide a dedicated project manager for this work, and for roughly how many hours a week?", "It decides whether SailPoint project management is included.", { found: /project manager|PMO|project lead/i, priority: "high" });
  add(
    "stakeholders",
    "team",
    "Stakeholders and decision makers",
    "Who is the executive sponsor, and who from security, HR, IT operations and the business will take part and make decisions?",
    "Slow decisions are the most common cause of delay.",
    { found: /executive sponsor|project sponsor|steering committee|decision[- ]maker/i },
  );
  add(
    "system-owners",
    "team",
    "System owners and access",
    "Who owns each connected system, and can they provide administrator access, test accounts and sample data in good time?",
    "Waiting for access is a frequent early blocker.",
    { found: /system owner|application owner|admin(istrator)? access|service account|test account/i },
  );
  if (p.partner?.on)
    add("third-party", "team", "Other delivery partners", "Is another partner or integrator involved? Please confirm which parts they will deliver and which SailPoint will.", "Responsibilities need to be clear before the plan is final.", { basis: "confirm" });

  if (!live.length)
    add("empty", "scope", "Systems in scope", "Which systems and applications do you want connected? A list with the product, version and approximate number of accounts for each is ideal.", "We cannot size the work without it.", { priority: "high" });

  for (const text of engagementAssumptions(p, e).slice(0, 12))
    questions.push({
      id: `assume-${text.slice(0, 24)}`,
      category: "assumptions",
      text: `Please confirm or correct: ${text}`,
      why: "The estimate depends on this assumption.",
      basis: "confirm",
      priority: "normal",
    });

  return { questions, covered, hadSources };
}

export interface ExportOptions {
  includeWhy: boolean;
  intro: string;
}

export function defaultIntro(p: Project): string {
  const who = customerOf(p);
  return `Thank you for the information shared so far about ${p.projectName.trim() || "the identity project"}. To finalise the scope, timeline and estimate for ${who}, we have a few questions where the material we have does not give a clear answer. If you are not sure about something, "not sure yet" is a useful answer and we will plan around it.`;
}

export function groupQuestions(items: Question[]) {
  return QUESTION_CATEGORIES.map((c) => ({ ...c, items: items.filter((q) => q.category === c.id) })).filter((c) => c.items.length);
}

export function questionsText(p: Project, items: Question[], o: ExportOptions): string {
  const lines: string[] = [`Subject: Questions to finalise the scope for ${customerOf(p)}`, "", o.intro.trim(), ""];
  let n = 1;
  for (const g of groupQuestions(items)) {
    lines.push(g.title.toUpperCase());
    for (const q of g.items) {
      lines.push(`${n}. ${q.text}`);
      if (o.includeWhy) lines.push(`   Why we ask: ${q.why}`);
      n++;
    }
    lines.push("");
  }
  lines.push("Thank you,", p.preparedBy.trim() || "SailPoint Professional Services");
  return lines.join("\n");
}
