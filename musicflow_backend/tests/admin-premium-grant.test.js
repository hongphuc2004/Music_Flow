const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");
const Plan = require("../src/models/plan.model");
const Subscription = require("../src/models/subscription.model");
const Transaction = require("../src/models/transaction.model");
const User = require("../src/models/user.model");
const adminPremiumController = require("../src/controllers/admin-premium.controller");

test("admin grant applies plan duration and records a non-payment audit entry", async (t) => {
  const originalMethods = {
    userFindById: User.findById,
    planFindById: Plan.findById,
    transactionCreate: Transaction.create,
    subscriptionCreate: Subscription.create,
    userSave: null,
  };
  const userId = new mongoose.Types.ObjectId();
  const planId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  const previousExpiry = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  const user = {
    _id: userId,
    role: "user",
    isPremium: true,
    premiumExpiry: previousExpiry,
    async save() {},
  };
  const plan = {
    _id: planId,
    name: "Gói PREMIUM",
    targetRole: "user",
    isActive: true,
    durationInDays: 30,
  };
  const created = { transactions: [], subscriptions: [] };

  User.findById = async () => user;
  Plan.findById = async () => plan;
  Transaction.create = async (data) => {
    const transaction = { _id: new mongoose.Types.ObjectId(), ...data };
    created.transactions.push(transaction);
    return transaction;
  };
  Subscription.create = async (data) => {
    const subscription = { _id: new mongoose.Types.ObjectId(), ...data };
    created.subscriptions.push(subscription);
    return subscription;
  };
  originalMethods.userSave = user.save;
  user.save = async function save() {
    this.saved = true;
  };

  t.after(() => {
    User.findById = originalMethods.userFindById;
    Plan.findById = originalMethods.planFindById;
    Transaction.create = originalMethods.transactionCreate;
    Subscription.create = originalMethods.subscriptionCreate;
    user.save = originalMethods.userSave;
  });

  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await adminPremiumController.grantUserPlan(
    { params: { userId: String(userId) }, body: { planId: String(planId) }, userId: adminId },
    response
  );

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.success, true);
  assert.equal(user.saved, true);
  assert.equal(user.premiumPlan, planId);
  const expectedExpiry = new Date(previousExpiry.getTime() + 30 * 24 * 60 * 60 * 1000);
  assert.equal(user.premiumExpiry.getTime(), expectedExpiry.getTime());
  assert.equal(created.transactions.length, 1);
  assert.equal(created.transactions[0].paymentMethod, "admin");
  assert.equal(created.transactions[0].amount, 0);
  assert.equal(created.transactions[0].paidAt, null);
  assert.equal(created.subscriptions.length, 1);
  assert.equal(created.subscriptions[0].grantSource, "admin");
  assert.equal(String(created.subscriptions[0].grantedBy), String(adminId));
  assert.equal(String(created.subscriptions[0].transaction), String(created.transactions[0]._id));

  plan.isActive = false;
  const invalidPlanResponse = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await adminPremiumController.grantUserPlan(
    { params: { userId: String(userId) }, body: { planId: String(planId) }, userId: adminId },
    invalidPlanResponse
  );
  assert.equal(invalidPlanResponse.statusCode, 400);
  assert.equal(created.transactions.length, 1);
  assert.equal(created.subscriptions.length, 1);
});

test("admin grants are excluded from paid revenue statistics", async (t) => {
  const originalMethods = {
    aggregate: Transaction.aggregate,
    countDocuments: Transaction.countDocuments,
    userCountDocuments: User.countDocuments,
  };
  const queries = [];
  Transaction.aggregate = async (pipeline) => {
    queries.push(pipeline[0].$match);
    return [{ total: 0 }];
  };
  Transaction.countDocuments = async (filter) => {
    queries.push(filter);
    return 0;
  };
  User.countDocuments = async () => 0;

  t.after(() => {
    Transaction.aggregate = originalMethods.aggregate;
    Transaction.countDocuments = originalMethods.countDocuments;
    User.countDocuments = originalMethods.userCountDocuments;
  });

  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await adminPremiumController.getStats({}, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(queries[0], { status: "success", paymentMethod: { $ne: "admin" } });
  assert.deepEqual(queries[1], { status: "success", paymentMethod: { $ne: "admin" } });
});
