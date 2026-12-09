import { COUNTRY_BY_CODE, POPULAR_COUNTRIES, countryGroups } from "../data/countries";
import { DEFAULT_SETTINGS, resetSettings, saveSettings, useSettings } from "../lib/settings";
import { callbackUrl } from "../lib/sfconnect";
import { Card, Field, NumInput } from "./controls";

const GROUPS = countryGroups();

export function SettingsView({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const changed = JSON.stringify(s) !== JSON.stringify(DEFAULT_SETTINGS);

  return (
    <Card
      title="General settings"
      subtitle="Assumptions for every new scoping project. They are saved in this browser and do not change scopes you have already started."
      aside={<button className="btn primary" onClick={onClose}>Back to scoping</button>}
    >
      <div className="settings-grid">
        <Field label="Prepared by" hint="Shown on the cover of documents and in the presentation.">
          <input value={s.preparedBy} placeholder="Your name" onChange={(e) => saveSettings({ preparedBy: e.target.value })} />
        </Field>

        <Field label="Assumed country" hint="Sets the rate card and the currency for new scopes.">
          <select value={s.country} onChange={(e) => saveSettings({ country: e.target.value })} aria-label="Assumed country">
            <optgroup label="Popular">
              {POPULAR_COUNTRIES.map((code) => (
                <option key={code} value={code}>{COUNTRY_BY_CODE[code].name} - {COUNTRY_BY_CODE[code].currency}</option>
              ))}
            </optgroup>
            {GROUPS.map((g) => (
              <optgroup key={g.letter} label={g.letter}>
                {g.countries.map((c) => (
                  <option key={c.code} value={c.code}>{c.name} - {c.currency}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>

        <Field label="Assumed delivery pace" hint="Fast uses more people each week, medium fewer. New scopes assume this pace and you can change it in Refine Assumptions.">
          <div className="row">
            {([["fast", "Fast"], ["medium", "Medium"]] as const).map(([v, label]) => (
              <button key={label} type="button" className={`flag ${s.pace === v ? "on" : ""}`} onClick={() => saveSettings({ pace: v })}>{label}</button>
            ))}
          </div>
        </Field>

        <Field label="Assumed contingency" hint="Extra effort added to cover unknowns.">
          <NumInput value={s.contingencyPct} min={0} max={100} width={110} suffix="%" onChange={(v) => saveSettings({ contingencyPct: v ?? DEFAULT_SETTINGS.contingencyPct })} />
        </Field>
      </div>

      <h3 className="settings-sub">Salesforce connection</h3>
      <p className="hint settings-note">Used by Raise Resource Request. Create a Connected App in Salesforce (Setup, then App Manager) with OAuth enabled, the "Manage user data via APIs (api)" scope and the callback URL below. Turn on "Require Proof Key for Code Exchange (PKCE)" and turn off "Require Secret for Web Server Flow", because this page cannot keep a secret. Also add this page's address under Setup, then CORS. Sign-in lasts for this browser session and no password is stored.</p>
      <div className="settings-grid">
        <Field label="Login URL" hint="https://login.salesforce.com, https://test.salesforce.com for a sandbox, or your My Domain URL.">
          <input value={s.sfLoginUrl} onChange={(e) => saveSettings({ sfLoginUrl: e.target.value })} aria-label="Salesforce login URL" />
        </Field>
        <Field label="Consumer Key" hint="From the Connected App.">
          <input value={s.sfClientId} placeholder="3MVG9..." onChange={(e) => saveSettings({ sfClientId: e.target.value })} aria-label="Salesforce consumer key" />
        </Field>
        <Field label="Callback URL" hint="Add this to the Connected App.">
          <input readOnly value={callbackUrl()} onFocus={(e) => e.target.select()} aria-label="Callback URL" />
        </Field>
      </div>

      <div className="row" style={{ marginTop: 18 }}>
        <button className="btn" disabled={!changed} onClick={resetSettings}>Reset to assumptions</button>
      </div>
    </Card>
  );
}
