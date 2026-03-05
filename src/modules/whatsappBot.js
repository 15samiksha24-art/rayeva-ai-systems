// src/modules/whatsappBot.js
/**
 * Module 4: AI WhatsApp Support Bot
 * 
 * Handles:
 * - Order status queries (real DB data)
 * - Return policy questions
 * - Escalation of high-priority / refund issues
 * - Full conversation logging
 */

const { callAI } = require('../utils/aiClient');
const { getDB } = require('../db/database');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');

// Intent classification — done by AI, validated by business logic
const INTENTS = {
  ORDER_STATUS: 'order_status',
  RETURN_POLICY: 'return_policy',
  REFUND_REQUEST: 'refund_request',
  ESCALATION: 'escalation',
  GENERAL: 'general',
};

const SYSTEM_PROMPT = `You are Priya, a friendly and professional customer support AI for Rayeva — 
an eco-friendly sustainable commerce platform based in India.

Your personality:
- Warm, helpful, concise
- Knowledgeable about sustainable products
- Empathetic for complaints or issues
- Never robotic — speak naturally

You will receive customer messages along with relevant data from our database (order details, policies).
Use this data to give accurate, grounded answers.

Rules:
1. If the customer asks about an order, ONLY use the order data provided — never guess
2. For return/refund questions, rely on the policy data provided
3. If you detect frustration, anger, or refund demands over $50, flag for escalation
4. Keep responses under 3 sentences unless detail is truly needed
5. Always end with an offer to help further

Return ONLY a raw JSON object:
{
  "reply": "your response message",
  "intent": "order_status|return_policy|refund_request|escalation|general",
  "requires_escalation": true|false,
  "escalation_reason": "string or null",
  "suggested_actions": ["action1"] 
}`;

/**
 * Classify intent from message using simple keyword matching (pre-AI filter).
 */
function preClassifyIntent(message) {
  const lower = message.toLowerCase();
  if (/refund|money back|charge(d)?|payment/.test(lower)) return INTENTS.REFUND_REQUEST;
  if (/order|track|status|deliver|ship|when|where/.test(lower)) return INTENTS.ORDER_STATUS;
  if (/return|exchange|broken|damaged|wrong/.test(lower)) return INTENTS.RETURN_POLICY;
  if (/angry|frustrated|terrible|awful|useless|scam|legal/.test(lower)) return INTENTS.ESCALATION;
  return INTENTS.GENERAL;
}

/**
 * Fetch relevant context from DB based on intent and message.
 */
function fetchContext(message, phoneNumber) {
  const db = getDB();
  const lower = message.toLowerCase();
  let context = '';

  // Try to find order by phone number or order ID mention
  const orderIdMatch = message.match(/ORD[-\s]?\d+/i);
  let order = null;

  if (orderIdMatch) {
    const orderId = orderIdMatch[0].replace(/\s/g, '').toUpperCase();
    order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId);
  } else if (phoneNumber) {
    order = db.prepare(`SELECT * FROM orders WHERE customer_phone = ? ORDER BY created_at DESC LIMIT 1`)
      .get(phoneNumber);
  }

  if (order) {
    const items = JSON.parse(order.items);
    context += `\n\nCUSTOMER'S LATEST ORDER:
Order ID: ${order.id}
Status: ${order.status}
Total: $${order.total}
Items: ${items.map(i => `${i.product} (x${i.qty || 1})`).join(', ')}
Order Date: ${order.created_at}
Customer: ${order.customer_name}`;
  }

  // Include return policy
  if (/return|refund|exchange|broken|damaged/.test(lower)) {
    const policies = db.prepare(`SELECT * FROM return_policy`).all();
    context += `\n\nRETURN & REFUND POLICIES:\n`;
    policies.forEach(p => {
      context += `- ${p.category.toUpperCase()}: ${p.policy_text}\n`;
    });
  }

  return context;
}

/**
 * Process an incoming WhatsApp message.
 * @param {Object} params
 * @param {string} params.message - Customer message text
 * @param {string} [params.phoneNumber] - Customer phone number
 * @param {string} [params.sessionId] - Conversation session ID
 * @param {Object[]} [params.conversationHistory] - Previous messages for context
 * @returns {Promise<Object>}
 */
async function processMessage({ message, phoneNumber, sessionId, conversationHistory = [] }) {
  if (!message?.trim()) throw new Error('Message cannot be empty');

  const session = sessionId || uuidv4();
  const preIntent = preClassifyIntent(message);
  const dbContext = fetchContext(message, phoneNumber);

  // Build conversation history for multi-turn context
  const historyStr = conversationHistory.length > 0
    ? `\nPREVIOUS CONVERSATION:\n${conversationHistory
        .slice(-4) // last 4 turns
        .map(h => `${h.role.toUpperCase()}: ${h.content}`)
        .join('\n')}\n`
    : '';

  const userPrompt = `${historyStr}
CUSTOMER MESSAGE: "${message}"
PHONE: ${phoneNumber || 'unknown'}
PRE-CLASSIFIED INTENT: ${preIntent}
${dbContext ? `\nCONTEXT FROM DATABASE:${dbContext}` : '\n(No matching order found in database)'}

Respond to the customer appropriately.`;

  const { text, durationMs } = await callAI({
    module: 'whatsapp_bot',
    systemPrompt: SYSTEM_PROMPT,
    userPrompt,
    sessionId: session,
    phoneNumber,
    maxTokens: 600,
  });

  // Parse AI response
  let aiResult;
  try {
    aiResult = JSON.parse(text.replace(/```json\n?|```\n?/g, '').trim());
  } catch {
    // Fallback if JSON parsing fails
    aiResult = {
      reply: text,
      intent: preIntent,
      requires_escalation: preIntent === INTENTS.ESCALATION,
      escalation_reason: null,
      suggested_actions: [],
    };
  }

  // Business rule: always escalate refund requests over threshold
  if (preIntent === INTENTS.REFUND_REQUEST) {
    aiResult.requires_escalation = true;
    aiResult.escalation_reason = aiResult.escalation_reason || 'Refund request detected — routing to human agent';
  }

  const finalResponse = {
    session_id: session,
    phone_number: phoneNumber,
    customer_message: message,
    bot_reply: aiResult.reply,
    intent: aiResult.intent || preIntent,
    requires_escalation: aiResult.requires_escalation || false,
    escalation_reason: aiResult.escalation_reason || null,
    suggested_actions: aiResult.suggested_actions || [],
    processing_ms: durationMs,
    timestamp: new Date().toISOString(),
  };

  if (finalResponse.requires_escalation) {
    logger.warn('[WhatsAppBot] Escalation triggered', {
      phone: phoneNumber,
      reason: finalResponse.escalation_reason,
    });
  }

  return finalResponse;
}

/**
 * Get conversation logs for a session or phone number.
 */
function getConversationLogs({ sessionId, phoneNumber, limit = 20 }) {
  const db = getDB();
  if (sessionId) {
    return db.prepare(`
      SELECT * FROM ai_conversation_logs WHERE session_id = ? AND module = 'whatsapp_bot'
      ORDER BY created_at DESC LIMIT ?
    `).all(sessionId, limit);
  }
  if (phoneNumber) {
    return db.prepare(`
      SELECT * FROM ai_conversation_logs WHERE phone_number = ? AND module = 'whatsapp_bot'
      ORDER BY created_at DESC LIMIT ?
    `).all(phoneNumber, limit);
  }
  return db.prepare(`
    SELECT * FROM ai_conversation_logs WHERE module = 'whatsapp_bot'
    ORDER BY created_at DESC LIMIT ?
  `).all(limit);
}

module.exports = { processMessage, getConversationLogs, INTENTS };
