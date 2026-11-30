import { uid } from "../lib/defaults";
import type { Contact, Customer, Project } from "../lib/model";
import { Card, Field } from "./controls";

type SetFn = (fn: (p: Project) => Project) => void;

const ROLES = ["Executive sponsor", "Project manager", "Technical lead", "Security / IAM owner", "Application owner", "HR / identity source owner", "Procurement / legal", "Finance", "Other"];

const STATUS_TEXT: Record<Customer["status"], string> = {
  idle: "Enter the customer website and the Studio reads its public pages for head office details.",
  fetching: "Reading the website...",
  found: "Head office details found on the website. Please check each one.",
  partial: "Some details were found on the website. Fill in the rest below.",
  none: "The website was read but no head office details could be found. Enter them below.",
  error: "The website could not be read. Check the domain, or enter the details below.",
};

interface Props {
  project: Project;
  set: SetFn;
  onLookup: (website: string, force: boolean) => void;
}

export function CustomerStep({ project, set, onLookup }: Props) {
  const c = project.customer;
  const setC = (patch: Partial<Customer>) => set((p) => ({ ...p, customer: { ...p.customer, ...patch } }));
  const updateContact = (id: string, patch: Partial<Contact>) =>
    set((p) => ({ ...p, contacts: p.contacts.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const addContact = (patch: Partial<Contact> = {}) =>
    set((p) => ({ ...p, contacts: [...p.contacts, { id: uid(), name: "", title: "", role: "Project manager", email: "", phone: "", notes: "", ...patch }] }));
  const domain = project.website.trim() || c.domain;
  const unused = c.foundEmails.filter((e) => !project.contacts.some((x) => x.email.toLowerCase() === e));

  return (
    <>
      <Card
        title="Head office details"
        subtitle="Read from the customer's own website only. Nothing else is searched. Websites vary, so check everything and correct it."
        aside={
          <button className="btn" disabled={!domain || c.status === "fetching"} onClick={() => onLookup(domain, true)}>
            {c.status === "fetching" ? "Reading website..." : c.fetchedAt ? "Read website again" : "Read website"}
          </button>
        }
      >
        <div className="grid2">
          <Field label="Customer website">
            <input
              value={project.website}
              placeholder="customerx.com"
              onChange={(e) => set((p) => ({ ...p, website: e.target.value }))}
              onBlur={(e) => e.target.value.trim() && onLookup(e.target.value, false)}
              onKeyDown={(e) => e.key === "Enter" && project.website.trim() && onLookup(project.website, true)}
            />
          </Field>
          <div className={`lookup-status ${c.status}`} role="status">
            {STATUS_TEXT[c.status]}
            {c.sources.length > 0 && (
              <span className="hint block">
                Read: {c.sources.map((s, i) => (
                  <span key={s}>{i > 0 && ", "}<a href={s} target="_blank" rel="noreferrer">{s.replace(/^https?:\/\/(www\.)?/, "")}</a></span>
                ))}
                {c.fetchedAt ? ` on ${c.fetchedAt}` : ""}
              </span>
            )}
          </div>
        </div>

        <div className="grid2 spaced">
          <Field label="Official company name"><input value={c.officialName} onChange={(e) => setC({ officialName: e.target.value })} /></Field>
          <Field label="Main phone"><input value={c.phone} onChange={(e) => setC({ phone: e.target.value })} /></Field>
          <Field label="Head office address" hint={c.addressGuessed && c.address ? "Picked from page text rather than a structured address. Please check it." : undefined}>
            <textarea rows={2} value={c.address} onChange={(e) => setC({ address: e.target.value, addressGuessed: false })} />
          </Field>
          <Field label="General email"><input value={c.email} onChange={(e) => setC({ email: e.target.value })} /></Field>
          <Field label="Country"><input value={c.country} onChange={(e) => setC({ country: e.target.value })} /></Field>
          <Field label="LinkedIn page"><input value={c.linkedin} onChange={(e) => setC({ linkedin: e.target.value })} /></Field>
          <Field label="Founded"><input value={c.founded} onChange={(e) => setC({ founded: e.target.value })} /></Field>
          <Field label="Employees"><input value={c.employees} onChange={(e) => setC({ employees: e.target.value })} /></Field>
        </div>
        <Field label="About the company">
          <textarea rows={3} value={c.description} onChange={(e) => setC({ description: e.target.value })} />
        </Field>
      </Card>

      <Card
        title="Customer contacts"
        subtitle="The people you are working with on this scope. They appear in the documents."
        aside={<button className="btn primary" onClick={() => addContact()}>+ Add contact</button>}
      >
        {unused.length > 0 && (
          <div className="found-emails">
            <span className="hint">Email addresses found on the website:</span>
            {unused.map((e) => (
              <button key={e} className="chip" onClick={() => addContact({ email: e })}>{e} +</button>
            ))}
          </div>
        )}
        {project.contacts.length === 0 && <div className="empty">No contacts yet. Add the main customer contacts, such as the sponsor, project manager and technical lead.</div>}
        <div className="contacts">
          {project.contacts.map((x) => (
            <div className="contact" key={x.id}>
              <div className="contact-grid">
                <Field label="Name"><input value={x.name} onChange={(e) => updateContact(x.id, { name: e.target.value })} placeholder="Full name" /></Field>
                <Field label="Job title"><input value={x.title} onChange={(e) => updateContact(x.id, { title: e.target.value })} /></Field>
                <Field label="Role on the project">
                  <select value={x.role} onChange={(e) => updateContact(x.id, { role: e.target.value })}>
                    {ROLES.map((r) => <option key={r}>{r}</option>)}
                  </select>
                </Field>
                <Field label="Email">
                  <input type="email" value={x.email} className={x.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email) ? "invalid" : ""} onChange={(e) => updateContact(x.id, { email: e.target.value })} placeholder="name@customerx.com" />
                </Field>
                <Field label="Phone"><input value={x.phone} onChange={(e) => updateContact(x.id, { phone: e.target.value })} /></Field>
                <Field label="Notes"><input value={x.notes} onChange={(e) => updateContact(x.id, { notes: e.target.value })} placeholder="Availability, preferences" /></Field>
              </div>
              <button className="icon-btn" title="Remove contact" onClick={() => set((p) => ({ ...p, contacts: p.contacts.filter((y) => y.id !== x.id) }))}>x</button>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
