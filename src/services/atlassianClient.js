/**
 * Atlassian Cloud Product REST Client (Jira v3 + Confluence v2)
 *
 * Uses api.asUser() by default so every product call strictly respects
 * the invoking user's permissions on the site.
 */
import api, { route } from '@forge/api';

async function safeJson(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

export async function getCurrentUser() {
  const res = await api.asUser().requestJira(route`/rest/api/3/myself`);
  if (!res.ok) {
    return null;
  }
  return safeJson(res);
}

export async function getJiraProject(projectKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/project/${projectKey}`);
  if (!res.ok) {
    const err = await safeJson(res);
    throw new Error(`Jira project ${projectKey} lookup failed (${res.status}): ${JSON.stringify(err)}`);
  }
  return safeJson(res);
}

export async function listJiraProjects(maxResults = 50) {
  try {
    const res = await api
      .asUser()
      .requestJira(route`/rest/api/3/project/search?maxResults=${maxResults}&orderBy=name`);
    if (!res.ok) return [];
    const data = await safeJson(res);
    return (data?.values || []).map((p) => ({
      id: p.id,
      key: p.key,
      name: p.name,
      projectTypeKey: p.projectTypeKey || 'software',
    }));
  } catch {
    return [];
  }
}

export async function getJiraIssue(issueKey) {
  const res = await api
    .asUser()
    .requestJira(
      route`/rest/api/3/issue/${issueKey}?fields=summary,status,priority,issuetype,assignee,reporter,updated,created,labels,project,issuelinks,description`
    );
  if (!res.ok) {
    const err = await safeJson(res);
    throw new Error(`Jira issue ${issueKey} lookup failed (${res.status}): ${JSON.stringify(err)}`);
  }
  return safeJson(res);
}

export async function searchProjectIssues(projectKey, maxResults = 50) {
  const jql = `project = "${projectKey}" ORDER BY updated DESC`;
  const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      jql,
      maxResults,
      fields: [
        'summary',
        'status',
        'priority',
        'issuetype',
        'assignee',
        'reporter',
        'updated',
        'created',
        'labels',
      ],
    }),
  });

  if (!res.ok) {
    // Fallback to legacy GET /rest/api/3/search if needed
    const fallback = await api
      .asUser()
      .requestJira(
        route`/rest/api/3/search?jql=${jql}&maxResults=${maxResults}&fields=summary,status,priority,issuetype,assignee,reporter,updated,created,labels`
      );
    if (!fallback.ok) {
      return [];
    }
    const fData = await safeJson(fallback);
    return fData?.issues || [];
  }

  const data = await safeJson(res);
  return data?.issues || [];
}

/**
 * Finds the best available issue type in the target Jira project
 * (so seeding works on ANY Scrum, Kanban, Business, or JSM project).
 */
export async function pickSafeIssueType(projectKey, preferredNames = ['Task', 'Story', 'Bug']) {
  const project = await getJiraProject(projectKey);
  const issueTypes = (project?.issueTypes || []).filter((t) => !t.subtask);
  for (const name of preferredNames) {
    const match = issueTypes.find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (match) return match;
  }
  return issueTypes[0] || { name: 'Task' };
}

export function textToAdf(paragraphs) {
  const list = Array.isArray(paragraphs) ? paragraphs : [String(paragraphs || '')];
  return {
    type: 'doc',
    version: 1,
    content: list.map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: String(text) }],
    })),
  };
}

export async function createJiraIssue({ projectKey, summary, descriptionLines, issueTypeId, issueTypeName, labels = [] }) {
  const issueTypeField = issueTypeId ? { id: issueTypeId } : { name: issueTypeName || 'Task' };
  const payload = {
    fields: {
      project: { key: projectKey },
      summary,
      description: textToAdf(descriptionLines),
      issuetype: issueTypeField,
      labels,
    },
  };

  const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await safeJson(res);
  if (!res.ok) {
    throw new Error(`Create Jira issue failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

export async function linkJiraIssues(inwardIssueKey, outwardIssueKey, linkTypeName = 'Relates') {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: { name: linkTypeName },
        inwardIssue: { key: inwardIssueKey },
        outwardIssue: { key: outwardIssueKey },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function addJiraComment(issueKey, lines) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      body: textToAdf(lines),
    }),
  });
  return res.ok ? safeJson(res) : null;
}

export async function addJiraRemoteLink(issueKey, { url, title, summary }) {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        object: {
          url,
          title,
          summary,
        },
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Confluence Cloud REST v2 Helpers (with graceful degradation if Confluence is unavailable).
 */
export async function listConfluenceSpaces(limit = 20) {
  try {
    const res = await api
      .asUser()
      .requestConfluence(route`/wiki/api/v2/spaces?limit=${limit}&status=current`);
    if (!res.ok) {
      return { available: false, status: res.status, spaces: [], error: await safeJson(res) };
    }
    const data = await safeJson(res);
    return { available: true, spaces: data?.results || [] };
  } catch (err) {
    return { available: false, spaces: [], error: err.message };
  }
}

export async function getConfluencePage(pageId) {
  try {
    const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}`);
    if (!res.ok) {
      return null;
    }
    return safeJson(res);
  } catch {
    return null;
  }
}

export async function createConfluencePage({ spaceId, title, storageHtml }) {
  try {
    const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        spaceId: String(spaceId),
        status: 'current',
        title,
        body: {
          representation: 'storage',
          value: storageHtml,
        },
      }),
    });
    const data = await safeJson(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: data };
    }
    return { ok: true, page: data };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function updateConfluencePage({ pageId, title, storageHtml, currentVersionNumber }) {
  try {
    const res = await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}`, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: String(pageId),
        status: 'current',
        title,
        body: {
          representation: 'storage',
          value: storageHtml,
        },
        version: {
          number: Number(currentVersionNumber || 1) + 1,
          message: 'Updated by TorqueTrace 8D Containment Engine',
        },
      }),
    });
    const data = await safeJson(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: data };
    }
    return { ok: true, page: data };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
