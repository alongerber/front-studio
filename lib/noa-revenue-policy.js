import { cfg } from './config.js';
import { sha256 } from './util.js';
export const revenueLive = () => cfg.environment==='production' && process.env.NOA_REVENUE_ROUTING==='live';
export const revenueRoute = c => revenueLive() && !c.is_test || cfg.environment!=='production' && process.env.NOA_REVENUE_ROUTING==='qa' && c.is_test;
export const validApprovedOrder = o => !!o?.noa_revenue_lead_id && o.product==='noa_590' &&
  Number(o.amount)===590 && o.currency==='ILS' && !!o.noa_approved_at &&
  typeof o.brief?.liked_direction==='string' && o.noa_approved_hash===sha256(o.brief.liked_direction);
