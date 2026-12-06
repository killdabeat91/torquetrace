/**
 * Forge Custom UI Resolver — Jira Global Page & Project Page ("TorqueTrace Hardware Context Console")
 */
import Resolver from '@forge/resolver';
import {
  generate8dContainmentDossier,
  getProjectOverview,
} from './services/orchestrator.js';
import {
  addBomNode,
  bindIssueToBomNodes,
  listTrackedProjects,
  seedDemoMotorsportProgram,
} from './services/seederService.js';
import { listJiraProjects } from './services/atlassianClient.js';

const resolver = new Resolver();

async function resolveTargetProject(req) {
  const explicitKey = req.payload?.projectKey || req.context?.extension?.project?.key || null;
  const allProjects = await listJiraProjects(50);
  // Prefer standard Jira Software / Business / Service Desk projects over Product Discovery
  const compatibleProjects = allProjects.filter((p) => p.projectTypeKey !== 'product_discovery');
  const projects = compatibleProjects.length > 0 ? compatibleProjects : allProjects;

  if (explicitKey) {
    return { projectKey: explicitKey, projects };
  }

  const tracked = await listTrackedProjects();
  const seededMatch = projects.find((p) => tracked.includes(p.key));
  if (seededMatch) {
    return { projectKey: seededMatch.key, projects };
  }

  const preferred =
    projects.find((p) => p.projectTypeKey === 'software') ||
    projects.find((p) => p.projectTypeKey === 'business') ||
    projects[0] ||
    null;

  return { projectKey: preferred?.key || null, projects };
}

resolver.define('getProjectOverview', async (req) => {
  const { projectKey, projects } = await resolveTargetProject(req);
  const cloudId = req.context?.cloudId || null;
  const simulatedNodeIds = req.payload?.simulatedNodeIds || null;

  if (!projectKey) {
    return {
      seeded: false,
      projectKey: null,
      projects,
      message: 'No Jira project found on this site yet. Create a Jira Software project first.',
    };
  }

  const overview = await getProjectOverview({
    projectKey,
    cloudId,
    simulatedNodeIds,
  });

  return { ...overview, projects };
});

resolver.define('seedDemoProgram', async (req) => {
  const { projectKey, projects } = await resolveTargetProject(req);
  const cloudId = req.context?.cloudId || null;

  if (!projectKey) {
    throw new Error('Select a Jira project before seeding.');
  }

  const seeded = await seedDemoMotorsportProgram(projectKey);
  const overview = await getProjectOverview({
    projectKey,
    cloudId,
  });

  return {
    seedResult: {
      createdIssues: seeded.createdIssues,
      createdSpecs: seeded.createdSpecs,
      confluenceSpace: seeded.confluenceSpace,
      notes: seeded.notes,
    },
    overview: { ...overview, projects },
  };
});

resolver.define('addBomNode', async (req) => {
  const { projectKey, projects } = await resolveTargetProject(req);
  const cloudId = req.context?.cloudId || null;
  const payload = req.payload || {};

  await addBomNode({
    projectKey,
    partNumber: payload.partNumber,
    name: payload.name,
    revision: payload.revision,
    category: payload.category,
    criticality: payload.criticality,
    parentNodeId: payload.parentNodeId,
    supplier: payload.supplier,
    batchCode: payload.batchCode,
  });

  const overview = await getProjectOverview({ projectKey, cloudId });
  return { ...overview, projects };
});

resolver.define('bindIssueToNodes', async (req) => {
  const { projectKey, projects } = await resolveTargetProject(req);
  const cloudId = req.context?.cloudId || null;
  const payload = req.payload || {};

  await bindIssueToBomNodes({
    projectKey,
    issueKey: payload.issueKey,
    issueType: payload.issueType || 'ECO',
    summary: payload.summary || payload.issueKey,
    nodeIds: Array.isArray(payload.nodeIds) ? payload.nodeIds : [],
    proposedChange: payload.proposedChange || '',
  });

  const overview = await getProjectOverview({ projectKey, cloudId });
  return { ...overview, projects };
});

resolver.define('generate8dDossier', async (req) => {
  const { projectKey, projects } = await resolveTargetProject(req);
  const cloudId = req.context?.cloudId || null;
  const { issueKey, siteBaseUrl } = req.payload || {};

  const result = await generate8dContainmentDossier({
    issueKey,
    projectKey,
    cloudId,
    siteBaseUrl,
  });
  const overview = await getProjectOverview({ projectKey, cloudId });
  return { ...result, overview: { ...overview, projects } };
});

export const handler = resolver.getDefinitions();
