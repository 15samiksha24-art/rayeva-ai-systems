// src/modules/categoryTagger.js
/**
 * Module 1: AI Auto-Category & Tag Generator
 * 
 * Takes a product name + description and returns:
 * - Primary category (from predefined list)
 * - Sub-category suggestion
 * - 5-10 SEO tags
 * - Sustainability filters
 * - Structured JSON stored in DB
 */

const { callAI, parseAIJson } = require('../utils/aiClient');
const { getDB } = require('../db/database');
const logger = require('../utils/logger');

// Predefined category list for Rayeva
const PRIMARY_CATEGORIES = [
  'Personal Care',
  'Kitchen & Dining',
  'Home & Living',
  'Fashion & Accessories',
  'Baby & Kids',
  'Office & Stationery',
  'Food & Beverages',
  'Garden & Outdoors',
  'Travel & Commute',
  'Cleaning & Hygiene',
];

const SUSTAINABILITY_FILTERS = [
  'plastic-free',
  'compostable',
  'vegan',
  'recycled-material',
  'organic',
  'biodegradable',
  'zero-waste',
  'cruelty-free',
  'fair-trade',
  'locally-sourced',
  'carbon-neutral',
  'reusable',
  'upcycled',
  'natural-ingredients',
  'chemical-free',
];

const SYSTEM_PROMPT = `You are a sustainable product cataloging AI for Rayeva, an eco-friendly B2B commerce platform.

Your job is to analyze product information and return a STRICT JSON object. 
Do NOT include any explanation or markdown — only raw JSON.

You must select the primary_category ONLY from this list:
${PRIMARY_CATEGORIES.map(c => `- ${c}`).join('\n')}

For sustainability_filters, ONLY use tags from this approved list:
${SUSTAINABILITY_FILTERS.map(f => `- ${f}`).join('\n')}

Return exactly this JSON structure:
{
  "primary_category": "string (must be from the list)",
  "sub_category": "string (a logical sub-category)",
  "seo_tags": ["tag1", "tag2", "tag3", "tag4", "tag5"],
  "sustainability_filters": ["filter1", "filter2"],
  "confidence_score": 0.0-1.0,
  "reasoning": "brief explanation of choices"
}`;

/**
 * Generate AI category and tags for a product.
 * @param {Object} product - { id, name, description, price? }
 * @returns {Promise<Object>} - Structured AI output
 */
async function generateCategoryAndTags(product) {
  const { id, name, description, price } = product;

  if (!name || !description) {
    throw new Error('Product name and description are required');
  }

  const userPrompt = `Analyze this product and return the JSON:

Product Name: ${name}
Description: ${description}
${price ? `Price: $${price}` : ''}

Generate between 5-10 SEO tags and 1-5 relevant sustainability filters.`;

  const { text, durationMs } = await callAI({
    module: 'category_tagger',
    systemPrompt: SYSTEM_PROMPT,
    userPrompt,
    maxTokens: 800,
  });

  const aiResult = parseAIJson(text);

  // Validate the result
  if (!PRIMARY_CATEGORIES.includes(aiResult.primary_category)) {
    logger.warn('[CategoryTagger] AI returned invalid category, defaulting', {
      returned: aiResult.primary_category,
    });
    aiResult.primary_category = 'Home & Living';
  }

  // Filter to only approved sustainability tags
  aiResult.sustainability_filters = (aiResult.sustainability_filters || [])
    .filter(f => SUSTAINABILITY_FILTERS.includes(f));

  // Ensure 5-10 SEO tags
  aiResult.seo_tags = (aiResult.seo_tags || []).slice(0, 10);

  const finalOutput = {
    product_id: id,
    product_name: name,
    ...aiResult,
    generated_at: new Date().toISOString(),
    processing_ms: durationMs,
  };

  // Store in database if product has an ID
  if (id) {
    const db = getDB();
    db.prepare(`
      UPDATE products 
      SET category = ?, sub_category = ?, tags = ?, sustainability_filters = ?, ai_metadata = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      aiResult.primary_category,
      aiResult.sub_category,
      JSON.stringify(aiResult.seo_tags),
      JSON.stringify(aiResult.sustainability_filters),
      JSON.stringify(finalOutput),
      id
    );
    logger.info(`[CategoryTagger] Updated product ${id} in database`);
  }

  return finalOutput;
}

/**
 * Batch process multiple products.
 * @param {Array} products
 * @returns {Promise<Array>}
 */
async function batchGenerateTags(products) {
  const results = [];
  for (const product of products) {
    try {
      const result = await generateCategoryAndTags(product);
      results.push({ success: true, product_id: product.id, data: result });
    } catch (err) {
      logger.error(`[CategoryTagger] Failed for product ${product.id}`, { error: err.message });
      results.push({ success: false, product_id: product.id, error: err.message });
    }
  }
  return results;
}

module.exports = { generateCategoryAndTags, batchGenerateTags, PRIMARY_CATEGORIES, SUSTAINABILITY_FILTERS };
