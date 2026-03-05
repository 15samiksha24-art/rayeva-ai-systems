// src/db/seed.js
require('dotenv').config();
const { getDB } = require('./database');
const { v4: uuidv4 } = require('uuid');

function seed() {
  const db = getDB();

  console.log('🌱 Seeding database...');

  // Seed products
  const products = [
    {
      id: uuidv4(),
      name: 'Bamboo Toothbrush Set (Pack of 4)',
      description: 'Biodegradable bamboo toothbrushes with soft bristles. Plastic-free packaging.',
      price: 12.99,
    },
    {
      id: uuidv4(),
      name: 'Organic Cotton Tote Bag',
      description: 'GOTS certified organic cotton shopping tote. Zero plastic, durable.',
      price: 8.50,
    },
    {
      id: uuidv4(),
      name: 'Compostable Food Wrap (30 sheets)',
      description: 'Beeswax alternative made from plant cellulose. Fully compostable.',
      price: 15.00,
    },
    {
      id: uuidv4(),
      name: 'Recycled Plastic Water Bottle 750ml',
      description: 'Made from 100% post-consumer recycled ocean plastic.',
      price: 22.00,
    },
    {
      id: uuidv4(),
      name: 'Vegan Shampoo Bar',
      description: 'Zero-waste shampoo bar, vegan, cruelty-free. Equivalent to 3 bottles.',
      price: 9.99,
    },
  ];

  const insertProduct = db.prepare(
    `INSERT OR IGNORE INTO products (id, name, description, price) VALUES (?, ?, ?, ?)`
  );
  products.forEach(p => insertProduct.run(p.id, p.name, p.description, p.price));

  // Seed orders
  const orders = [
    {
      id: 'ORD-2024-001',
      customer_name: 'Priya Sharma',
      customer_phone: '+919876543210',
      customer_email: 'priya@example.com',
      status: 'shipped',
      total: 45.48,
      items: JSON.stringify([
        { product: 'Bamboo Toothbrush Set', qty: 2, price: 12.99 },
        { product: 'Vegan Shampoo Bar', qty: 2, price: 9.99 },
      ]),
    },
    {
      id: 'ORD-2024-002',
      customer_name: 'Arjun Mehta',
      customer_phone: '+919123456789',
      customer_email: 'arjun@example.com',
      status: 'delivered',
      total: 30.50,
      items: JSON.stringify([
        { product: 'Organic Cotton Tote Bag', qty: 2, price: 8.50 },
        { product: 'Compostable Food Wrap', qty: 1, price: 15.00 },
      ]),
    },
    {
      id: 'ORD-2024-003',
      customer_name: 'Sunita Rao',
      customer_phone: '+919988776655',
      customer_email: 'sunita@example.com',
      status: 'processing',
      total: 22.00,
      items: JSON.stringify([
        { product: 'Recycled Plastic Water Bottle', qty: 1, price: 22.00 },
      ]),
    },
  ];

  const insertOrder = db.prepare(
    `INSERT OR IGNORE INTO orders (id, customer_name, customer_phone, customer_email, status, total, items) 
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  orders.forEach(o =>
    insertOrder.run(o.id, o.customer_name, o.customer_phone, o.customer_email, o.status, o.total, o.items)
  );

  // Seed return policy
  db.prepare(`DELETE FROM return_policy`).run();
  const policies = [
    { category: 'general', policy_text: 'Most items can be returned within 30 days of delivery in original condition.', max_days: 30 },
    { category: 'perishable', policy_text: 'Perishable or opened hygiene items cannot be returned for safety reasons.', max_days: 0 },
    { category: 'damaged', policy_text: 'If your item arrived damaged, please contact us within 7 days with a photo. We will replace or refund at no cost.', max_days: 7 },
    { category: 'refund', policy_text: 'Approved refunds are processed within 5-7 business days to the original payment method.', max_days: null },
  ];

  const insertPolicy = db.prepare(
    `INSERT INTO return_policy (category, policy_text, max_days) VALUES (?, ?, ?)`
  );
  policies.forEach(p => insertPolicy.run(p.category, p.policy_text, p.max_days));

  console.log('✅ Database seeded successfully!');
  console.log(`   - ${products.length} products`);
  console.log(`   - ${orders.length} orders`);
  console.log(`   - ${policies.length} return policies`);
}

seed();