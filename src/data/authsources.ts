export const AUTH_SOURCE_GROUPS: { label: string; options: string[] }[] = [
  { label: "Identity providers and MFA", options: ["Okta", "Microsoft Entra ID", "Ping Identity", "Duo", "Google Workspace", "OneLogin", "ForgeRock", "CyberArk Identity", "Auth0", "Shibboleth"] },
  { label: "Directories", options: ["Microsoft Active Directory", "Microsoft ADFS", "LDAP directory"] },
];

export const AUTH_SOURCE_OTHER = "Other";

export const isKnownAuthSource = (name: string) => AUTH_SOURCE_GROUPS.some((g) => g.options.includes(name));
