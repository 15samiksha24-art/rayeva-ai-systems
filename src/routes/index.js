// src/routes/index.js
const express = require('express');
const Joi = require('joi');
const router = express.Router();

const { generateCategoryAndTags, batchGenerateTags } = require('../modules/categoryTagger');
const { generateProposal, getProposalById } = require('../modules/proposalGenerator');
const { generateImpactReport, getAggregatImpact } = require('../modules/impactReporter');
const { processMessage, getConversationLogs } = require('../modules/whatsappBot');
const { getDB } = require('../db/database');
const logger = require('../utils/logger');

// --- Validation helper ---
function validate(schema, data) {
  const { error } = schema.validate(data, { abortEarly: false });
  if (error) {
    const messages = error.details.map(d => d.message);
    throw { status: 400, message: 'Validation error', details: messages };
  }
}

// --- Error wrapper ---
function asyncRoute(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res, next);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message, details: err.details });
      logger.error('Route error', { error: err.message, stack: err.stack });
      res.status(500).json({ error: 'Internal server error', message: err.message });
    }
  };
}

// ==========================================
// HEALTH CHECK
// ==========================================
router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), service: 'Rayeva AI Systems' });
});

// ==========================================
// MODULE 1: CATEGORY & TAG GENERATOR
// ==========================================

// Tag a single product
router.post('/products/tag', asyncRoute(async (req, res) => {
  const schema = Joi.object({
    id: Joi.string().optional(),
    name: Joi.string().min(3).required(),
    description: Joi.string().min(10).required(),
    price: Joi.number().positive().optional(),
  });
  validate(schema, req.body);

  const result = await generateCategoryAndTags(req.body);
  res.json({ success: true, data: result });
}));

// Batch tag products
router.post('/products/tag/batch', asyncRoute(async (req, res) => {
  const schema = Joi.object({
    products: Joi.array().items(
      Joi.object({
        id: Joi.string().optional(),
        name: Joi.string().required(),
        description: Joi.string().required(),
        price: Joi.number().optional(),
      })
    ).min(1).max(10).required(),
  });
  validate(schema, req.body);

  const results = await batchGenerateTags(req.body.products);
  res.json({ success: true, processed: results.length, data: results });
}));

// Get all tagged products
router.get('/products', asyncRoute(async (req, res) => {
  const db = getDB();
  const products = db.prepare(`SELECT * FROM products ORDER BY created_at DESC`).all();
  res.json({ success: true, count: products.length, data: products });
}));

// ==========================================
// MODULE 2: B2B PROPOSAL GENERATOR
// ==========================================

router.post('/proposals', asyncRoute(async (req, res) => {
  const schema = Joi.object({
    clientName: Joi.string().min(2).required(),
    industry: Joi.string().optional(),
    teamSize: Joi.number().integer().positive().optional(),
    budget: Joi.number().positive().required(),
    requirements: Joi.array().items(Joi.string()).min(1).required(),
    additionalNotes: Joi.string().optional(),
  });
  validate(schema, req.body);

  const proposal = await generateProposal(req.body);
  res.status(201).json({ success: true, data: proposal });
}));

router.get('/proposals/:id', asyncRoute(async (req, res) => {
  const proposal = getProposalById(req.params.id);
  if (!proposal) return res.status(404).json({ error: 'Proposal not found' });
  res.json({ success: true, data: proposal });
}));

router.get('/proposals', asyncRoute(async (req, res) => {
  const db = getDB();
  const proposals = db.prepare(`SELECT id, client_name, budget, status, created_at FROM b2b_proposals ORDER BY created_at DESC`).all();
  res.json({ success: true, count: proposals.length, data: proposals });
}));

// ==========================================
// MODULE 3: IMPACT REPORTING
// ==========================================

router.post('/orders/:orderId/impact', asyncRoute(async (req, res) => {
  const report = await generateImpactReport(req.params.orderId);
  res.json({ success: true, data: report });
}));

router.get('/orders/:orderId/impact', asyncRoute(async (req, res) => {
  const db = getDB();
  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(req.params.orderId);
  if (!order) return res.status(404).json({ error: 'Order not found' });

  const report = db.prepare(`SELECT * FROM impact_reports WHERE order_id = ? ORDER BY created_at DESC LIMIT 1`)
    .get(req.params.orderId);

  if (!report) return res.status(404).json({ error: 'No impact report for this order. POST to generate.' });

  res.json({ success: true, data: { ...report, report_json: JSON.parse(report.report_json) } });
}));

router.get('/impact/summary', asyncRoute(async (req, res) => {
  const summary = getAggregatImpact();
  res.json({ success: true, data: summary });
}));

// Orders list
router.get('/orders', asyncRoute(async (req, res) => {
  const db = getDB();
  const orders = db.prepare(`SELECT id, customer_name, status, total, created_at FROM orders ORDER BY created_at DESC`).all();
  res.json({ success: true, count: orders.length, data: orders });
}));

// ==========================================
// MODULE 4: WHATSAPP SUPPORT BOT
// ==========================================

router.post('/whatsapp/message', asyncRoute(async (req, res) => {
  const schema = Joi.object({
    message: Joi.string().min(1).required(),
    phoneNumber: Joi.string().optional(),
    sessionId: Joi.string().optional(),
    conversationHistory: Joi.array().optional(),
  });
  validate(schema, req.body);

  const response = await processMessage(req.body);
  res.json({ success: true, data: response });
}));

// WhatsApp webhook (for real WhatsApp Cloud API integration)
router.get('/whatsapp/webhook', (req, res) => {
  const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'rayeva_verify_token';
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    logger.info('[WhatsApp] Webhook verified');
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
});

router.post('/whatsapp/webhook', asyncRoute(async (req, res) => {
  // Handle incoming WhatsApp Cloud API messages
  const body = req.body;
  res.sendStatus(200); // Acknowledge immediately

  if (body.object === 'whatsapp_business_account') {
    const entry = body.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;
    const messages = value?.messages;

    if (messages?.[0]) {
      const msg = messages[0];
      const phoneNumber = msg.from;
      const messageText = msg.text?.body || msg.type;

      logger.info(`[WhatsApp] Incoming from ${phoneNumber}: ${messageText}`);

      await processMessage({
        message: messageText,
        phoneNumber,
        sessionId: `wa_${phoneNumber}`,
      });
    }
  }
}));

router.get('/whatsapp/logs', asyncRoute(async (req, res) => {
  const { sessionId, phoneNumber, limit } = req.query;
  const logs = getConversationLogs({
    sessionId,
    phoneNumber,
    limit: limit ? parseInt(limit) : 20,
  });
  res.json({ success: true, count: logs.length, data: logs });
}));

module.exports = router;
