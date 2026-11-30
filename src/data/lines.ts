// Generated from the "Step 2 Questionnaire" sheet of ISC Services Estimation Worksheet 4.2
export interface LineDef { row: number; group: string; label: string; guidance: string; f: number; g: number; auto: boolean; header?: boolean; link?: string | null }
export const LINES: LineDef[] = [
 {
  "row": 7,
  "group": "Foundation",
  "label": "Foundation",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 8,
  "group": "Foundation",
  "label": "Is this an IIQ to IDN SaaS Upgrade?",
  "guidance": "Quantity should be 0 if this is a standard SOW estimate or 1 if this is an estimate for a migration project\nNOTE: This will change the hours estimates in column F for the auto calculations to account for connector migration using the plugin along with time for using the plugin itself",
  "f": 0,
  "g": 40,
  "auto": false,
  "link": null
 },
 {
  "row": 9,
  "group": "Foundation",
  "label": "Duo, RSA, SafeNet, Symantec Strong Authentication (Productized)",
  "guidance": "Configuration of additional strong authentication methods primarily used for password management use case",
  "f": 12,
  "g": 12,
  "auto": false,
  "link": "https://community.sailpoint.com/t5/Admin-Help/Configuring-User-Authentication-Options-for-Password-Resets/ta-p/79278"
 },
 {
  "row": 10,
  "group": "Foundation",
  "label": "Implement Delimited File Upload Utility",
  "guidance": "DelimitedFile connectors require the upload utility to load the file into IdentityNow. It is placed in the client environment on the same server as the files. Qty of 1 includes both Sandbox and Production. \nNOTE: This is auto calculated based on App Input. If this utility has already been configured and this is a Phase 2 estimate, feel free to override and set to 0.",
  "f": 4,
  "g": 4,
  "auto": true,
  "link": null
 },
 {
  "row": 11,
  "group": "Foundation",
  "label": "Authoritative source configuration and data loading and identity setup - OOTB Connector",
  "guidance": "Connecting to source, adding attributes to account schema, building Identity profiles\nSources = Count based on application input tab using feature",
  "f": 14,
  "g": 7,
  "auto": true,
  "link": null
 },
 {
  "row": 12,
  "group": "Foundation",
  "label": "Authoritative source configuration and data loading and identity setup - Web Services for a previously configured application",
  "guidance": "Connecting to source, adding attributes to account schema, grabbing entitlements, building Identity profiles\nSources = Count based on application input tab using feature",
  "f": 24,
  "g": 12,
  "auto": true,
  "link": null
 },
 {
  "row": 13,
  "group": "Foundation",
  "label": "Authoritative source configuration and data loading and identity setup - Web Services",
  "guidance": "Connecting to source, adding attributes to account schema, grabbing entitlements, building Identity profiles\nSources = Count based on application input tab using feature",
  "f": 38,
  "g": 19,
  "auto": true,
  "link": null
 },
 {
  "row": 14,
  "group": "Foundation",
  "label": "Authoritative Source Non-Employee Lifecycle Manager - Contractor Authoritative Source and Form Setup and identity setup",
  "guidance": "NELM Source configuration (schema, account manager, approvers, email template config) plus any bulk import needed.  Qty should be per source, building Identity profiles\nNOTE: NELM should be a connector type for a line item in the App Input (vendors/contractors, etc.)\nSources = Count based on application input tab using feature",
  "f": 16,
  "g": 16,
  "auto": true,
  "link": null
 },
 {
  "row": 15,
  "group": "Foundation",
  "label": "Low Complexity Connector",
  "guidance": "Connecting to source, adding attributes to account schema, grabbing entitlements\nSources = Count based on application input tab using feature",
  "f": 10,
  "g": 2,
  "auto": true,
  "link": null
 },
 {
  "row": 16,
  "group": "Foundation",
  "label": "Medium Complexity Connector",
  "guidance": "These require more than 1 source to set up or an additional component to configure\nSources = Count based on application input tab using feature",
  "f": 22,
  "g": 6,
  "auto": true,
  "link": null
 },
 {
  "row": 17,
  "group": "Foundation",
  "label": "High Complexity Connector",
  "guidance": "This just handles connectivity and aggregation (read).  Functional configuration (write) will be sized below in the appropriate section. \nSources = Count based on application input tab using feature",
  "f": 50,
  "g": 8,
  "auto": true,
  "link": null
 },
 {
  "row": 18,
  "group": "Foundation",
  "label": "High Complexity Connector for a previously configured application",
  "guidance": "This just handles connectivity and aggregation (read).  Functional configuration (write) will be sized below in the appropriate section. \nSources = Count based on application input tab using feature",
  "f": 17,
  "g": 4,
  "auto": true,
  "link": null
 },
 {
  "row": 19,
  "group": "Foundation",
  "label": "Multi-Host Connectors",
  "guidance": "This handles the first connector of each multi-host type. The assumption is that data and additional hosts will be managed via the client. This is limited to SailPoint configuring up to 5 servers per connector type. If additional time is required, utilize 1.14",
  "f": 40,
  "g": 40,
  "auto": true,
  "link": null
 },
 {
  "row": 20,
  "group": "Foundation",
  "label": "Multi-Host Additional Connectors",
  "guidance": "Current SaaS limitation of 250 servers per multi-host source. this accounts for remaining source",
  "f": 4,
  "g": 4,
  "auto": true,
  "link": null
 },
 {
  "row": 21,
  "group": "Foundation",
  "label": "Multi-Host Data Entry Support",
  "guidance": "Enter ad-hoc hours for managing data entry. Recommendation is to push this effort on the customer, but if they want SailPoint, then do 1 hour per host.",
  "f": 1,
  "g": 1,
  "auto": false,
  "link": null
 },
 {
  "row": 22,
  "group": "Foundation",
  "label": "Custom/Extensible Connector (Webservices and JDBC Options are preferred over custom connectors) (Includes Services Built connectors)",
  "guidance": "Just creation of connector - additional configuration for connectivity/functional features still needs to be factored in above\nSources = Count based on application input tab using feature",
  "f": 36,
  "g": 36,
  "auto": true,
  "link": null
 },
 {
  "row": 23,
  "group": "Advanced Provisioning Integration",
  "label": "Advanced Provisioning Integration",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 24,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of generic connectors for automated provisioning for Password Management e.g., JDBC, WebServices",
  "guidance": "This includes the hours required to handle automated provisioning for all in scope complexity level 2 connectors which require additional hours to handle provisioning. This accounts for cert only based sources\nThis configuration is in the support of the change password operation\nSources = Count based on application input tab using feature",
  "f": 8,
  "g": 2,
  "auto": true,
  "link": null
 },
 {
  "row": 25,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of generic connectors for automated provisioning for Certifications Only e.g., JDBC, WebServices",
  "guidance": "This includes the hours required to handle automated provisioning for all in scope complexity level 2 connectors which require additional hours to handle provisioning. This accounts for cert only based sources\nThis configuration is in the support of the remove entitlement operation\nSources = Count based on application input tab using feature",
  "f": 20,
  "g": 10,
  "auto": true,
  "link": null
 },
 {
  "row": 26,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of generic connectors for automated provisioning for Access Request/LCM e.g., JDBC, WebServices",
  "guidance": "This includes the hours required to handle automated provisioning for all in scope complexity level 2 connectors which require additional hours to handle provisioning. This accounts for sources which are scoped for Access Request or LCM. \nNOTE: since AR/LCM contains remove, sources included here would not be in the certs only section\nSources = Count based on application input tab using feature",
  "f": 40,
  "g": 16,
  "auto": true,
  "link": null
 },
 {
  "row": 27,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of generic connectors of previously configured applications for provisioning for Password Management e.g., JDBC, WebServices",
  "guidance": "This includes the hours required to handle automated provisioning for all in scope complexity level 2 connectors which require additional hours to handle provisioning. This accounts for cert only based sources\nThis configuration is in the support of the change password operation\nSources = Count based on application input tab using feature",
  "f": 8,
  "g": 2,
  "auto": true,
  "link": null
 },
 {
  "row": 28,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of generic connectors of previously configured applications for automated provisioning for Certifications Only e.g., JDBC, WebServices",
  "guidance": "This includes the hours required to handle automated provisioning for all in scope complexity level 2 connectors which require additional hours to handle provisioning. This accounts for cert only based sources\nThis configuration is in the support of the remove entitlement operation\nSources = Count based on application input tab using feature",
  "f": 20,
  "g": 10,
  "auto": true,
  "link": null
 },
 {
  "row": 29,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of generic connectors of previously configured applications for automated provisioning for Access Request/LCM e.g., JDBC, WebServices",
  "guidance": "This includes the hours required to handle automated provisioning for all in scope complexity level 2 connectors which require additional hours to handle provisioning. This accounts for sources which are scoped for Access Request or LCM. \nNOTE: since AR/LCM contains remove, sources included here would not be in the certs only section\nSources = Count based on application input tab using feature",
  "f": 40,
  "g": 16,
  "auto": true,
  "link": null
 },
 {
  "row": 30,
  "group": "Advanced Provisioning Integration",
  "label": "Custom Connector - Password Management",
  "guidance": "This includes the hours required to handle automated provisioning for all in scope custom connectors. This accounts for cert only based sources\nThis configuration is in the support of the change password operation\nSources = Count based on application input tab using feature",
  "f": 40,
  "g": 40,
  "auto": true,
  "link": null
 },
 {
  "row": 31,
  "group": "Advanced Provisioning Integration",
  "label": "Custom Connector - Certifications",
  "guidance": "This includes the hours required to handle automated provisioning for all in scope custom connectors. This accounts for cert only based sources\nThis configuration is in the support of the remove entitlement operation\nSources = Count based on application input tab using feature",
  "f": 40,
  "g": 40,
  "auto": true,
  "link": null
 },
 {
  "row": 32,
  "group": "Advanced Provisioning Integration",
  "label": "Custom Connector - Full Provisioning",
  "guidance": "This includes the hours required to handle automated provisioning for all in scope custom connectors. This accounts for sources which are scoped for Access Request or LCM. \nNOTE: since AR/LCM contains remove, sources included here would not be in the certs only section\nSources = Count based on application input tab using feature",
  "f": 110,
  "g": 110,
  "auto": true,
  "link": null
 },
 {
  "row": 33,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of any connector to use a ticketing based provisioning integration (CERTS ONLY)",
  "guidance": "This includes the hours required to work with an integration for each source\nSources = Count based on application input tab using feature",
  "f": 1,
  "g": 1,
  "auto": true,
  "link": null
 },
 {
  "row": 34,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of any connector to use a ticketing based provisioning integration (Provisioning)",
  "guidance": "This includes the hours required to work with an integration for each source\nSources = Count based on application input tab using feature",
  "f": 2,
  "g": 2,
  "auto": true,
  "link": null
 },
 {
  "row": 35,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of an OOTB Service Desk integration ServiceNow, Jira, Zendesk, BMC Helix ITSM, BMC Helix Remedyforce",
  "guidance": "This includes basic configuration of the integration. Hours per source are included separately\n\nNOTE: Be sure to include corresponding governance connector to the system in Step 1 App Input at least as a read only source Ex. ServiceNow Users and Accounts",
  "f": 37,
  "g": 37,
  "auto": false,
  "link": "https://documentation.sailpoint.com/connectors/identitynow/landingpages/help/landingpages/identitynow_connectivity_landing.html"
 },
 {
  "row": 36,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of an Services Pre-Built Service Desk integration Cherwell/FreshService",
  "guidance": "This includes basic configuration of the integration which uses a PS pre-built integration. Hours per source are included separately",
  "f": 72,
  "g": 72,
  "auto": false,
  "link": null
 },
 {
  "row": 37,
  "group": "Advanced Provisioning Integration",
  "label": "Configuration of an Custom Service Desk integration To be in SOW",
  "guidance": "This includes basic configuration of the integration which will be built by PS. Hours per source are included separately. This involves the hours and back and forth to determine proper APIs.\nNote: with the new \"Generic Service Desk\" option, this might greatly reduce the work.",
  "f": 140,
  "g": 72,
  "auto": false,
  "link": null
 },
 {
  "row": 38,
  "group": "Password Management",
  "label": "Password Management",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 39,
  "group": "Password Management",
  "label": "Base Password Module",
  "guidance": "Includes configuration of password reset methods, password policy, email template configuration, sync group\nNOTE: This is auto calculated based on App Input. If this module has already been configured and this is a Phase 2 estimate, feel free to override and set to 0.",
  "f": 12,
  "g": 12,
  "auto": true,
  "link": null
 },
 {
  "row": 40,
  "group": "Password Management",
  "label": "Low Complexity Password Sources",
  "guidance": "Includes efforts for configuring password policy. Low complexity assumes no complex password requirements",
  "f": 1,
  "g": 1,
  "auto": true,
  "link": null
 },
 {
  "row": 41,
  "group": "Password Management",
  "label": "Medium Complexity Password Provisioning Sources",
  "guidance": "Includes efforts for configuring password policy. Medium complexity assumes separate password policies",
  "f": 2,
  "g": 1,
  "auto": true,
  "link": null
 },
 {
  "row": 42,
  "group": "Password Management",
  "label": "High Complexity Password Provisioning Sources",
  "guidance": "",
  "f": 3,
  "g": 2,
  "auto": true,
  "link": null
 },
 {
  "row": 43,
  "group": "Password Management",
  "label": "Multi-Host Password Provisioning Sources",
  "guidance": "",
  "f": 3,
  "g": 2,
  "auto": true,
  "link": null
 },
 {
  "row": 44,
  "group": "Password Management",
  "label": "Password Synchronization",
  "guidance": "Does the customer want to sync passwords from one system to another\nQuantity should be number of sources involved in sync",
  "f": 1,
  "g": 1,
  "auto": false,
  "link": null
 },
 {
  "row": 45,
  "group": "Password Management",
  "label": "Password Interceptor Configuration",
  "guidance": "Set to 1 if the client wants to have end users reset their password directly through another interface and have it sent to IDN for password sync. Only needed for password sync.\nIncludes Sandbox and Production",
  "f": 12,
  "g": 12,
  "auto": false,
  "link": "https://community.sailpoint.com/t5/Connectors/How-do-I-configure-a-source-to-support-the-Password-Interceptor/ta-p/76693"
 },
 {
  "row": 46,
  "group": "Password Management",
  "label": "DPR Configuration",
  "guidance": "Set to 1 if the client wants to have end users reset their password using CTRL+ALT+DEL on their laptops.\nIncludes Sandbox and Production",
  "f": 12,
  "g": 12,
  "auto": false,
  "link": "https://community.sailpoint.com/t5/Connectors/How-do-I-configure-and-install-the-SailPoint-Desktop-Password/ta-p/78685"
 },
 {
  "row": 47,
  "group": "Access Certifications",
  "label": "Access Certifications",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 48,
  "group": "Access Certifications",
  "label": "Base Certification Module",
  "guidance": "Campaign workshop to review Reporting, Entitlement Overview, and Search\nNOTE: This is auto calculated based on App Input. If this module has already been configured and this is a Phase 2 estimate, feel free to override and set to 0.",
  "f": 14,
  "g": 14,
  "auto": true,
  "link": null
 },
 {
  "row": 49,
  "group": "Access Certifications",
  "label": "Manager, Source Owner, or Search Certification Configuration",
  "guidance": "Qty of 1 includes campaign filters done in UI for 2 campaigns of their choice",
  "f": 18,
  "g": 18,
  "auto": false,
  "link": null
 },
 {
  "row": 50,
  "group": "Access Certifications",
  "label": "Data visibility and uncorrelated accounts session",
  "guidance": "Meant to run first aggregation, show uncorrelated accounts guide customer and show results in Search",
  "f": 4,
  "g": 4,
  "auto": false,
  "link": null
 },
 {
  "row": 51,
  "group": "Provisioning",
  "label": "Provisioning",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 52,
  "group": "Provisioning",
  "label": "Base LCM Module",
  "guidance": "This includes basic requirements gathering and solutioning for each source included in LCM\nNOTE: This is auto calculated based on App Input. If this module has already been configured and this is a Phase 2 estimate, feel free to override and set to 0.",
  "f": 8,
  "g": 8,
  "auto": true,
  "link": null
 },
 {
  "row": 53,
  "group": "Provisioning",
  "label": "Lifecycle Events",
  "guidance": "Specify the number of lifecycle business processes requested. Please Note: Quantity should be set to the number of processes to include in the project. If there are multiple identity types with different auth sources, those should count separately\nSimple JML for one Identity Type (joiner and leaver): 2\nFull JML for one Identity Type (joiner, leaver, sunset, loa, rehire): 5\nFull JML for multiple types (Employee Joiner/Leaver/Sunset/LOA/Rehire + Contractor Joiner/Leaver + Emp to Contractor/Contractor to Emp): 9",
  "f": 6,
  "g": 6,
  "auto": false,
  "link": null
 },
 {
  "row": 54,
  "group": "Provisioning",
  "label": "Identity Attribute Mappings for Provisioning Logic - LCS, Manager, etc.",
  "guidance": "Default to 1 for most of the cases. Qty of 1 includes:\n- up to 16 Transforms\n- up to 2 Complex Rules\nCommon additional multiplier use cases\n- Employee Type Conversions: +.5\n- Personas/multiple authoritative sources: +1",
  "f": 88,
  "g": 88,
  "auto": false,
  "link": null
 },
 {
  "row": 55,
  "group": "Provisioning",
  "label": "Low Complexity LCM Provisioning Sources",
  "guidance": "Includes efforts to enable full LCM for JML activities. Low complexity assumes no rules will be built for these sources and a simple create profile. \nNOTE: Required for Access Request and/or LCM sources\nSources = Count based on application input tab using feature",
  "f": 10,
  "g": 4,
  "auto": true,
  "link": null
 },
 {
  "row": 56,
  "group": "Provisioning",
  "label": "Medium Complexity LCM Provisioning Sources",
  "guidance": "Includes efforts to enable full LCM for JML activities. Medium complexity assumes either a before provisioning rule or a complex create profile with a rule. \nNOTE: Required for Access Request and/or LCM sources\nSources = Count based on application input tab using feature",
  "f": 16,
  "g": 6,
  "auto": true,
  "link": null
 },
 {
  "row": 57,
  "group": "Provisioning",
  "label": "High Complexity LCM Provisioning Sources",
  "guidance": "Includes efforts to enable full LCM for JML activities. High complexity assumes a before provisioning rule AND a complex create profile with one or more rules. \nNOTE: Required for Access Request and/or LCM sources\nSources = Count based on application input tab using feature",
  "f": 24,
  "g": 8,
  "auto": true,
  "link": null
 },
 {
  "row": 58,
  "group": "Provisioning",
  "label": "Multi-Host LCM Provisioning Sources",
  "guidance": "Includes efforts to enable full LCM for JML activities. Multi-host only counts efforts for each LINE in the app input and ignores the count. \nNOTE: Required for Access Request and/or LCM sources\nSources = Count based on application input tab using feature",
  "f": 24,
  "g": 24,
  "auto": true,
  "link": null
 },
 {
  "row": 59,
  "group": "Provisioning",
  "label": "Birthright Roles - Assignment Criteria Configuration, associated access profiles, and Testing",
  "guidance": "Recommendation to make Qty 4 (Teach how to Fish)\nEx. All users in London location and in Finance job role get specific access in a source",
  "f": 4,
  "g": 4,
  "auto": false,
  "link": null
 },
 {
  "row": 60,
  "group": "Access Request",
  "label": "Access Request",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 61,
  "group": "Access Request",
  "label": "General Access Request Configuration",
  "guidance": "Access Request Segmentation up to 5 segments, Auto Approvals, Email Templates, etc. Recommendation to make Qty 1\nNOTE: This is auto calculated based on App Input. If this module has already been configured and this is a Phase 2 estimate, feel free to override and set to 0.",
  "f": 14,
  "g": 14,
  "auto": true,
  "link": null
 },
 {
  "row": 62,
  "group": "Access Request",
  "label": "Requestable Items - Access Request App Launchers and Roles (for example 2 Roles and 3 Apps)",
  "guidance": "Create Access Profile and tie workflow to app / roles\nRecommendation to make Qty 5 (Teach how to Fish)",
  "f": 2,
  "g": 2,
  "auto": false,
  "link": null
 },
 {
  "row": 63,
  "group": "Access Request",
  "label": "Access Request workshop",
  "guidance": "Assumption = 1,  2 hr workshop",
  "f": 2,
  "g": 2,
  "auto": false,
  "link": null
 },
 {
  "row": 64,
  "group": "Separation of Duties",
  "label": "SOD",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 65,
  "group": "Separation of Duties",
  "label": "Base SOD Module Configuration",
  "guidance": "This includes basic requirements gathering and solutioning if SOD is included in the SOW. \nNOTE: This is auto calculated based on App Input. If this module has already been configured and this is a Phase 2 estimate, feel free to override and set to 0.",
  "f": 3,
  "g": 3,
  "auto": true,
  "link": null
 },
 {
  "row": 66,
  "group": "Separation of Duties",
  "label": "Detective Policy Creation using Search",
  "guidance": "Creation of a policy\nQuantity should be based on the number of different kinds of policies to be listed in SOW",
  "f": 8,
  "g": 8,
  "auto": false,
  "link": null
 },
 {
  "row": 67,
  "group": "Separation of Duties",
  "label": "Preventive SOD Warning for Access Request",
  "guidance": "Creation of a policy and set-up in access request\nQuantity should be based on the number of different kinds of policies to be listed in SOW",
  "f": 8,
  "g": 8,
  "auto": false,
  "link": null
 },
 {
  "row": 68,
  "group": "Advanced Modules",
  "label": "Advanced Modules",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 69,
  "group": "Advanced Modules",
  "label": "ServiceNow Catalog Integration (Productized)",
  "guidance": "ServiceNow Catalog integration guidance and configuration on IdentityNow side.\nThis involves hours to assist in implementing the SailPoint productized ServiceNow Catalog application from the SNOW app store to allow for Access Request through the SNOW dashboard.",
  "f": 24,
  "g": 24,
  "auto": false,
  "link": "https://community.sailpoint.com/t5/IdentityNow-for-ServiceNow/Draft-ServiceNow-Service-Catalog-API-Integration-for-IdentityNow/gpm-p/78835#M2"
 },
 {
  "row": 70,
  "group": "Advanced Modules",
  "label": "Microsoft Teams Integration (Productized)",
  "guidance": "Microsoft Team Integration for Access Request/Approvals",
  "f": 5,
  "g": 5,
  "auto": false,
  "link": "https://documentation.sailpoint.com/connectors/teams_app/help/app_teams/intro.html"
 },
 {
  "row": 71,
  "group": "Advanced Modules",
  "label": "Slack Integration (Productized)",
  "guidance": "Slack Integration for Access Request/Approvals",
  "f": 5,
  "g": 5,
  "auto": false,
  "link": "https://documentation.sailpoint.com/connectors/slack_app/help/app_slack/intro.html"
 },
 {
  "row": 72,
  "group": "Advanced Modules",
  "label": "Splunk Integration - Guidance (Productized)",
  "guidance": "Configure Splunk App to extract data from IdentityNow",
  "f": 12,
  "g": 12,
  "auto": false,
  "link": "https://community.sailpoint.com/t5/IdentityNow/SailPoint-IdentityNow-AuditEvent-Add-on-for-Splunk-Installation/ta-p/77123"
 },
 {
  "row": 73,
  "group": "Advanced Modules",
  "label": "Credential Provider Integration (Productized)",
  "guidance": "Configuration of one of the Credential Providers. OOTB ones found at the link provided",
  "f": 20,
  "g": 20,
  "auto": false,
  "link": "https://documentation.sailpoint.com/connectors/isc/landingpages/help/landingpages/isc_landing.html"
 },
 {
  "row": 74,
  "group": "Advanced Modules",
  "label": "Role / Access Profile Importer Solution. Used for Certs, Access Request, and Provisioning",
  "guidance": "Loading mass roles & access profiles (roles & access profiles >20) through script solution.  Creates roles and associated access profiles if a customer has a pre-existing role model they want to import.",
  "f": 20,
  "g": 20,
  "auto": false,
  "link": null
 },
 {
  "row": 75,
  "group": "Advanced Modules",
  "label": "Configuration of pre-existing Professional Services tool",
  "guidance": "Set quantity to the number of tools desired outside others called out in estimator (Role Importer)",
  "f": 20,
  "g": 20,
  "auto": false,
  "link": "https://sailpoint.atlassian.net/wiki/spaces/TS/pages/518197600/IdentityNow+Scripted+Tools"
 },
 {
  "row": 76,
  "group": "Advanced Modules",
  "label": "Update pre-existing Professional Services tool",
  "guidance": "This is an Ad Hoc set of hours to edit a pre-existing tool. Get estimate from the SaaS Acceleration team",
  "f": 1,
  "g": 1,
  "auto": false,
  "link": null
 },
 {
  "row": 77,
  "group": "Advanced Modules",
  "label": "Extensibility",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 78,
  "group": "Advanced Modules",
  "label": "Low Complexity Advanced Use Cases / Workflow",
  "guidance": "Include specific use cases that may require workflows\nQuantity would be 1 per use case.\nExample Use Cases: \n- LCM complex notifications\n- LCM ticket creation in ITSM product NOT related to connected apps (like giving someone a desk phone): set 1 per process i.e. joiner and leaver tickets would be 2.\n- Leaver: Remove all access\n- Mover Certification\n- LOA set \"Work Reassignments\"",
  "f": 40,
  "g": 40,
  "auto": false,
  "link": null
 },
 {
  "row": 79,
  "group": "Advanced Modules",
  "label": "Medium Complexity Advanced Use Cases / Workflow",
  "guidance": "Include specific use cases that may require workflows and forms\nQuantity would be 1 per use case.\nExample Use Cases: \n- LMS Integration for pre-validating access requests (include LMS data in Step 1 App Input)",
  "f": 80,
  "g": 80,
  "auto": false,
  "link": null
 },
 {
  "row": 80,
  "group": "Advanced Modules",
  "label": "High Complexity Advanced Use Cases / Workflow",
  "guidance": "Include specific use cases that may require multiple forms and Workflows\nQuantity would be 1 per use case.\nExample Use Cases: \n- SAP GRC integration",
  "f": 120,
  "g": 120,
  "auto": false,
  "link": null
 },
 {
  "row": 81,
  "group": "Advanced Modules",
  "label": "ETS (Event Trigger Service) Integration",
  "guidance": "ETS (Event Trigger Service) Integration\nThis item is for more defined requirements scoping. Generally not phase 1 as client is unaware of these requirements. Common with migrations.\nQuantity would be 1 per use case.\nExample Use Cases: \n- Dynamic Approvals\n- Pre Approval Validations (GRC integration, license availability check, LMS integration)",
  "f": 9,
  "g": 9,
  "auto": false,
  "link": null
 },
 {
  "row": 82,
  "group": "Advanced Modules",
  "label": "API Guidance (APIs Productized)",
  "guidance": "Guiding client to use our APIs to plug into external solutions they create. Quantity would be 1 per use case.\nExample Use Cases: \n- Integrating with SIEM/BI applications\n- Integrating with a 3rd party user management for contractor onboarding",
  "f": 12,
  "g": 12,
  "auto": false,
  "link": null
 },
 {
  "row": 83,
  "group": "Advanced Modules",
  "label": "External Coding Examples - Reports/Data Sharing",
  "guidance": "Providing external code as an example to fulfill a requirement IdentityNow does not meet OOTB. This is intended to be an example of how to utilize IDN APIs, not random custom coding. This should only be considered an example for them to then modify as needed to become production ready.\nExample Use Cases: \n- Custom reports (set quantity to number of reports)\n- Sending data to 3rd party SIEM/BI tools for archive/logging",
  "f": 80,
  "g": 80,
  "auto": false,
  "link": null
 },
 {
  "row": 84,
  "group": "Advanced Modules",
  "label": "Service Account Management",
  "guidance": "Working with the customer to build a Service Account Management strategy. Default is 0 if not managing. If the customer wants to manage Service Accounts use the following values\n- 1: Certification Only\n- 2: Certification + Access Request\n\nNOTE: No additional sources are needed in the App Input tab for Service Account ... this section covers the hours",
  "f": 12,
  "g": 12,
  "auto": false,
  "link": null
 },
 {
  "row": 85,
  "group": "Advanced Modules",
  "label": "Privileged Account Management",
  "guidance": "Default is 0 if not managing. If the customer wants to manage Privileged Accounts, use the following PER SOURCE (2 sources has both features and another is just certs will be 5) \n- +1 per source that is Certification Only\n- +2 per source that is Certification + Access Request\n\nNOTE: No additional sources are needed in the App Input tab for Privileged Accounts ... this sections covers the hours",
  "f": 6,
  "g": 6,
  "auto": false,
  "link": null
 },
 {
  "row": 86,
  "group": "Deployments",
  "label": "Deployments",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 87,
  "group": "Deployments",
  "label": "Soft Go Live Support",
  "guidance": "Qty 1 (Default) assumes 3 days of Soft Go Live Support\nThis should entail putting all project sources in a READ ONLY mode in production to confirm connectivity and basic configuration. This is meant to be separate from go live procedures (i.e. several weeks before)",
  "f": 24,
  "g": 24,
  "auto": false,
  "link": null
 },
 {
  "row": 88,
  "group": "Deployments",
  "label": "Number of planned Go Live Releases",
  "guidance": "Qty 1 (Default) \nIncludes building a GoLive checklist and assisting in the migration to production environment with smoke testing/going through the go live checklist. Adjust Qty based on Complexity. Recommendation to start with 1",
  "f": 16,
  "g": 16,
  "auto": false,
  "link": null
 },
 {
  "row": 89,
  "group": "Deployments",
  "label": "Post Go Live Support / Hyper Care",
  "guidance": "Qty 1 assumes 5 days of Post Go Live Support / Hyper Care\nThis is hours Post go live to support the client in production. Hours for migration are included in UAT above",
  "f": 40,
  "g": 40,
  "auto": false,
  "link": null
 },
 {
  "row": 90,
  "group": "Other",
  "label": "Other",
  "guidance": "",
  "f": 0,
  "g": 0,
  "auto": false,
  "header": true
 },
 {
  "row": 91,
  "group": "Other",
  "label": "Partner or Additional Support / Ad Hoc Hours",
  "guidance": "Expert Services or additional guidance\nRecommendation to make Qty the number of hours you want\n\nUse this in case a particular SOW item is not found above",
  "f": 1,
  "g": 1,
  "auto": false,
  "link": null
 },
 {
  "row": 92,
  "group": "Other",
  "label": "Admin Training",
  "guidance": "Additional session to walk through product with team separate from configuration sessions.  Default is 0.  Qty should be Per session",
  "f": 4,
  "g": 4,
  "auto": false,
  "link": null
 },
 {
  "row": 93,
  "group": "Other",
  "label": "Documentation Additions",
  "guidance": "Open ended, add as needed if docs beyond the config guide/go live plan are needed, i.e Testing guidance, runbook, etc. Edit for your estimate of total hours on each doc.\n\nNote: Basic Requirements/Solution Document, Go Live Checklist, and As-Built Guide should not be considered here.",
  "f": 1,
  "g": 1,
  "auto": false,
  "link": null
 },
 {
  "row": 94,
  "group": "Other",
  "label": "Will the SailPoint Project Manager need to accommodate for a missing Customer provided Project Manager?",
  "guidance": "Default is 0 and assumes a client EM/PM is involved. Qty 1 means that a customer is NOT providing a PM.  \nThis will increase the # of hrs for SailPoint PM required per week. This will not change total technical hours.",
  "f": 0,
  "g": 0,
  "auto": false,
  "link": null
 },
 {
  "row": 95,
  "group": "Other",
  "label": "Is this a FedRAMP tenant",
  "guidance": "Default is 0. Qty 1 means that this is FedRAMP and will require additional time to support FedRAMP issues.",
  "f": 40,
  "g": 40,
  "auto": false,
  "link": null
 },
 {
  "row": 96,
  "group": "Other",
  "label": "Delivery Assurance - Identity Security Program Reviews",
  "guidance": "Qty 1 assumes customer wants PS Advisors to build an Identity program. This item includes deliverables in the SOW. Default 0 for customers that do not get the Identity Security Program review",
  "f": 50,
  "g": 50,
  "auto": false,
  "link": null
 },
 {
  "row": 98,
  "group": "Contingency, Management",
  "label": "Contingency and Complexity",
  "guidance": "Excludes Partner Support. Adjust contingency as needed. Per Neal, expectation is minimum 20% contingency, reductions below this require director level approval",
  "f": 0,
  "g": 0,
  "auto": false,
  "link": null
 }
];
