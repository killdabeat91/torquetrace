# TorqueTrace Privacy Policy

**Last Updated:** December 7, 2026  
**Platform:** 100% Native Atlassian Forge (**Runs on Atlassian** eligible)

## 1. Data Residency & Zero External Egress
TorqueTrace runs **exclusively inside Atlassian Forge serverless infrastructure**.
- **No external servers or databases:** TorqueTrace does not operate any third-party backend servers, external storage, or analytics endpoints.
- **No external network egress:** The app manifest declares zero external fetch domains and zero external LLM APIs. All data stays strictly within your Atlassian Cloud site boundary and respects Atlassian's data residency controls.

## 2. What Data TorqueTrace Accesses
TorqueTrace uses user-scoped Atlassian API calls (`api.asUser()`) and only reads or writes data within the invoking user's permissions:
- **Jira Cloud:** Project metadata, ECO/NCR issue fields, issue links, comments, and remote links.
- **Confluence Cloud:** Accessible spaces, linked engineering specification/FMEA pages, and generated 8D Containment Dossier pages.
- **Atlassian Teamwork Graph:** Live read-only Curated Queries (`atlassianUserReportedJiraWorkItems`, `atlassianUserAssignedJiraWorkItems`, `jiraSpaceWorkItems`, `atlassianTeamsBySpace`) evaluated at runtime to identify subsystem ownership and bus-factor bottlenecks.
- **Forge Storage (`@forge/kvs`):** Stores hardware Bill of Materials (BOM) topology (part numbers, revisions, assembly edges), ticket/spec bindings, revision logs, and 8D report metadata scoped to your Atlassian installation.

## 3. Data Retention & Deletion
All BOM and audit configuration records stored in Forge Storage are isolated per Atlassian Cloud installation and are automatically deleted by Atlassian when the app is uninstalled from your site.

## 4. Security & Support
TorqueTrace is open-source under the MIT License. For privacy inquiries, security reports, or support questions, please open an issue at:
https://github.com/killdabeat91/torquetrace/issues
