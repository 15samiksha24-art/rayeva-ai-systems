// src/modules/proposalGenerator.js
/**
 * Module 2: AI B2B Proposal Generator
 * 
 * Generates a complete B2B proposal including:
 * - Sustainable product mix recommendation
 * - Budget allocation
 * - Estimated cost breakdown
 * - Impact positioning summary
 * - Structured JSON output stored in DB
 */

const { callAI, parseAIJson } = require('../utils/aiClient');
const { getDB } = require('../db/database');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');

const SYSTEM_PROMPT = `You are a sustainable commerce B2B consultant AI for Rayeva.
You create compelling, data-grounded product proposals for businesses wanting to adopt eco-friendly products.

You will receive a client brief with budget, industry, team size, and requirements.
Return ONLY a raw JSON object — no markdown, no explanation.

The JSON must follow this exact structure:
{
  "executive_summary": "2-3 sentence overview of the proposal",
  "recommended_products": [
    {
      "product_name": "string",
      "category": "string", 
      "unit_price": number,
      "recommended_quantity": number,
      "subtotal": number,
      "sustainability_highlights": ["feature1", "feature2"],
      "why_recommended": "string"
    }
  ],
  "budget_allocation": {
    "total_budget": number,
    "allocated_amount": number,
    "remaining_buffer": number,
    "allocation_breakdown": {
      "personal_care": number,
      "kitchen_dining": number,
      "office_supplies": number,
      "cleaning_hygiene": number,
      "other": number
    }
  },
  "impact_positioning": {
    "plastic_reduction_estimate_kg": number,
    "carbon_savings_estimate_kg_co2": number,
    "sustainability_score": "Low/Medium/High/Excellent",
    "key_impact_points": ["point1", "point2", "point3"],
    "csr_narrative": "string - a compelling narrative for the client's CSR report"
  },
  "implementation_timeline": {
    "phase_1_weeks": "string",
    "phase_2_weeks": "string",
    "onboarding_support": "string"
  },
  "proposal_validity_days": 30,
  "terms_notes": "string"
}`;

/**
 * Generate a B2B proposal.
 * @param {Object} params
 * @param {string} params.clientName
 * @param {string} params.industry
 * @param {number} params.teamSize
 * @param {number} params.budget
 * @param {string[]} params.requirements - e.g. ['office supplies', 'kitchen items']
 * @param {string} [params.additionalNotes]
 * @returns {Promise<Object>}
 */
async function generateProposal({ clientName, industry, teamSize, budget, requirements, additionalNotes }) {
  if (!clientName || !budget || !requirements?.length) {
    throw new Error('clientName, budget, and requirements are required');
  }
  if (budget <= 0) throw new Error('Budget must be a positive number');

  const userPrompt = `Create a B2B sustainable product proposal for:

Client: ${clientName}
Industry: ${industry || 'General Business'}
Team Size: ${teamSize || 'Unknown'} employees
Budget: $${budget}
Requirements: ${requirements.join(', ')}
${additionalNotes ? `Additional Notes: ${additionalNotes}` : ''}

Important:
- Total allocated amount must NOT exceed the budget of $${budget}
- Recommend 3-6 specific sustainable products
- Allocate roughly 80% of budget to products, keep 20% as buffer
- Make impact estimates realistic and specific to the team size`;

  const { text, durationMs } = await callAI({
    module: 'b2b_proposal_generator',
    systemPrompt: SYSTEM_PROMPT,
    userPrompt,
    maxTokens: 2000,
  });

  const aiResult = parseAIJson(text);

  // Business logic validation: enforce budget cap
  const totalCost = (aiResult.recommended_products || []).reduce(
    (sum, p) => sum + (p.subtotal || 0),
    0
  );

  if (totalCost > budget) {
    logger.warn('[ProposalGenerator] AI exceeded budget, scaling down', { totalCost, budget });
    const scaleFactor = (budget * 0.8) / totalCost;
    aiResult.recommended_products = aiResult.recommended_products.map(p => ({
      ...p,
      recommended_quantity: Math.max(1, Math.floor(p.recommended_quantity * scaleFactor)),
      subtotal: Math.round(p.unit_price * Math.max(1, Math.floor(p.recommended_quantity * scaleFactor)) * 100) / 100,
    }));
  }

  const proposalId = uuidv4();
  const finalOutput = {
    proposal_id: proposalId,
    client_name: clientName,
    industry,
    team_size: teamSize,
    budget_provided: budget,
    ...aiResult,
    generated_at: new Date().toISOString(),
    processing_ms: durationMs,
  };

  // Store in database
  const db = getDB();
  db.prepare(`
    INSERT INTO b2b_proposals (id, client_name, budget, requirements, proposal_json, status)
    VALUES (?, ?, ?, ?, ?, 'draft')
  `).run(
    proposalId,
    clientName,
    budget,
    JSON.stringify(requirements),
    JSON.stringify(finalOutput)
  );

  logger.info(`[ProposalGenerator] Proposal ${proposalId} created for ${clientName}`);
  return finalOutput;
}

/**
 * Retrieve a saved proposal by ID.
 */
function getProposalById(proposalId) {
  const db = getDB();
  const row = db.prepare(`SELECT * FROM b2b_proposals WHERE id = ?`).get(proposalId);
  if (!row) return null;
  return { ...row, proposal_json: JSON.parse(row.proposal_json) };
}

module.exports = { generateProposal, getProposalById };
