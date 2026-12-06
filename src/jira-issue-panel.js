/**
 * Forge Custom UI Resolver — Jira Issue Panel ("TorqueTrace ECO & Containment Radar")
 */
import Resolver from '@forge/resolver';
import {
  analyzeIssueContext,
  generate8dContainmentDossier,
} from './services/orchestrator.js';
import { bindIssueToBomNodes } from './services/seederService.js';

const resolver = new Resolver();

resolver.define('getIssueAnalysis', async (req) => {
  const issueKey = req.context?.extension?.issue?.key;
  const projectKey = req.context?.extension?.project?.key;
  const cloudId = req.context?.cloudId || null;

  return analyzeIssueContext({
    issueKey,
    projectKey,
    cloudId,
  });
});

resolver.define('bindIssueToNodes', async (req) => {
  const issueKey = req.context?.extension?.issue?.key;
  const projectKey = req.context?.extension?.project?.key;
  const { nodeIds, issueType, summary, proposedChange } = req.payload || {};

  await bindIssueToBomNodes({
    projectKey,
    issueKey,
    issueType: issueType || 'ECO',
    summary: summary || issueKey,
    nodeIds: Array.isArray(nodeIds) ? nodeIds : [],
    proposedChange: proposedChange || '',
  });

  return analyzeIssueContext({
    issueKey,
    projectKey,
    cloudId: req.context?.cloudId || null,
  });
});

resolver.define('generate8dDossier', async (req) => {
  const issueKey = req.context?.extension?.issue?.key;
  const projectKey = req.context?.extension?.project?.key;
  const cloudId = req.context?.cloudId || null;
  const siteBaseUrl = req.payload?.siteBaseUrl || null;

  return generate8dContainmentDossier({
    issueKey,
    projectKey,
    cloudId,
    siteBaseUrl,
  });
});

export const handler = resolver.getDefinitions();
