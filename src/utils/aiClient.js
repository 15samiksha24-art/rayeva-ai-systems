// src/utils/aiClient.js
const Groq = require('groq-sdk');
const { v4: uuidv4 } = require('uuid');
const logger = require('./logger');
const { getDB } = require('../db/database');

const client = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

/**
 * Call Groq (free AI) and log the prompt/response to the database.
 * @param {Object} options
 * @param {string} options.module - Module name for logging (e.g. 'category_tagger')
 * @param {string} options.systemPrompt - System prompt
 * @param {string} options.userPrompt - User prompt
 * @param {string} [options.sessionId] - Optional session ID for WhatsApp
 * @param {string} [options.phoneNumber] - Optional phone number for WhatsApp
 * @param {number} [options.maxTokens=1500] - Max tokens for response
 * @returns {Promise<{text: string, usage: object, durationMs: number}>}
 */
async function callAI({ module, systemPrompt, userPrompt, sessionId, phoneNumber, maxTokens = 1500 }) {
  const start = Date.now();

  logger.info(`[AI] Calling Groq for module: ${module}`);

  const response = await client.chat.completions.create({
    model: 'llama-3.3-70b-versatile',  // Free, powerful model on Groq
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  });

  const durationMs = Date.now() - start;
  const text = response.choices[0].message.content;
  const usage = response.usage || {};

  // Log to database
  try {
    const db = getDB();
    db.prepare(`
      INSERT INTO ai_conversation_logs (id, module, session_id, phone_number, prompt, response, tokens_used, duration_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      uuidv4(),
      module,
      sessionId || null,
      phoneNumber || null,
      `SYSTEM: ${systemPrompt}\n\nUSER: ${userPrompt}`,
      text,
      (usage.prompt_tokens || 0) + (usage.completion_tokens || 0),
      durationMs
    );
  } catch (err) {
    logger.warn('[AI] Failed to log conversation to DB', { error: err.message });
  }

  logger.info(`[AI] Response received`, {
    module,
    tokens: usage,
    durationMs,
  });

  return { text, usage, durationMs };
}

/**
 * Parse JSON from AI response, stripping markdown code fences if present.
 */
function parseAIJson(text) {
  const cleaned = text.replace(/```json\n?|```\n?/g, '').trim();
  return JSON.parse(cleaned);
}

module.exports = { callAI, parseAIJson };
