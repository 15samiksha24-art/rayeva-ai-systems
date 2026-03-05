// src/modules/impactReporter.js
/**
 * Module 3: AI Impact Reporting Generator
 * 
 * For a given order, generates:
 * - Estimated plastic saved (grams)
 * - Carbon avoided (kg CO2 equivalent)
 * - Local sourcing impact summary
 * - Human-readable impact statement
 * - Stored with the order in DB
 */

const { callAI, parseAIJson } = require('../utils/aiClient');
const { getDB } = require('../db/database');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');

// Business logic: baseline impact estimates per product type
// These ground the AI with real-world data ranges
const IMPACT_BASELINES = {
  'bamboo toothbrush': { plastic_grams: 18, carbon_kg: 0.05 },
  'cotton tote': { plastic_grams: 0, carbon_kg: 0.3, replaces_bags: 150 },
  'shampoo bar': { plastic_grams: 250, carbon_kg: 0.15 },
  'compostable wrap': { plastic_grams: 30, carbon_kg: 0.02 },
  'recycled bottle': { plastic_grams: 50, carbon_kg: 0.3 },
  'beeswax wrap': { plastic_grams: 40, carbon_kg: 0.03 },
  'reusable straw': { plastic_grams: 5, carbon_kg: 0.01 },
  'default': { plastic_grams: 25, carbon_kg: 0.08 },
};

const SYSTEM_PROMPT = `You are a sustainability impact analyst AI for Rayeva, an eco-commerce platform.

Given an order's items, generate an accurate impact report.
Return ONLY raw JSON — no markdown or explanation.

Use realistic, science-backed estimates. Be specific and credible.

Return this exact JSON structure:
{
  "plastic_saved_grams": number,
  "plastic_saved_readable": "string e.g. '450g — equivalent to 9 single-use bottles'",
  "carbon_avoided_kg": number,
  "carbon_avoided_readable": "string e.g. '1.2 kg CO2 — like driving 8km less'",
  "local_sourcing": {
    "locally_sourced_items": number,
    "total_items": number,
    "local_percent": number,
    "local_summary": "string"
  },
  "water_saved_liters": number,
  "trees_equivalent": number,
  "impact_highlights": ["highlight1", "highlight2", "highlight3"],
  "impact_statement": "string — a warm, human-readable 2-3 sentence statement for the customer",
  "sdg_alignment": ["SDG 12: Responsible Consumption", "SDG 13: Climate Action"],
  "methodology_note": "Brief note on estimation methodology"
}`;

/**
 * Generate impact report for an order.
 * @param {string} orderId
 * @returns {Promise<Object>}
 */
async function generateImpactReport(orderId) {
  const db = getDB();

  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId);
  if (!order) throw new Error(`Order ${orderId} not found`);

  const items = JSON.parse(order.items);

  // Pre-calculate baseline estimates using business logic (ground truth for AI)
  let baselinePlastic = 0;
  let baselineCarbon = 0;
  items.forEach(item => {
    const key = Object.keys(IMPACT_BASELINES).find(k =>
      item.product.toLowerCase().includes(k)
    ) || 'default';
    const baseline = IMPACT_BASELINES[key];
    baselinePlastic += baseline.plastic_grams * (item.qty || 1);
    baselineCarbon += baseline.carbon_kg * (item.qty || 1);
  });

  const userPrompt = `Generate an impact report for this Rayeva order:

Order ID: ${orderId}
Customer: ${order.customer_name}
Order Total: $${order.total}
Items:
${items.map(i => `- ${i.product} (qty: ${i.qty || 1}) — $${i.price}`).join('\n')}

Baseline estimates from our database:
- Estimated plastic saved: ~${baselinePlastic}g
- Estimated carbon avoided: ~${baselineCarbon} kg CO2

Please use these as a starting point but enrich them with context.
For local sourcing: assume 60% of Rayeva's catalog is locally sourced in India.
Add creative but accurate impact comparisons (e.g., "equivalent to X plastic bags").`;

  const { text, durationMs } = await callAI({
    module: 'impact_reporter',
    systemPrompt: SYSTEM_PROMPT,
    userPrompt,
    maxTokens: 1200,
  });

  const aiResult = parseAIJson(text);

  // Validate and floor to baseline if AI undershoots
  aiResult.plastic_saved_grams = Math.max(aiResult.plastic_saved_grams || 0, baselinePlastic);
  aiResult.carbon_avoided_kg = Math.max(aiResult.carbon_avoided_kg || 0, baselineCarbon);

  const reportId = uuidv4();
  const finalReport = {
    report_id: reportId,
    order_id: orderId,
    customer_name: order.customer_name,
    order_total: order.total,
    items_count: items.length,
    ...aiResult,
    generated_at: new Date().toISOString(),
    processing_ms: durationMs,
  };

  // Store impact report
  db.prepare(`
    INSERT INTO impact_reports (id, order_id, plastic_saved_grams, carbon_avoided_kg, local_sourcing_percent, impact_statement, report_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    reportId,
    orderId,
    aiResult.plastic_saved_grams,
    aiResult.carbon_avoided_kg,
    aiResult.local_sourcing?.local_percent || 60,
    aiResult.impact_statement,
    JSON.stringify(finalReport)
  );

  // Attach to order
  db.prepare(`UPDATE orders SET impact_report = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
    .run(JSON.stringify(finalReport), orderId);

  logger.info(`[ImpactReporter] Report ${reportId} generated for order ${orderId}`);
  return finalReport;
}

/**
 * Aggregate impact across all orders for a dashboard summary.
 */
function getAggregatImpact() {
  const db = getDB();
  const rows = db.prepare(`
    SELECT SUM(plastic_saved_grams) as total_plastic, 
           SUM(carbon_avoided_kg) as total_carbon,
           COUNT(*) as total_reports
    FROM impact_reports
  `).get();

  return {
    total_plastic_saved_kg: ((rows.total_plastic || 0) / 1000).toFixed(2),
    total_carbon_avoided_kg: (rows.total_carbon || 0).toFixed(2),
    total_orders_with_impact: rows.total_reports || 0,
  };
}

module.exports = { generateImpactReport, getAggregatImpact };
