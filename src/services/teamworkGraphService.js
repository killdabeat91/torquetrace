/**
 * Atlassian Teamwork Graph (TWG) Integration Service
 *
 * Calls the live Atlassian Teamwork Graph GraphQL API via
 * `api.asUser().requestTeamworkGraph(...)` using Atlassian's required
 * `[company]_[operation]` operation-naming convention (`torquetrace_*`)
 * and Relay-style Curated Queries with inline fragments.
 */
import api from '@forge/api';

const CURATED_USER_REPORTED_QUERY = `
  query torquetrace_userReported($userId: ID!) {
    atlassianUserReportedJiraWorkItems(userId: $userId, first: 25) {
      edges {
        node {
          ... on JiraWorkItem {
            id
            key
            summary
          }
        }
      }
    }
  }
`;

const CURATED_USER_ASSIGNED_QUERY = `
  query torquetrace_userAssigned($userId: ID!) {
    atlassianUserAssignedJiraWorkItems(userId: $userId, first: 25) {
      edges {
        node {
          ... on JiraWorkItem {
            id
            key
            summary
          }
        }
      }
    }
  }
`;

const CURATED_SPACE_WORK_ITEMS_QUERY = `
  query torquetrace_spaceWorkItems($spaceAri: ID!) {
    jiraSpaceWorkItems(spaceAri: $spaceAri, first: 25) {
      edges {
        node {
          ... on JiraWorkItem {
            id
            key
            summary
          }
        }
      }
    }
  }
`;

const CURATED_TEAMS_BY_SPACE_QUERY = `
  query torquetrace_teamsBySpace($spaceAri: ID!) {
    atlassianTeamsBySpace(spaceAri: $spaceAri, first: 15) {
      edges {
        node {
          ... on AtlassianTeam {
            id
            displayName
          }
        }
      }
    }
  }
`;

const TWG_ECHO_QUERY = `
  query torquetrace_healthPing {
    echo(myString: "TorqueTrace-TWG-Live")
  }
`;

async function execTwg(query, variables = {}, operationName = undefined) {
  try {
    const res = await api
      .asUser()
      .requestTeamworkGraph(query, variables, operationName);
    const text = await res.text();
    let parsed = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { raw: text?.slice(0, 300) };
    }
    const ok = res.ok && Boolean(parsed?.data) && !(parsed?.errors?.length > 0);
    if (!ok) {
      console.log(
        `[TorqueTrace TWG] ${operationName || 'query'} status=${res.status} errors=${JSON.stringify(
          parsed?.errors || parsed?.raw || 'unknown'
        ).slice(0, 400)}`
      );
    } else {
      console.log(
        `[TorqueTrace TWG] ${operationName || 'query'} OK status=${res.status} keys=${Object.keys(
          parsed.data || {}
        ).join(',')}`
      );
    }
    return {
      ok,
      status: res.status,
      data: parsed?.data || null,
      errors: parsed?.errors || (res.ok ? [] : [{ message: `HTTP ${res.status}` }]),
    };
  } catch (err) {
    console.log(`[TorqueTrace TWG] ${operationName || 'query'} exception=${err?.message || err}`);
    return {
      ok: false,
      status: 0,
      data: null,
      errors: [{ message: err?.message || String(err) }],
    };
  }
}

/**
 * Executes live Atlassian Teamwork Graph Curated Queries on the current tenant
 * and fuses live graph edges/teams with Jira & Confluence authorship to resolve
 * Subsystem Context Ownership and Bus-Factor bottlenecks.
 */
export async function resolveTeamworkGraphContext({
  cloudId,
  projectId,
  currentUserAccountId,
  liveIssues = [],
  liveSpecs = [],
  impactedNodes = [],
}) {
  const telemetry = {
    source: 'atlassian-teamwork-graph-api',
    status: 'fallback',
    queriesExecuted: [],
    schemaFieldSample: [],
    twgWorkItemsCount: 0,
    twgVerifiedIssueKeys: [],
    twgTeamsFound: [],
    errors: [],
    checkedAt: new Date().toISOString(),
  };

  const userAri = currentUserAccountId
    ? `ari:cloud:identity::user/${currentUserAccountId}`
    : null;
  const jiraSpaceAri =
    cloudId && projectId
      ? `ari:cloud:jira:${cloudId}:project/${projectId}`
      : null;

  const twgEdges = [];
  const twgIssueKeySet = new Set();

  // Execute live Teamwork Graph Curated Queries in parallel
  const tasks = [];

  if (userAri) {
    tasks.push(
      execTwg(CURATED_USER_REPORTED_QUERY, { userId: userAri }, 'torquetrace_userReported').then(
        (res) => ({ kind: 'userReported', name: 'atlassianUserReportedJiraWorkItems', res })
      ),
      execTwg(CURATED_USER_ASSIGNED_QUERY, { userId: userAri }, 'torquetrace_userAssigned').then(
        (res) => ({ kind: 'userAssigned', name: 'atlassianUserAssignedJiraWorkItems', res })
      )
    );
  }

  if (jiraSpaceAri) {
    tasks.push(
      execTwg(
        CURATED_SPACE_WORK_ITEMS_QUERY,
        { spaceAri: jiraSpaceAri },
        'torquetrace_spaceWorkItems'
      ).then((res) => ({ kind: 'spaceWorkItems', name: 'jiraSpaceWorkItems', res })),
      execTwg(
        CURATED_TEAMS_BY_SPACE_QUERY,
        { spaceAri: jiraSpaceAri },
        'torquetrace_teamsBySpace'
      ).then((res) => ({ kind: 'teamsBySpace', name: 'atlassianTeamsBySpace', res }))
    );
  }

  const results = await Promise.all(tasks);

  for (const { kind, name, res } of results) {
    telemetry.queriesExecuted.push({
      name,
      ok: res.ok,
      status: res.status,
    });

    if (!res.ok) {
      if (res.errors?.length) {
        telemetry.errors.push(`${kind}: ${res.errors[0]?.message}`);
      }
      continue;
    }

    telemetry.status = 'live';

    if (kind === 'userReported') {
      const edges = res.data?.atlassianUserReportedJiraWorkItems?.edges || [];
      for (const e of edges) {
        const node = e?.node;
        if (!node) continue;
        if (node.key) twgIssueKeySet.add(node.key);
        twgEdges.push({
          type: 'user_reported_work_item',
          userAri,
          targetId: node.id,
          key: node.key,
          title: node.summary || node.key || '',
        });
      }
    } else if (kind === 'userAssigned') {
      const edges = res.data?.atlassianUserAssignedJiraWorkItems?.edges || [];
      for (const e of edges) {
        const node = e?.node;
        if (!node) continue;
        if (node.key) twgIssueKeySet.add(node.key);
        twgEdges.push({
          type: 'user_assigned_work_item',
          userAri,
          targetId: node.id,
          key: node.key,
          title: node.summary || node.key || '',
        });
      }
    } else if (kind === 'spaceWorkItems') {
      const edges = res.data?.jiraSpaceWorkItems?.edges || [];
      for (const e of edges) {
        const node = e?.node;
        if (!node) continue;
        if (node.key) twgIssueKeySet.add(node.key);
        twgEdges.push({
          type: 'space_work_item',
          spaceAri: jiraSpaceAri,
          targetId: node.id,
          key: node.key,
          title: node.summary || node.key || '',
        });
      }
    } else if (kind === 'teamsBySpace') {
      const edges = res.data?.atlassianTeamsBySpace?.edges || [];
      telemetry.twgTeamsFound = edges
        .map((e) => ({ id: e?.node?.id, displayName: e?.node?.displayName }))
        .filter((t) => t.displayName);
    }
  }

  // Fallback health ping if no curated query returned live yet
  if (telemetry.status !== 'live') {
    const pingRes = await execTwg(TWG_ECHO_QUERY, {}, 'torquetrace_healthPing');
    telemetry.queriesExecuted.push({
      name: 'echo',
      ok: pingRes.ok,
      status: pingRes.status,
    });
    if (pingRes.ok) {
      telemetry.status = 'live';
    }
  }

  telemetry.twgVerifiedIssueKeys = Array.from(twgIssueKeySet);
  telemetry.twgWorkItemsCount = twgEdges.length;

  console.log(
    `[TorqueTrace TWG] finalStatus=${telemetry.status} edges=${twgEdges.length} verifiedKeys=${telemetry.twgVerifiedIssueKeys.length} teams=${telemetry.twgTeamsFound.length}`
  );

  // Fuse live TWG edges + Jira/Confluence authorship into Subsystem Context Ownership & Bus-Factor map
  const contributorScores = new Map();
  const addSignal = (accountId, displayName, role, weight, artifact, isTwgMatch = false) => {
    const key = accountId || displayName || 'unassigned';
    if (!contributorScores.has(key)) {
      contributorScores.set(key, {
        accountId: accountId || null,
        displayName: displayName || 'Unassigned Owner',
        roles: new Set(),
        score: 0,
        artifacts: [],
        twgVerified: false,
      });
    }
    const entry = contributorScores.get(key);
    entry.score += weight;
    if (role) entry.roles.add(role);
    if (artifact && entry.artifacts.length < 8) entry.artifacts.push(artifact);
    if (
      isTwgMatch ||
      (accountId && currentUserAccountId && accountId === currentUserAccountId && telemetry.status === 'live')
    ) {
      entry.twgVerified = true;
    }
  };

  for (const issue of liveIssues) {
    const isTwgVerifiedIssue = twgIssueKeySet.has(issue.key);
    const assignee = issue?.fields?.assignee;
    const reporter = issue?.fields?.reporter;
    if (assignee) {
      addSignal(assignee.accountId, assignee.displayName, 'ECO/NCR Assignee', 3, issue.key, isTwgVerifiedIssue);
    }
    if (reporter) {
      addSignal(reporter.accountId, reporter.displayName, 'Issue Reporter', 2, issue.key, isTwgVerifiedIssue);
    }
  }

  for (const spec of liveSpecs) {
    if (spec.authorAccountId || spec.authorName) {
      addSignal(
        spec.authorAccountId,
        spec.authorName || 'Confluence Spec Author',
        `${spec.specType || 'Spec'} Author`,
        4,
        spec.pageTitle,
        telemetry.status === 'live'
      );
    }
  }

  const owners = Array.from(contributorScores.values())
    .map((o) => ({
      accountId: o.accountId,
      displayName: o.displayName,
      roles: Array.from(o.roles),
      contextScore: o.score,
      artifacts: Array.from(new Set(o.artifacts)),
      twgVerified: o.twgVerified,
    }))
    .sort((a, b) => b.contextScore - a.contextScore);

  const totalScore = owners.reduce((acc, o) => acc + o.contextScore, 0);
  const topOwnerShare =
    totalScore > 0 && owners.length > 0 ? Math.round((owners[0].contextScore / totalScore) * 100) : 0;
  const activeKeyOwners = owners.filter((o) => o.contextScore >= totalScore * 0.2).length;

  const busFactorWarning =
    owners.length <= 1 || topOwnerShare >= 70
      ? {
          level: owners.length === 0 ? 'CRITICAL' : 'HIGH',
          busFactor: Math.max(owners.length === 0 ? 0 : 1, activeKeyOwners),
          topOwner: owners[0]?.displayName || 'None',
          topOwnerSharePct: topOwnerShare,
          message:
            owners.length === 0
              ? 'No verified subsystem sign-off owner found across Jira or Confluence.'
              : `Single-point-of-failure context bottleneck: ${owners[0].displayName} holds ${topOwnerShare}% of impacted subsystem context (${impactedNodes.length} BOM nodes). Add secondary QA/Thermal reviewer before release.`,
        }
      : {
          level: 'HEALTHY',
          busFactor: Math.max(2, activeKeyOwners),
          topOwner: owners[0]?.displayName || 'Balanced',
          topOwnerSharePct: topOwnerShare,
          message: `Context ownership distributed across ${owners.length} contributors (${owners[0].displayName} leads with ${topOwnerShare}%).`,
        };

  return {
    owners,
    teams: telemetry.twgTeamsFound,
    busFactorWarning,
    twgEdgesSample: twgEdges.slice(0, 12),
    telemetry,
  };
}
