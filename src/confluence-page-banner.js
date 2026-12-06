/**
 * Forge Custom UI Resolver — Confluence Page Banner ("TorqueTrace Live Spec Qualification Banner")
 */
import Resolver from '@forge/resolver';
import {
  bindConfluencePageToBom,
  getConfluenceBannerContext,
  requalifySpecToCurrentBom,
} from './services/orchestrator.js';

const resolver = new Resolver();

resolver.define('getBannerContext', async (req) => {
  const pageId = req.context?.extension?.content?.id || req.payload?.pageId || null;
  return getConfluenceBannerContext(pageId);
});

resolver.define('requalifySpec', async (req) => {
  const { projectKey, specId } = req.payload || {};
  return requalifySpecToCurrentBom({ projectKey, specId });
});

resolver.define('bindPageToBom', async (req) => {
  const pageId = req.context?.extension?.content?.id || req.payload?.pageId || null;
  const { projectKey, specType, nodeIds } = req.payload || {};
  return bindConfluencePageToBom({
    projectKey,
    pageId,
    specType: specType || 'FMEA',
    nodeIds: Array.isArray(nodeIds) ? nodeIds : [],
  });
});

export const handler = resolver.getDefinitions();
